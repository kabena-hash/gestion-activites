//! Coffre : base SQLite chiffrée par SQLCipher, clé dérivée du code d'accès par Argon2id.

use std::fs;
use std::path::{Path, PathBuf};

use argon2::{Algorithm, Argon2, Params, Version};
use rand::RngCore;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const SCHEMA_VERSION: i64 = 1;
pub const BACKUPS_KEPT: usize = 60;

#[derive(Serialize, Deserialize)]
pub struct VaultFile {
    pub salt: String,
    pub v: u32,
}

pub fn derive_key(code: &str, salt: &[u8]) -> Result<[u8; 32], String> {
    let params = Params::new(32 * 1024, 3, 1, Some(32)).map_err(|e| e.to_string())?;
    let a = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut out = [0u8; 32];
    a.hash_password_into(code.as_bytes(), salt, &mut out).map_err(|e| e.to_string())?;
    Ok(out)
}

pub fn new_salt() -> Vec<u8> {
    let mut s = vec![0u8; 16];
    rand::thread_rng().fill_bytes(&mut s);
    s
}

pub fn read_vault(path: &Path) -> Option<VaultFile> {
    let t = fs::read_to_string(path).ok()?;
    serde_json::from_str(&t).ok()
}

pub fn write_vault(path: &Path, v: &VaultFile) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec(v).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

/// Ouvre la base avec la clé brute ; échoue si la clé est mauvaise.
pub fn open_db(path: &Path, key: &[u8; 32]) -> Result<Connection, String> {
    let c = Connection::open(path).map_err(|e| e.to_string())?;
    c.execute_batch(&format!("PRAGMA key = \"x'{}'\";", hex::encode(key))).map_err(|e| e.to_string())?;
    c.query_row("SELECT count(*) FROM sqlite_master", [], |r| r.get::<_, i64>(0))
        .map_err(|_| "CODE".to_string())?;
    c.execute_batch("PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON;").map_err(|e| e.to_string())?;
    Ok(c)
}

pub fn migrate(c: &Connection, db_path: &Path, backups: &Path, salt: &[u8]) -> Result<(), String> {
    c.execute_batch("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);")
        .map_err(|e| e.to_string())?;
    let v: i64 = c
        .query_row("SELECT v FROM meta WHERE k='schema_version'", [], |r| r.get::<_, String>(0))
        .optional()
        .map_err(|e| e.to_string())?
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);
    if v > 0 && v < SCHEMA_VERSION {
        copy_backup(db_path, backups, "avant-migration", salt)?;
    }
    if v < 1 {
        c.execute_batch(
            "CREATE TABLE IF NOT EXISTS seances (
                id TEXT PRIMARY KEY,
                titre TEXT NOT NULL DEFAULT '',
                instance TEXT NOT NULL DEFAULT '',
                date TEXT NOT NULL DEFAULT '',
                updated TEXT NOT NULL,
                data TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS seances_date ON seances(date DESC);
             CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);",
        )
        .map_err(|e| e.to_string())?;
    }
    c.execute(
        "INSERT INTO meta(k,v) VALUES('schema_version',?1) ON CONFLICT(k) DO UPDATE SET v=excluded.v",
        params![SCHEMA_VERSION.to_string()],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn now() -> String {
    chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string()
}

pub const MAGIC: &[u8; 8] = b"GRFSAV01";

/// Écrit une sauvegarde : signature, sel du coffre, puis la base chiffrée telle quelle.
pub fn write_backup(db_path: &Path, dst: &Path, salt: &[u8]) -> Result<(), String> {
    let data = fs::read(db_path).map_err(|e| e.to_string())?;
    let mut out = Vec::with_capacity(data.len() + 24);
    out.extend_from_slice(MAGIC);
    out.extend_from_slice(salt);
    out.extend_from_slice(&data);
    let tmp = dst.with_extension("part");
    fs::write(&tmp, out).map_err(|e| e.to_string())?;
    fs::rename(&tmp, dst).map_err(|e| e.to_string())
}

/// Lit une sauvegarde : retourne (sel éventuel, octets de la base).
pub fn read_backup(src: &Path) -> Result<(Option<Vec<u8>>, Vec<u8>), String> {
    let data = fs::read(src).map_err(|e| e.to_string())?;
    if data.len() > 24 && &data[0..8] == MAGIC {
        Ok((Some(data[8..24].to_vec()), data[24..].to_vec()))
    } else {
        Ok((None, data))
    }
}

pub fn copy_backup(db_path: &Path, backups: &Path, label: &str, salt: &[u8]) -> Result<PathBuf, String> {
    fs::create_dir_all(backups).map_err(|e| e.to_string())?;
    let name = format!("greffier-{}-{}.greffier", chrono::Local::now().format("%Y%m%d-%H%M%S"), label);
    let dst = backups.join(name);
    write_backup(db_path, &dst, salt)?;
    prune(backups);
    Ok(dst)
}

pub fn prune(backups: &Path) {
    let mut files: Vec<PathBuf> = fs::read_dir(backups)
        .map(|rd| {
            rd.filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|p| p.extension().map(|x| x == "greffier").unwrap_or(false))
                .collect()
        })
        .unwrap_or_default();
    files.sort();
    while files.len() > BACKUPS_KEPT {
        let _ = fs::remove_file(files.remove(0));
    }
}

/// Copie quotidienne : une par jour, à l'ouverture.
pub fn daily_backup(db_path: &Path, backups: &Path, salt: &[u8]) -> Result<(), String> {
    let today = chrono::Local::now().format("greffier-%Y%m%d-").to_string();
    let exists = fs::read_dir(backups)
        .map(|rd| rd.filter_map(|e| e.ok()).any(|e| e.file_name().to_string_lossy().starts_with(&today)))
        .unwrap_or(false);
    if !exists && db_path.exists() {
        copy_backup(db_path, backups, "auto", salt)?;
    }
    Ok(())
}

