// Compte Rendu de Réunion : cœur du logiciel (Windows et Android).
// Conception et maintenance : P. Bendé André.

use base64::{engine::general_purpose::STANDARD, Engine};
use rusqlite::{params, Connection, OptionalExtension};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

const SCHEMA_VERSION: i64 = 1;
const COPIES_GARDEES: usize = 60;

pub struct Db {
    conn: Mutex<Connection>,
    path: PathBuf,
    backups: PathBuf,
}

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

/// Ouvre la base, applique les migrations numérotées et fait la copie du jour.
pub fn open_db(dir: &Path) -> Result<Db, String> {
    fs::create_dir_all(dir).map_err(err)?;
    let path = dir.join("comptes-rendus.db");
    let backups = dir.join("sauvegardes");
    fs::create_dir_all(&backups).map_err(err)?;
    let conn = Connection::open(&path).map_err(err)?;
    conn.execute_batch(
        "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
         CREATE TABLE IF NOT EXISTS meta(cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);",
    )
    .map_err(err)?;
    let version: i64 = conn
        .query_row("SELECT valeur FROM meta WHERE cle='schema_version'", [], |r| {
            r.get::<_, String>(0)
        })
        .optional()
        .map_err(err)?
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);
    if version < SCHEMA_VERSION {
        if version > 0 {
            let p = backups.join(format!("avant-migration-v{}-{}.db", version, horodatage()));
            vacuum_into(&conn, &p)?;
        }
        migrer(&conn, version)?;
    }
    let db = Db { conn: Mutex::new(conn), path, backups };
    copie_du_jour(&db)?;
    Ok(db)
}

fn migrer(conn: &Connection, depuis: i64) -> Result<(), String> {
    if depuis < 1 {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS donnees(cle TEXT PRIMARY KEY, valeur TEXT NOT NULL, modifie TEXT NOT NULL);",
        )
        .map_err(err)?;
    }
    conn.execute(
        "INSERT OR REPLACE INTO meta(cle, valeur) VALUES('schema_version', ?1)",
        params![SCHEMA_VERSION.to_string()],
    )
    .map_err(err)?;
    Ok(())
}

fn horodatage() -> String {
    chrono::Local::now().format("%Y-%m-%d-%H%M%S").to_string()
}

fn vacuum_into(conn: &Connection, dest: &Path) -> Result<(), String> {
    if dest.exists() {
        fs::remove_file(dest).map_err(err)?;
    }
    conn.execute("VACUUM INTO ?1", params![dest.to_string_lossy().to_string()])
        .map_err(err)?;
    Ok(())
}

/// Une copie par jour, les 60 plus récentes sont gardées.
fn copie_du_jour(db: &Db) -> Result<(), String> {
    let nom = format!("cr-{}.db", chrono::Local::now().format("%Y-%m-%d"));
    let dest = db.backups.join(nom);
    if !dest.exists() {
        let conn = db.conn.lock().map_err(err)?;
        vacuum_into(&conn, &dest)?;
    }
    let mut copies: Vec<PathBuf> = fs::read_dir(&db.backups)
        .map_err(err)?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.starts_with("cr-") && n.ends_with(".db"))
                .unwrap_or(false)
        })
        .collect();
    copies.sort();
    if copies.len() > COPIES_GARDEES {
        for p in &copies[..copies.len() - COPIES_GARDEES] {
            let _ = fs::remove_file(p);
        }
    }
    Ok(())
}

pub fn lire(db: &Db) -> Result<Option<String>, String> {
    let conn = db.conn.lock().map_err(err)?;
    conn.query_row("SELECT valeur FROM donnees WHERE cle='base'", [], |r| r.get(0))
        .optional()
        .map_err(err)
}

pub fn ecrire(db: &Db, json: &str) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(json).map_err(|e| format!("données invalides : {e}"))?;
    let conn = db.conn.lock().map_err(err)?;
    conn.execute(
        "INSERT OR REPLACE INTO donnees(cle, valeur, modifie) VALUES('base', ?1, ?2)",
        params![json, chrono::Local::now().to_rfc3339()],
    )
    .map_err(err)?;
    Ok(())
}

#[tauri::command]
fn db_load(db: State<'_, Db>) -> Result<Option<String>, String> {
    lire(&db)
}

#[tauri::command]
fn db_save(db: State<'_, Db>, json: String) -> Result<(), String> {
    ecrire(&db, &json)
}

