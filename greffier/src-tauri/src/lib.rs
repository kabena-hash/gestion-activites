mod audio;
mod vault;

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Instant;

use rusqlite::Connection;
use serde_json::{json, Value};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

#[derive(Default)]
struct AppState {
    db: Mutex<Option<Connection>>,
    key: Mutex<Option<[u8; 32]>>,
    salt: Mutex<Option<Vec<u8>>>,
    picked_backup: Mutex<Option<PathBuf>>,
    recs: Mutex<HashMap<String, File>>,
    picked: Mutex<Option<PathBuf>>,
    zoom: Mutex<f64>,
    last_close: Mutex<Option<Instant>>,
}

type R<T> = Result<T, String>;

fn data_dir(app: &AppHandle) -> R<PathBuf> {
    let d = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}
fn db_path(app: &AppHandle) -> R<PathBuf> {
    Ok(data_dir(app)?.join("greffier.db"))
}
fn vault_path(app: &AppHandle) -> R<PathBuf> {
    Ok(data_dir(app)?.join("coffre.json"))
}
fn backups_dir(app: &AppHandle) -> R<PathBuf> {
    let d = data_dir(app)?.join("sauvegardes");
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}
fn audio_dir(app: &AppHandle) -> R<PathBuf> {
    let d = data_dir(app)?.join("audio");
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}
fn safe_id(id: &str) -> R<String> {
    if !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        Ok(id.to_string())
    } else {
        Err("ID".into())
    }
}
fn audio_file(app: &AppHandle, id: &str) -> R<PathBuf> {
    Ok(audio_dir(app)?.join(format!("{}.wav", safe_id(id)?)))
}
fn with_db<T>(st: &State<AppState>, f: impl FnOnce(&Connection) -> R<T>) -> R<T> {
    let g = st.db.lock().map_err(|_| "VERROU")?;
    match g.as_ref() {
        Some(c) => f(c),
        None => Err("VERROUILLE".into()),
    }
}
fn header(req: &Request, name: &str) -> R<String> {
    let raw = req.headers().get(name).and_then(|v| v.to_str().ok()).ok_or(format!("EN-TETE {name}"))?;
    Ok(pct_decode(raw))
}
fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}
fn body<'a>(req: &'a Request<'_>) -> R<&'a [u8]> {
    match req.body() {
        InvokeBody::Raw(b) => Ok(b.as_slice()),
        _ => Err("CORPS".into()),
    }
}

// ---------- Coffre ----------

#[tauri::command]
fn vault_status(app: AppHandle, st: State<AppState>) -> R<Value> {
    let init = vault_path(&app)?.exists() && db_path(&app)?.exists();
    let unlocked = st.db.lock().map(|g| g.is_some()).unwrap_or(false);
    Ok(json!({ "initialized": init, "unlocked": unlocked, "version": env!("CARGO_PKG_VERSION") }))
}

fn finish_open(app: &AppHandle, st: &State<AppState>, c: Connection, key: [u8; 32], salt: Vec<u8>) -> R<()> {
    let dbp = db_path(app)?;
    let bk = backups_dir(app)?;
    vault::migrate(&c, &dbp, &bk, &salt)?;
    *st.db.lock().map_err(|_| "VERROU")? = Some(c);
    *st.key.lock().map_err(|_| "VERROU")? = Some(key);
    let _ = vault::daily_backup(&dbp, &bk, &salt);
    *st.salt.lock().map_err(|_| "VERROU")? = Some(salt);
    Ok(())
}

fn cur_salt(st: &State<AppState>) -> R<Vec<u8>> {
    st.salt.lock().map_err(|_| "VERROU")?.clone().ok_or_else(|| "VERROUILLE".to_string())
}

#[tauri::command]
fn vault_create(app: AppHandle, st: State<AppState>, code: String) -> R<()> {
    if code.chars().count() < 4 {
        return Err("COURT".into());
    }
    let vp = vault_path(&app)?;
    let dbp = db_path(&app)?;
    if vp.exists() && dbp.exists() {
        return Err("EXISTE".into());
    }
    let _ = fs::remove_file(&dbp);
    let salt = vault::new_salt();
    let key = vault::derive_key(&code, &salt)?;
    let c = vault::open_db(&dbp, &key)?;
    vault::write_vault(&vp, &vault::VaultFile { salt: hex::encode(&salt), v: 1 })?;
    finish_open(&app, &st, c, key, salt)
}

