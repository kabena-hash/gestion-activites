// Accès aux données. Dans le logiciel Windows : commandes Tauri (base SQLCipher).
// Dans un navigateur : IndexedDB, pour l'essai et la démonstration.

const T = window.__TAURI_INTERNALS__;
export const IS_TAURI = !!(T && T.invoke);

function err(e) {
  const code = typeof e === 'string' ? e : e?.message || String(e);
  const x = new Error(code);
  x.code = code;
  return x;
}

async function inv(cmd, args, opts) {
  try { return await T.invoke(cmd, args, opts); } catch (e) { throw err(e); }
}

const enc = (s) => encodeURIComponent(s);

function toU8(x) {
  if (x instanceof Uint8Array) return x;
  if (x instanceof ArrayBuffer) return new Uint8Array(x);
  if (Array.isArray(x)) return new Uint8Array(x);
  if (x && x.buffer) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
  return new Uint8Array(0);
}

const tauriApi = {
  status: () => inv('vault_status'),
  create: (code) => inv('vault_create', { code }),
  unlock: (code) => inv('vault_unlock', { code }),
  lock: () => inv('vault_lock'),
  changeCode: (old, nouveau) => inv('vault_change_code', { old, new: nouveau }),
  list: () => inv('seances_list'),
  get: (id) => inv('seance_get', { id }),
  save: (data) => inv('seance_save', { data }),
  remove: (id) => inv('seance_delete', { id }),
  settingsGet: () => inv('settings_get'),
  settingsSet: (values) => inv('settings_set', { values }),
  recBegin: (id, append) => inv('rec_begin', { id, append }),
  recAppend: (id, bytes) => inv('rec_append', bytes, { headers: { 'x-seance': id } }),
  recEnd: (id) => inv('rec_end', { id }),
  pickAudio: () => inv('pick_audio_file'),
  importAudio: (id) => inv('audio_import', { id }),
  readPicked: async () => toU8(await inv('audio_read_picked')),
  writeWav: (id, bytes) => inv('audio_write_wav', bytes, { headers: { 'x-seance': id } }),
  async audioInfo(id) {
    const i = await inv('audio_info', { id });
    if (i.exists) i.url = T.convertFileSrc(i.path, 'asset') + '?v=' + Math.round(i.duree * 10);
    return i;
  },
  audioChunk: async (id, start, dur) => {
    const u8 = toU8(await inv('audio_chunk', { id, start, dur }));
    return new Int16Array(u8.buffer, u8.byteOffset, Math.floor(u8.byteLength / 2));
  },
  audioDelete: (id) => inv('audio_delete', { id }),
  audioExport: (id, name) => inv('audio_export', { id, name }),
  saveFile: (name, label, ext, bytes) => inv('save_file', toU8(bytes), { headers: { 'x-name': enc(name), 'x-label': enc(label), 'x-ext': enc(ext) } }),
  pickImage: async () => { const r = toU8(await inv('pick_image')); return r.length ? r : null; },
  openUrl: (url) => inv('open_url', { url }),
  backupTo: () => inv('backup_to'),
  restoreFrom: (code = null, again = false) => inv('restore_from', { code, again }),
  openBackups: () => inv('open_backups'),
  quit: () => inv('app_quit'),
  view: (action) => inv('view', { action }),
};

// ---------- Version navigateur ----------

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('greffier', 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('seances', { keyPath: 'id' });
      db.createObjectStore('kv');
      db.createObjectStore('audio');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
let dbp;
const db = () => (dbp ||= idb());
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then((v) => (out = v));
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
  });
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

async function hashCode(code) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('greffier:' + code));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const recs = new Map();
let unlocked = false;
let picked = null;

function wavHeader(dataLen) {
  const b = new ArrayBuffer(44), v = new DataView(b);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + dataLen, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, dataLen, true);
  return new Uint8Array(b);
}
export { wavHeader };

function pickFile(accept) {
  return new Promise((res) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = accept;
    i.onchange = () => res(i.files[0] || null);
    window.addEventListener('focus', () => setTimeout(() => res(i.files?.[0] || null), 800), { once: true });
    i.click();
  });
}

function download(name, bytes, mime) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime || 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return name;
}