#[tauri::command]
async fn save_file(app: AppHandle, name: String, data: String) -> Result<Option<String>, String> {
    let bytes = STANDARD.decode(data.as_bytes()).map_err(err)?;
    #[cfg(desktop)]
    {
        use tauri_plugin_dialog::DialogExt;
        let ext = name.rsplit('.').next().unwrap_or("").to_string();
        let mut d = app.dialog().file().set_file_name(&name);
        if !ext.is_empty() {
            d = d.add_filter(format!("Fichier .{ext}"), &[ext.as_str()]);
        }
        match d.blocking_save_file() {
            Some(fp) => {
                let p = fp.into_path().map_err(err)?;
                fs::write(&p, &bytes).map_err(err)?;
                Ok(Some(p.display().to_string()))
            }
            None => Ok(None),
        }
    }
    #[cfg(mobile)]
    {
        let _ = (app, bytes, name);
        Err("enregistrement géré par Android".into())
    }
}

#[cfg(desktop)]
async fn copie_usb(app: &AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let nom = format!("comptes-rendus-{}.db", chrono::Local::now().format("%Y-%m-%d"));
    let choix = app
        .dialog()
        .file()
        .set_title("Sauvegarder la base sur une clé USB")
        .set_file_name(&nom)
        .add_filter("Base Comptes Rendus", &["db"])
        .blocking_save_file();
    let Some(fp) = choix else { return Ok(None) };
    let dest = fp.into_path().map_err(err)?;
    let db = app.state::<Db>();
    let conn = db.conn.lock().map_err(err)?;
    vacuum_into(&conn, &dest)?;
    Ok(Some(dest.display().to_string()))
}

#[tauri::command]
async fn backup_usb(app: AppHandle) -> Result<Option<String>, String> {
    #[cfg(desktop)]
    {
        copie_usb(&app).await
    }
    #[cfg(mobile)]
    {
        let _ = app;
        Ok(None)
    }
}

#[tauri::command]
fn open_backups(app: AppHandle, db: State<'_, Db>) -> Result<(), String> {
    app.opener()
        .open_path(db.backups.to_string_lossy().to_string(), None::<&str>)
        .map_err(err)
}

#[tauri::command]
fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    let ok = url.starts_with("https://") || url.starts_with("http://") || url.starts_with("mailto:");
    if !ok {
        return Err("adresse refusée".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(err)
}

#[tauri::command]
fn db_path(db: State<'_, Db>) -> String {
    db.path.display().to_string()
}

#[cfg(desktop)]
struct Zoom(Mutex<f64>);

#[cfg(desktop)]
fn menu(app: &AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
    let it = |id: &str, t: &str, acc: Option<&str>| {
        let mut b = MenuItemBuilder::with_id(id, t);
        if let Some(a) = acc {
            b = b.accelerator(a);
        }
        b.build(app)
    };
    let fichier = SubmenuBuilder::new(app, "Fichier")
        .item(&it("save", "Enregistrer", Some("CmdOrCtrl+S"))?)
        .item(&it("usb", "Sauvegarder la base sur une clé USB…", None)?)
        .item(&it("backups", "Dossier des sauvegardes", None)?)
        .separator()
        .item(&it("print", "Imprimer le compte rendu…", Some("CmdOrCtrl+P"))?)
        .separator()
        .item(&it("quit", "Quitter", None)?)
        .build()?;
    let edition = SubmenuBuilder::new(app, "Édition")
        .item(&PredefinedMenuItem::undo(app, Some("Annuler"))?)
        .item(&PredefinedMenuItem::redo(app, Some("Rétablir"))?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, Some("Couper"))?)
        .item(&PredefinedMenuItem::copy(app, Some("Copier"))?)
        .item(&PredefinedMenuItem::paste(app, Some("Coller"))?)
        .item(&PredefinedMenuItem::select_all(app, Some("Tout sélectionner"))?)
        .build()?;
    let affichage = SubmenuBuilder::new(app, "Affichage")
        .item(&it("zoom_in", "Agrandir", Some("CmdOrCtrl+="))?)
        .item(&it("zoom_out", "Réduire", Some("CmdOrCtrl+-"))?)
        .item(&it("zoom_reset", "Taille normale", Some("CmdOrCtrl+0"))?)
        .separator()
        .item(&it("fullscreen", "Plein écran", Some("F11"))?)
        .build()?;
    let aide = SubmenuBuilder::new(app, "Aide")
        .item(&it("help", "Guide d'utilisation", Some("F1"))?)
        .item(&it("about", "À propos", None)?)
        .build()?;
    MenuBuilder::new(app).items(&[&fichier, &edition, &affichage, &aide]).build()
}

