// Transcription hors ligne par Whisper (ONNX), dans un fil séparé.
import { pipeline, env } from '../vendor/transformers.min.js';

env.allowLocalModels = false;
env.useBrowserCache = true;
try { env.useWasmCache = false; } catch {}
const base = new URL('../vendor/', import.meta.url).href;
env.backends.onnx.wasm.wasmPaths = { wasm: base + 'ort-wasm-simd-threaded.asyncify.wasm', mjs: base + 'ort-wasm-simd-threaded.asyncify.mjs' };
const hc = self.navigator?.hardwareConcurrency || 2;
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(8, hc - 1)) : 1;
// Carte graphique : la plus puissante disponible (téléphones et portables à double processeur graphique).
try { env.backends.onnx.webgpu.powerPreference = 'high-performance'; } catch {}

let asr = null;
let current = null;

// Précisions par appareil. En demi-précision (f16), la carte graphique calcule environ deux fois plus vite.
const DTYPES = {
  f16: { encoder_model: 'fp16', decoder_model_merged: 'q4f16' },
  f32: { encoder_model: 'fp32', decoder_model_merged: 'q4' },
  wasm: { encoder_model: 'q8', decoder_model_merged: 'q8' },
};

// Phrases que Whisper produit sur le silence ou la musique.
const PARASITES = [
  /sous-?titr/i, /amara\.org/i, /merci d'avoir regard/i, /abonnez-vous/i, /n'oubliez pas de vous abonner/i,
  /^\s*\.+\s*$/, /^\s*(merci\.?)\s*$/i, /^\s*\[?(musique|music|silence|applaudissements)\]?\s*$/i, /^\s*♪+\s*$/,
];
const parasite = (t) => !t || PARASITES.some((r) => r.test(t));

/** Carte graphique disponible ? Retourne null, 'f32' ou 'f16'. */
async function gpu() {
  try {
    if (!self.navigator?.gpu) return null;
    const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!a) return null;
    return a.features.has('shader-f16') ? 'f16' : 'f32';
  } catch { return null; }
}

let mode = 'wasm';

async function load(model, device) {
  const key = model + '|' + device;
  if (asr && current === key) return { device: mode };
  if (asr && asr.dispose) { try { await asr.dispose(); } catch {} }
  asr = null;
  const progress = (p) => self.postMessage({ type: 'progress', p: { status: p.status, file: p.file, progress: p.progress, loaded: p.loaded, total: p.total } });
  const g = device === 'wasm' ? null : await gpu();
  // Essais du plus rapide au plus sûr.
  const essais = [];
  if (g === 'f16') essais.push(['webgpu', DTYPES.f16, 'webgpu-f16']);
  if (g) essais.push(['webgpu', DTYPES.f32, 'webgpu']);
  essais.push(['wasm', DTYPES.wasm, 'wasm']);
  let derniere;
  for (const [dev, dtype, nom] of essais) {
    try {
      asr = await pipeline('automatic-speech-recognition', model, { device: dev, dtype, progress_callback: progress });
      mode = nom;
      break;
    } catch (e) { derniere = e; asr = null; }
  }
  if (!asr) throw derniere;
  // Préchauffage : la carte graphique prépare ses calculs une fois, avant la première vraie phrase.
  try { await asr(new Float32Array(16000), { language: 'french', task: 'transcribe' }); } catch {}
  current = key;
  return { device: mode };
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      const r = await load(m.model, m.device || 'auto');
      self.postMessage({ type: 'ready', device: r.device, threads: env.backends.onnx.wasm.numThreads });
    } else if (m.type === 'run') {
      if (!asr) throw new Error('MODELE_ABSENT');
      const t = performance.now();
      const dur = m.audio.length / 16000;
      // Jusqu'à 30 s, un seul passage, sans chevauchement ; au-delà, découpage avec recouvrement.
      const opts = { language: 'french', task: 'transcribe', return_timestamps: true };
      if (dur > 29.5) Object.assign(opts, { chunk_length_s: 30, stride_length_s: 5 });
      const out = await asr(m.audio, opts);
      let chunks = (out.chunks || []).map((c) => ({
        t0: m.offset + (c.timestamp?.[0] ?? 0),
        t1: m.offset + (c.timestamp?.[1] ?? dur),
        texte: (c.text || '').trim(),
      }));
      if (!chunks.length && out.text) chunks = [{ t0: m.offset, t1: m.offset + dur, texte: out.text.trim() }];
      chunks = chunks.filter((c) => !parasite(c.texte));
      self.postMessage({ type: 'result', id: m.id, chunks, ms: performance.now() - t, dur });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: m.id, message: String(err?.message || err) });
  }
};