#[tauri::command]
fn vault_unlock(app: AppHandle, st: State<AppState>, code: String) -> R<()> {
    let vf = vault::read_vault(&vault_path(&app)?).ok_or("ABSENT")?;
    let salt = hex::decode(&vf.salt).map_err(|e| e.to_string())?;
    let key = vault::derive_key(&code, &salt)?;
    let c = vault::open_db(&db_path(&app)?, &key)?;
    finish_open(&app, &st, c, key, salt)
}

#[tauri::command]
fn vault_lock(st: State<AppState>) -> R<()> {
    *st.db.lock().map_err(|_| "VERROU")? = None;
    *st.key.lock().map_err(|_| "VERROU")? = None;
    *st.salt.lock().map_err(|_| "VERROU")? = None;
    Ok(())
}

#[tauri::command]
fn vault_change_code(app: AppHandle, st: State<AppState>, old: String, new: String) -> R<()> {
    if new.chars().count() < 4 {
        return Err("COURT".into());
    }
    let vp = vault_path(&app)?;
    let vf = vault::read_vault(&vp).ok_or("ABSENT")?;
    let salt = hex::decode(&vf.salt).map_err(|e| e.to_string())?;
    let old_key = vault::derive_key(&old, &salt)?;
    if st.key.lock().map_err(|_| "VERROU")?.as_ref() != Some(&old_key) {
        return Err("CODE".into());
    }
    let dbp = db_path(&app)?;
    vault::copy_backup(&dbp, &backups_dir(&app)?, "avant-changement-code", &salt)?;
    let nsalt = vault::new_salt();
    let nkey = vault::derive_key(&new, &nsalt)?;
    with_db(&st, |c| {
        c.execute_batch(&format!("PRAGMA rekey = \"x'{}'\";", hex::encode(nkey))).map_err(|e| e.to_string())
    })?;
    vault::write_vault(&vp, &vault::VaultFile { salt: hex::encode(&nsalt), v: 1 })?;
    *st.key.lock().map_err(|_| "VERROU")? = Some(nkey);
    *st.salt.lock().map_err(|_| "VERROU")? = Some(nsalt);
    Ok(())
}

// ---------- Séances ----------

#[tauri::command]
fn seances_list(st: State<AppState>) -> R<Value> {
    with_db(&st, vault::list)
}
#[tauri::command]
fn seance_get(st: State<AppState>, id: String) -> R<Value> {
    with_db(&st, |c| vault::get(c, &id))
}
#[tauri::command]
fn seance_save(st: State<AppState>, data: Value) -> R<Value> {
    with_db(&st, |c| vault::save(c, data))
}
#[tauri::command]
fn seance_delete(app: AppHandle, st: State<AppState>, id: String) -> R<()> {
    with_db(&st, |c| vault::delete(c, &id))?;
    let _ = fs::remove_file(audio_file(&app, &id)?);
    Ok(())
}
#[tauri::command]
fn settings_get(st: State<AppState>) -> R<Value> {
    with_db(&st, vault::settings_get)
}
#[tauri::command]
fn settings_set(st: State<AppState>, values: Value) -> R<()> {
    with_db(&st, |c| vault::settings_set(c, &values))
}

// ---------- Audio ----------

#[tauri::command]
fn rec_begin(app: AppHandle, st: State<AppState>, id: String, append: bool) -> R<f64> {
    with_db(&st, |_| Ok(()))?;
    let p = audio_file(&app, &id)?;
    let (f, d) = audio::open_for_append(&p, append)?;
    st.recs.lock().map_err(|_| "VERROU")?.insert(id, f);
    Ok(d)
}

#[tauri::command]
fn rec_append(st: State<AppState>, request: Request) -> R<()> {
    let id = header(&request, "x-seance")?;
    let data = body(&request)?;
    let mut g = st.recs.lock().map_err(|_| "VERROU")?;
    let f = g.get_mut(&id).ok_or("NON_OUVERT")?;
    f.write_all(data).map_err(|e| e.to_string())
}

#[tauri::command]
fn rec_end(app: AppHandle, st: State<AppState>, id: String) -> R<f64> {
    if let Some(mut f) = st.recs.lock().map_err(|_| "VERROU")?.remove(&id) {
        f.flush().map_err(|e| e.to_string())?;
    }
    audio::finalize(&audio_file(&app, &id)?)
}