const webApi = {
  async status() {
    const h = await tx('kv', 'readonly', (s) => req(s.get('code')));
    return { initialized: !!h, unlocked, version: '1.0.0', web: true };
  },
  async create(code) {
    if (code.length < 4) throw err('COURT');
    await tx('kv', 'readwrite', async (s) => s.put(await hashCode(code), 'code'));
    unlocked = true;
  },
  async unlock(code) {
    const want = await tx('kv', 'readonly', (s) => req(s.get('code')));
    if (want !== (await hashCode(code))) throw err('CODE');
    unlocked = true;
  },
  async lock() { unlocked = false; },
  async changeCode(old, nouveau) {
    await webApi.unlock(old);
    const hc = await hashCode(nouveau);
    await tx('kv', 'readwrite', (s) => s.put(hc, 'code'));
  },
  async list() {
    const all = await tx('seances', 'readonly', (s) => req(s.getAll()));
    return all.map((d) => ({ id: d.id, titre: d.titre || '', instance: d.instance || '', date: d.date || '', updated: d.updated, docs: Object.keys(d.documents || {}), duree: d.audio?.duree ?? null }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updated || '').localeCompare(a.updated || ''));
  },
  async get(id) {
    const d = await tx('seances', 'readonly', (s) => req(s.get(id)));
    if (!d) throw err('INTROUVABLE');
    return structuredClone(d);
  },
  async save(data) {
    const updated = new Date().toISOString().slice(0, 19);
    const copy = JSON.parse(JSON.stringify({ ...data, updated }));
    await tx('seances', 'readwrite', (s) => s.put(copy));
    return { updated };
  },
  async remove(id) {
    await tx('seances', 'readwrite', (s) => s.delete(id));
    await tx('audio', 'readwrite', (s) => s.delete(id));
  },
  async settingsGet() { return (await tx('kv', 'readonly', (s) => req(s.get('settings')))) || {}; },
  async settingsSet(values) {
    const cur = await webApi.settingsGet();
    await tx('kv', 'readwrite', (s) => s.put({ ...cur, ...values }, 'settings'));
  },
  async recBegin(id, append) {
    const old = append ? await tx('audio', 'readonly', (s) => req(s.get(id))) : null;
    const parts = [];
    if (old) parts.push(new Uint8Array(await old.slice(44).arrayBuffer()));
    recs.set(id, parts);
    return old ? (old.size - 44) / 32000 : 0;
  },
  async recAppend(id, bytes) { recs.get(id)?.push(new Uint8Array(bytes)); },
  async recEnd(id) {
    const parts = recs.get(id) || [];
    recs.delete(id);
    const len = parts.reduce((a, p) => a + p.byteLength, 0);
    const blob = new Blob([wavHeader(len), ...parts], { type: 'audio/wav' });
    await tx('audio', 'readwrite', (s) => s.put(blob, id));
    return len / 32000;
  },
  async pickAudio() {
    picked = await pickFile('audio/*,.opus,.m4a,.amr,.3gp,.webm');
    return picked ? { name: picked.name, size: picked.size } : null;
  },
  async importAudio() { throw err('UNSUPPORTED'); },
  async readPicked() { return new Uint8Array(await picked.arrayBuffer()); },
  async writeWav(id, bytes) {
    const blob = new Blob([bytes], { type: 'audio/wav' });
    await tx('audio', 'readwrite', (s) => s.put(blob, id));
    return (blob.size - 44) / 32000;
  },
  async audioInfo(id) {
    const b = await tx('audio', 'readonly', (s) => req(s.get(id)));
    if (!b) return { exists: false };
    return { exists: true, duree: (b.size - 44) / 32000, url: URL.createObjectURL(b) };
  },
  async audioChunk(id, start, dur) {
    const b = await tx('audio', 'readonly', (s) => req(s.get(id)));
    if (!b) return new Int16Array(0);
    const s0 = 44 + Math.floor(start * 16000) * 2;
    const s1 = Math.min(b.size, s0 + Math.floor(dur * 16000) * 2);
    if (s0 >= b.size) return new Int16Array(0);
    return new Int16Array(await b.slice(s0, s1 - ((s1 - s0) % 2)).arrayBuffer());
  },
  async audioDelete(id) { await tx('audio', 'readwrite', (s) => s.delete(id)); },
  async audioExport(id, name) {
    const b = await tx('audio', 'readonly', (s) => req(s.get(id)));
    return b ? download(name, b, 'audio/wav') : null;
  },
  async saveFile(name, label, ext, bytes) {
    const mime = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain;charset=utf-8', md: 'text/markdown;charset=utf-8' }[ext];
    return download(name, bytes, mime);
  },
  async pickImage() {
    const f = await pickFile('image/png,image/jpeg');
    return f ? new Uint8Array(await f.arrayBuffer()) : null;
  },
  async openUrl(url) { window.open(url, '_blank', 'noopener'); },
  async backupTo() {
    const all = await tx('seances', 'readonly', (s) => req(s.getAll()));
    const settings = await webApi.settingsGet();
    return download(`Greffier-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, new TextEncoder().encode(JSON.stringify({ seances: all, settings })), 'application/json');
  },
  async restoreFrom() {
    const f = await pickFile('.json,application/json');
    if (!f) return null;
    const d = JSON.parse(await f.text());
    for (const s of d.seances || []) await tx('seances', 'readwrite', (st) => st.put(s));
    if (d.settings) await webApi.settingsSet(d.settings);
    return f.name;
  },
  async openBackups() {},
  async quit() { window.close(); },
  async view(action) {
    const z = Number(document.body.style.zoom || 1);
    if (action === 'zoom-plus') document.body.style.zoom = Math.min(2, z + 0.1);
    if (action === 'zoom-moins') document.body.style.zoom = Math.max(0.6, z - 0.1);
    if (action === 'zoom-normal') document.body.style.zoom = 1;
    if (action === 'plein-ecran') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  },
};

export const api = IS_TAURI ? tauriApi : webApi;
