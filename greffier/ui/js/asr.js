// Gestion du moteur de transcription : chargement du modèle, file d'attente, retard.

export const MODELES = [
  { id: 'onnx-community/whisper-base', nom: 'Léger', taille: 'environ 80 Mo', note: 'Rapide sur tout ordinateur. Précision correcte pour une voix claire.' },
  { id: 'onnx-community/whisper-small', nom: 'Équilibré', taille: 'environ 250 Mo', note: 'Recommandé. Bonne précision en français, vitesse raisonnable.' },
  { id: 'onnx-community/whisper-large-v3-turbo', nom: 'Haute précision', taille: 'environ 1 Go', note: 'Meilleure précision. Demande un ordinateur récent avec carte graphique.' },
];

class Moteur extends EventTarget {
  constructor() {
    super();
    this.worker = null;
    this.ready = false;
    this.loading = null;
    this.queue = [];
    this.busy = false;
    this.pending = new Map();
    this.seq = 0;
    this.device = null;
    this.model = null;
    this.speed = null; // secondes traitées par seconde de calcul
  }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  _ensureWorker() {
    if (this.worker) return;
    this.worker = new Worker(new URL('./asr-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => this._msg(e.data);
    this.worker.onerror = (e) => {
      const err = new Error(e.message || 'Erreur du moteur');
      if (this.loading) { this.loading.reject(err); this.loading = null; }
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
      this.worker = null; this.ready = false; this.busy = false;
      this._emit('erreur', err);
    };
  }

  _msg(m) {
    if (m.type === 'progress') this._emit('progression', m.p);
    else if (m.type === 'ready') {
      this.ready = true; this.device = m.device; this.threads = m.threads;
      this._emit('pret', { device: m.device, model: this.model });
      this.loading && this.loading.resolve(m);
      this.loading = null;
    } else if (m.type === 'result' || m.type === 'error') {
      if (m.type === 'error' && !m.id && this.loading) { this.loading.reject(new Error(m.message)); this.loading = null; return; }
      const p = this.pending.get(m.id);
      this.pending.delete(m.id);
      if (m.type === 'result') {
        const sp = m.dur / Math.max(0.001, m.ms / 1000);
        this.speed = this.speed ? this.speed * 0.7 + sp * 0.3 : sp;
        p && p.resolve(m.chunks);
      } else p && p.reject(new Error(m.message));
      this.busy = false;
      this._next();
    }
  }

  load(model, device = 'auto') {
    this._ensureWorker();
    if (this.ready && this.model === model && this.deviceWanted === device) return Promise.resolve({ device: this.device });
    if (this.loading && this.model === model) return this.loading.promise;
    this.model = model; this.deviceWanted = device; this.ready = false;
    let resolve, reject;
    const promise = new Promise((a, b) => { resolve = a; reject = b; });
    this.loading = { promise, resolve, reject };
    this.worker.postMessage({ type: 'load', model, device });
    return promise;
  }

  /** Ajoute une fenêtre audio (Float32 16 kHz). Retourne la promesse des segments. */
  transcrire(audio, offset, { prioritaire = false } = {}) {
    const id = ++this.seq;
    const p = new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
    const job = { id, audio, offset, dur: audio.length / 16000 };
    prioritaire ? this.queue.unshift(job) : this.queue.push(job);
    this._next();
    this._emit('file', this.retard());
    return p;
  }

  _next() {
    this._emit('file', this.retard());
    if (this.busy || !this.ready || !this.queue.length) return;
    const j = this.queue.shift();
    this.busy = true;
    this.worker.postMessage({ type: 'run', id: j.id, audio: j.audio, offset: j.offset }, [j.audio.buffer]);
  }

  /** Durée audio en attente (secondes). */
  retard() { return this.queue.reduce((a, j) => a + j.dur, 0); }

  vider() {
    for (const j of this.queue) { const p = this.pending.get(j.id); p && p.reject(new Error('ANNULE')); this.pending.delete(j.id); }
    this.queue = [];
    this._emit('file', 0);
  }

  async installe(model) {
    try {
      if (!('caches' in self)) return false;
      const c = await caches.open('transformers-cache');
      const keys = await c.keys();
      return keys.some((k) => k.url.includes(model.split('/')[1]) && /onnx/.test(k.url));
    } catch { return false; }
  }
}

export const moteur = new Moteur();

// ---------- Reconnaissance du navigateur (Chrome, Edge), en ligne ----------

export function webSpeechDisponible() {
  return !window.__TAURI_INTERNALS__ && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export class EcouteNavigateur {
  constructor({ onFinal, onInterim, now }) {
    Object.assign(this, { onFinal, onInterim, now });
    this.actif = false;
  }
  start() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.r = new SR();
    this.r.lang = 'fr-FR';
    this.r.continuous = true;
    this.r.interimResults = true;
    this.actif = true;
    this.t0 = this.now();
    this.r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) {
          const t1 = this.now();
          this.onFinal({ t0: this.t0, t1, texte: res[0].transcript.trim() });
          this.t0 = t1;
        } else interim += res[0].transcript;
      }
      this.onInterim && this.onInterim(interim);
    };
    this.r.onend = () => { if (this.actif) { try { this.r.start(); } catch {} } };
    this.r.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') this.actif = false; };
    this.r.start();
  }
  pause() { this.actif = false; try { this.r.stop(); } catch {} }
  resume() { this.actif = true; this.t0 = this.now(); try { this.r.start(); } catch {} }
  stop() { this.actif = false; try { this.r.stop(); } catch {} }
}