#[tauri::command]
fn pick_audio_file(app: AppHandle, st: State<AppState>) -> R<Option<Value>> {
    let f = app
        .dialog()
        .file()
        .set_title("Choisir un enregistrement audio")
        .add_filter("Audio", &["mp3", "m4a", "aac", "wav", "ogg", "opus", "oga", "flac", "webm", "mp4", "amr", "3gp", "wma"])
        .blocking_pick_file();
    let Some(fp) = f else { return Ok(None) };
    let p = fp.into_path().map_err(|e| e.to_string())?;
    let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let size = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
    *st.picked.lock().map_err(|_| "VERROU")? = Some(p);
    Ok(Some(json!({ "name": name, "size": size })))
}

/// Convertit le fichier choisi en WAV 16 kHz mono pour la séance.
#[tauri::command]
async fn audio_import(app: AppHandle, st: State<'_, AppState>, id: String) -> R<f64> {
    let src = st.picked.lock().map_err(|_| "VERROU")?.clone().ok_or("AUCUN_FICHIER")?;
    let dst = audio_file(&app, &id)?;
    tauri::async_runtime::spawn_blocking(move || audio::convert(&src, &dst))
        .await
        .map_err(|e| e.to_string())?
}

/// Lit le fichier choisi (pour un décodage par le moteur web : opus, webm, amr).
#[tauri::command]
fn audio_read_picked(st: State<AppState>) -> R<Response> {
    let src = st.picked.lock().map_err(|_| "VERROU")?.clone().ok_or("AUCUN_FICHIER")?;
    Ok(Response::new(fs::read(src).map_err(|e| e.to_string())?))
}

/// Écrit un WAV 16 kHz mono déjà préparé par l'interface.
#[tauri::command]
fn audio_write_wav(app: AppHandle, request: Request) -> R<f64> {
    let id = header(&request, "x-seance")?;
    let data = body(&request)?;
    if data.len() < 44 || &data[0..4] != b"RIFF" {
        return Err("WAV".into());
    }
    let p = audio_file(&app, &id)?;
    fs::write(&p, data).map_err(|e| e.to_string())?;
    Ok(audio::duration(&p))
}

#[tauri::command]
fn audio_info(app: AppHandle, id: String) -> R<Value> {
    let p = audio_file(&app, &id)?;
    if !p.exists() {
        return Ok(json!({ "exists": false }));
    }
    Ok(json!({ "exists": true, "duree": audio::duration(&p), "path": p.to_string_lossy() }))
}

#[tauri::command]
fn audio_chunk(app: AppHandle, id: String, start: f64, dur: f64) -> R<Response> {
    Ok(Response::new(audio::chunk(&audio_file(&app, &id)?, start, dur)?))
}