#[cfg(desktop)]
fn js(app: &AppHandle, code: &str) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.eval(code);
    }
}

#[cfg(desktop)]
fn on_menu(app: &AppHandle, id: &str) {
    let w = app.get_webview_window("main");
    match id {
        "save" => js(app, "window.CRMenu&&CRMenu('save')"),
        "print" => js(app, "window.CRMenu&&CRMenu('print')"),
        "help" => js(app, "window.CRMenu&&CRMenu('help')"),
        "about" => js(app, "window.CRMenu&&CRMenu('about')"),
        "quit" => app.exit(0),
        "backups" => {
            let db = app.state::<Db>();
            let _ = app.opener().open_path(db.backups.to_string_lossy().to_string(), None::<&str>);
        }
        "usb" => {
            let a = app.clone();
            tauri::async_runtime::spawn(async move {
                let msg = match copie_usb(&a).await {
                    Ok(Some(p)) => format!("Base copiée : {p}"),
                    Ok(None) => return,
                    Err(e) => format!("Copie impossible : {e}"),
                };
                let lit = serde_json::to_string(&msg).unwrap_or_default();
                js(&a, &format!("window.CRToast&&CRToast({lit})"));
            });
        }
        "zoom_in" | "zoom_out" | "zoom_reset" => {
            let z = app.state::<Zoom>();
            let mut v = z.0.lock().unwrap();
            *v = match id {
                "zoom_in" => (*v + 0.1).min(2.0),
                "zoom_out" => (*v - 0.1).max(0.5),
                _ => 1.0,
            };
            if let Some(w) = w {
                let _ = w.set_zoom(*v);
            }
        }
        "fullscreen" => {
            if let Some(w) = w {
                let f = w.is_fullscreen().unwrap_or(false);
                let _ = w.set_fullscreen(!f);
            }
        }
        _ => {}
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }));
    }
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let db = open_db(&dir).map_err(|e| -> Box<dyn std::error::Error> { e.into() })?;
            app.manage(db);
            #[cfg(desktop)]
            {
                app.manage(Zoom(Mutex::new(1.0)));
                let m = menu(app.handle())?;
                app.set_menu(m)?;
                app.on_menu_event(|app, ev| on_menu(app, ev.id().as_ref()));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db_load, db_save, save_file, backup_usb, open_backups, open_url, db_path
        ])
        .run(tauri::generate_context!())
        .expect("erreur au lancement de Compte Rendu de Réunion");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(n: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("crr-test-{n}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        p
    }

    #[test]
    fn ecrire_puis_lire() {
        let d = tmp("rw");
        let db = open_db(&d).unwrap();
        assert_eq!(lire(&db).unwrap(), None);
        ecrire(&db, r#"{"meetings":[{"id":"a","titre":"Conseil"}]}"#).unwrap();
        assert!(lire(&db).unwrap().unwrap().contains("Conseil"));
        assert!(ecrire(&db, "pas du json").is_err());
        drop(db);
        // réouverture : les données restent, la version du schéma est gardée
        let db = open_db(&d).unwrap();
        assert!(lire(&db).unwrap().unwrap().contains("Conseil"));
        let conn = db.conn.lock().unwrap();
        let v: String = conn
            .query_row("SELECT valeur FROM meta WHERE cle='schema_version'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(v, SCHEMA_VERSION.to_string());
    }

    #[test]
    fn copie_quotidienne_et_rotation() {
        let d = tmp("bk");
        let db = open_db(&d).unwrap();
        for i in 0..70 {
            fs::write(db.backups.join(format!("cr-2000-01-{:02}.db", i)), b"x").unwrap();
        }
        copie_du_jour(&db).unwrap();
        let n = fs::read_dir(&db.backups).unwrap().count();
        assert_eq!(n, COPIES_GARDEES);
        let du_jour = db.backups.join(format!("cr-{}.db", chrono::Local::now().format("%Y-%m-%d")));
        assert!(du_jour.exists());
    }
}