pub fn list(c: &Connection) -> Result<Value, String> {
    let mut st = c
        .prepare("SELECT id, titre, instance, date, updated, data FROM seances ORDER BY date DESC, updated DESC")
        .map_err(|e| e.to_string())?;
    let rows = st
        .query_map([], |r| {
            let data: String = r.get(5)?;
            let d: Value = serde_json::from_str(&data).unwrap_or(Value::Null);
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "titre": r.get::<_, String>(1)?,
                "instance": r.get::<_, String>(2)?,
                "date": r.get::<_, String>(3)?,
                "updated": r.get::<_, String>(4)?,
                "docs": d.get("documents").and_then(|x| x.as_object()).map(|o| o.keys().cloned().collect::<Vec<_>>()).unwrap_or_default(),
                "duree": d.get("audio").and_then(|a| a.get("duree")).cloned().unwrap_or(Value::Null),
            }))
        })
        .map_err(|e| e.to_string())?;
    let v: Vec<Value> = rows.filter_map(|r| r.ok()).collect();
    Ok(Value::Array(v))
}

pub fn get(c: &Connection, id: &str) -> Result<Value, String> {
    let s: Option<String> = c
        .query_row("SELECT data FROM seances WHERE id=?1", params![id], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    match s {
        Some(s) => serde_json::from_str(&s).map_err(|e| e.to_string()),
        None => Err("INTROUVABLE".into()),
    }
}

pub fn save(c: &Connection, mut data: Value) -> Result<Value, String> {
    let id = data.get("id").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).ok_or("ID")?.to_string();
    let txt = |k: &str| data.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
    let (titre, instance, date) = (txt("titre"), txt("instance"), txt("date"));
    let updated = now();
    data["updated"] = Value::String(updated.clone());
    let body = serde_json::to_string(&data).map_err(|e| e.to_string())?;
    c.execute(
        "INSERT INTO seances(id,titre,instance,date,updated,data) VALUES(?1,?2,?3,?4,?5,?6)
         ON CONFLICT(id) DO UPDATE SET titre=excluded.titre, instance=excluded.instance, date=excluded.date,
         updated=excluded.updated, data=excluded.data",
        params![id, titre, instance, date, updated, body],
    )
    .map_err(|e| e.to_string())?;
    Ok(json!({ "updated": updated }))
}

pub fn delete(c: &Connection, id: &str) -> Result<(), String> {
    c.execute("DELETE FROM seances WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn settings_get(c: &Connection) -> Result<Value, String> {
    let mut st = c.prepare("SELECT k, v FROM settings").map_err(|e| e.to_string())?;
    let mut m = serde_json::Map::new();
    let rows = st
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;
    for (k, v) in rows.flatten() {
        m.insert(k, serde_json::from_str(&v).unwrap_or(Value::String(v)));
    }
    Ok(Value::Object(m))
}

pub fn settings_set(c: &Connection, values: &Value) -> Result<(), String> {
    let o = values.as_object().ok_or("OBJET")?;
    for (k, v) in o {
        c.execute(
            "INSERT INTO settings(k,v) VALUES(?1,?2) ON CONFLICT(k) DO UPDATE SET v=excluded.v",
            params![k, serde_json::to_string(v).map_err(|e| e.to_string())?],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_open_wrong_key_crud_rekey() {
        let dir = std::env::temp_dir().join(format!("greffier-vault-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let db = dir.join("g.db");
        let bk = dir.join("b");
        let salt = new_salt();
        let k = derive_key("2468", &salt).unwrap();
        {
            let c = open_db(&db, &k).unwrap();
            migrate(&c, &db, &bk, &salt).unwrap();
            save(&c, json!({"id":"s1","titre":"Conseil","date":"2026-11-30","instance":"CPP"})).unwrap();
            settings_set(&c, &json!({"organisation":"Paroisse X"})).unwrap();
        }
        let bad = derive_key("1111", &salt).unwrap();
        assert_eq!(open_db(&db, &bad).err().as_deref(), Some("CODE"));
        let c = open_db(&db, &k).unwrap();
        migrate(&c, &db, &bk, &salt).unwrap();
        assert_eq!(get(&c, "s1").unwrap()["titre"], "Conseil");
        assert_eq!(list(&c).unwrap().as_array().unwrap().len(), 1);
        assert_eq!(settings_get(&c).unwrap()["organisation"], "Paroisse X");
        let k2 = derive_key("9999", &salt).unwrap();
        c.execute_batch(&format!("PRAGMA rekey = \"x'{}'\";", hex::encode(k2))).unwrap();
        drop(c);
        assert!(open_db(&db, &k).is_err());
        let c = open_db(&db, &k2).unwrap();
        delete(&c, "s1").unwrap();
        assert!(get(&c, "s1").is_err());
        drop(c);
        daily_backup(&db, &bk, &salt).unwrap();
        assert_eq!(fs::read_dir(&bk).unwrap().count(), 1);
        daily_backup(&db, &bk, &salt).unwrap();
        assert_eq!(fs::read_dir(&bk).unwrap().count(), 1);
        let f = fs::read_dir(&bk).unwrap().next().unwrap().unwrap().path();
        let (sl, bytes) = read_backup(&f).unwrap();
        assert_eq!(sl.unwrap(), salt);
        let rest = dir.join("r.db");
        fs::write(&rest, bytes).unwrap();
        assert!(open_db(&rest, &k2).is_ok());
        // la copie est chiffrée
        let raw = fs::read(&db).unwrap();
        assert!(!raw.starts_with(b"SQLite format 3"));
        fs::remove_dir_all(&dir).ok();
    }
}