#[tauri::command]
fn audio_delete(app: AppHandle, id: String) -> R<()> {
    let p = audio_file(&app, &id)?;
    if p.exists() {
        fs::remove_file(p).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn audio_export(app: AppHandle, id: String, name: String) -> R<Option<String>> {
    let src = audio_file(&app, &id)?;
    let Some(dst) = app
        .dialog()
        .file()
        .set_file_name(&name)
        .add_filter("Audio WAV", &["wav"])
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let dst = dst.into_path().map_err(|e| e.to_string())?;
    fs::copy(src, &dst).map_err(|e| e.to_string())?;
    Ok(Some(dst.to_string_lossy().into_owned()))
}

// ---------- Fichiers ----------

#[tauri::command]
fn save_file(app: AppHandle, request: Request) -> R<Option<String>> {
    let name = header(&request, "x-name")?;
    let label = header(&request, "x-label")?;
    let ext = header(&request, "x-ext")?;
    let data = body(&request)?;
    let Some(dst) = app.dialog().file().set_file_name(&name).add_filter(&label, &[ext.as_str()]).blocking_save_file()
    else {
        return Ok(None);
    };
    let dst = dst.into_path().map_err(|e| e.to_string())?;
    fs::write(&dst, data).map_err(|e| e.to_string())?;
    Ok(Some(dst.to_string_lossy().into_owned()))
}

#[tauri::command]
fn pick_image(app: AppHandle) -> R<Response> {
    let Some(f) = app.dialog().file().add_filter("Image", &["png", "jpg", "jpeg"]).blocking_pick_file() else {
        return Ok(Response::new(Vec::new()));
    };
    let p = f.into_path().map_err(|e| e.to_string())?;
    let meta = fs::metadata(&p).map_err(|e| e.to_string())?;
    if meta.len() > 3 * 1024 * 1024 {
        return Err("IMAGE_LOURDE".into());
    }
    Ok(Response::new(fs::read(p).map_err(|e| e.to_string())?))
}

#[tauri::command]
fn open_url(app: AppHandle, url: String) -> R<()> {
    let allowed = ["https://claude.ai/", "https://chatgpt.com/", "https://chat.openai.com/"];
    if !allowed.iter().any(|a| url.starts_with(a)) {
        return Err("URL".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

// ---------- Sauvegardes ----------

#[tauri::command]
fn backup_to(app: AppHandle, st: State<AppState>) -> R<Option<String>> {
    let name = format!("Greffier-sauvegarde-{}.greffier", chrono::Local::now().format("%Y-%m-%d"));
    let Some(dst) = app
        .dialog()
        .file()
        .set_title("Sauvegarder la base (clé USB ou autre dossier)")
        .set_file_name(&name)
        .add_filter("Sauvegarde Greffier", &["greffier"])
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let dst = dst.into_path().map_err(|e| e.to_string())?;
    let salt = cur_salt(&st)?;
    let _g = st.db.lock().map_err(|_| "VERROU")?;
    vault::write_backup(&db_path(&app)?, &dst, &salt)?;
    Ok(Some(dst.to_string_lossy().into_owned()))
}

/// Restaure une sauvegarde. Sans code, essaie le code actuel ; sinon le code donné (celui de la sauvegarde).
/// `again` reprend le fichier déjà choisi. La base restaurée est rechiffrée avec le code actuel.
#[tauri::command]
fn restore_from(app: AppHandle, st: State<AppState>, code: Option<String>, again: bool) -> R<Option<String>> {
    let key = st.key.lock().map_err(|_| "VERROU")?.ok_or("VERROUILLE")?;
    let salt = cur_salt(&st)?;
    let src = if again {
        st.picked_backup.lock().map_err(|_| "VERROU")?.clone().ok_or("AUCUN_FICHIER")?
    } else {
        let Some(src) = app
            .dialog()
            .file()
            .set_title("Restaurer une sauvegarde")
            .add_filter("Sauvegarde Greffier", &["greffier", "db"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let p = src.into_path().map_err(|e| e.to_string())?;
        *st.picked_backup.lock().map_err(|_| "VERROU")? = Some(p.clone());
        p
    };
    let (bsalt, bytes) = vault::read_backup(&src)?;
    let bkey = match (&code, &bsalt) {
        (Some(c), Some(bs)) => vault::derive_key(c, bs)?,
        (Some(c), None) => vault::derive_key(c, &salt)?,
        (None, Some(bs)) if bs != &salt => return Err("CODE_SAUVEGARDE".into()),
        _ => key,
    };
    let dir = data_dir(&app)?;
    let tmp = dir.join("restauration.tmp");
    fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;
    let opened = vault::open_db(&tmp, &bkey);
    let c = match opened {
        Ok(c) => c,
        Err(_) => {
            let _ = fs::remove_file(&tmp);
            return Err("CODE_SAUVEGARDE".into());
        }
    };
    if bkey != key {
        c.execute_batch(&format!("PRAGMA rekey = \"x'{}'\";", hex::encode(key))).map_err(|e| e.to_string())?;
    }
    drop(c);
    let dbp = db_path(&app)?;
    let mut g = st.db.lock().map_err(|_| "VERROU")?;
    *g = None;
    vault::copy_backup(&dbp, &backups_dir(&app)?, "avant-restauration", &salt)?;
    fs::rename(&tmp, &dbp).or_else(|_| fs::copy(&tmp, &dbp).map(|_| ())).map_err(|e| e.to_string())?;
    let _ = fs::remove_file(&tmp);
    let c = vault::open_db(&dbp, &key)?;
    vault::migrate(&c, &dbp, &backups_dir(&app)?, &salt)?;
    *g = Some(c);
    Ok(Some(src.to_string_lossy().into_owned()))
}

#[tauri::command]
fn open_backups(app: AppHandle) -> R<()> {
    let d = backups_dir(&app)?;
    app.opener().open_path(d.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn app_quit(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn view(app: AppHandle, st: State<AppState>, action: String) -> R<()> {
    let w = app.get_webview_window("main").ok_or("FENETRE")?;
    apply_view(&w, &st, &action)
}

fn apply_view(w: &WebviewWindow, st: &State<AppState>, action: &str) -> R<()> {
    let mut z = st.zoom.lock().map_err(|_| "VERROU")?;
    if *z == 0.0 {
        *z = 1.0;
    }
    match action {
        "zoom-plus" => *z = (*z + 0.1).min(2.0),
        "zoom-moins" => *z = (*z - 0.1).max(0.6),
        "zoom-normal" => *z = 1.0,
        "plein-ecran" => {
            let fs = w.is_fullscreen().unwrap_or(false);
            return w.set_fullscreen(!fs).map_err(|e| e.to_string());
        }
        _ => return Ok(()),
    }
    w.set_zoom(*z).map_err(|e| e.to_string())
}

fn send_menu(app: &AppHandle, id: &str) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.eval(format!("window.__greffierMenu && window.__greffierMenu({:?})", id));
    }
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let item = |id: &str, label: &str, acc: Option<&str>| MenuItem::with_id(app, id, label, true, acc);
    let fichier = Submenu::with_items(
        app,
        "Fichier",
        true,
        &[
            &item("nouvelle", "Nouvelle séance", Some("CmdOrCtrl+N"))?,
            &item("importer", "Importer un audio…", Some("CmdOrCtrl+O"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("sauvegarder", "Sauvegarder la base sur une clé USB…", Some("CmdOrCtrl+Shift+S"))?,
            &item("restaurer", "Restaurer une sauvegarde…", None)?,
            &item("dossier-sauvegardes", "Dossier des sauvegardes", None)?,
            &PredefinedMenuItem::separator(app)?,
            &item("imprimer", "Imprimer le document…", Some("CmdOrCtrl+P"))?,
            &item("verrouiller", "Verrouiller", Some("CmdOrCtrl+L"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("quitter", "Quitter", Some("CmdOrCtrl+Q"))?,
        ],
    )?;
    let edition = Submenu::with_items(
        app,
        "Édition",
        true,
        &[
            &PredefinedMenuItem::undo(app, Some("Annuler"))?,
            &PredefinedMenuItem::redo(app, Some("Rétablir"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, Some("Couper"))?,
            &PredefinedMenuItem::copy(app, Some("Copier"))?,
            &PredefinedMenuItem::paste(app, Some("Coller"))?,
            &PredefinedMenuItem::select_all(app, Some("Tout sélectionner"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("parametres", "Paramètres…", Some("CmdOrCtrl+,"))?,
        ],
    )?;
    let affichage = Submenu::with_items(
        app,
        "Affichage",
        true,
        &[
            &item("zoom-plus", "Agrandir", Some("CmdOrCtrl+="))?,
            &item("zoom-moins", "Réduire", Some("CmdOrCtrl+-"))?,
            &item("zoom-normal", "Taille normale", Some("CmdOrCtrl+0"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("plein-ecran", "Plein écran", Some("F11"))?,
            &item("theme", "Mode clair ou sombre", None)?,
        ],
    )?;
    let aide = Submenu::with_items(
        app,
        "Aide",
        true,
        &[&item("guide", "Guide d'utilisation", Some("F1"))?, &item("apropos", "À propos de Greffier", None)?],
    )?;
    Menu::with_items(app, &[&fichier, &edition, &affichage, &aide])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .setup(|app| {
            let menu = build_menu(app.handle())?;
            app.set_menu(menu)?;
            app.on_menu_event(|app, ev| {
                let id = ev.id().0.as_str();
                match id {
                    "zoom-plus" | "zoom-moins" | "zoom-normal" | "plein-ecran" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let st = app.state::<AppState>();
                            let _ = apply_view(&w, &st, id);
                        }
                    }
                    _ => send_menu(app, id),
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let st = app.state::<AppState>();
                let mut last = st.last_close.lock().unwrap();
                let recent = last.map(|t| t.elapsed().as_secs() < 4).unwrap_or(false);
                if !recent {
                    *last = Some(Instant::now());
                    api.prevent_close();
                    send_menu(app, "quitter");
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            vault_status,
            vault_create,
            vault_unlock,
            vault_lock,
            vault_change_code,
            seances_list,
            seance_get,
            seance_save,
            seance_delete,
            settings_get,
            settings_set,
            rec_begin,
            rec_append,
            rec_end,
            pick_audio_file,
            audio_import,
            audio_read_picked,
            audio_write_wav,
            audio_info,
            audio_chunk,
            audio_delete,
            audio_export,
            save_file,
            pick_image,
            open_url,
            backup_to,
            restore_from,
            open_backups,
            app_quit,
            view
        ])
        .run(tauri::generate_context!())
        .expect("erreur au lancement de Greffier");
}

#[cfg(test)]
mod tests {
    #[test]
    fn decode_headers() {
        assert_eq!(super::pct_decode("Proc%C3%A8s-verbal%20du%2030.docx"), "Procès-verbal du 30.docx");
        assert_eq!(super::pct_decode("abc%"), "abc%");
        assert!(super::safe_id("a1b2-c3").is_ok());
        assert!(super::safe_id("../x").is_err());
    }
}
