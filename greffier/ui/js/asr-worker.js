// Transcription hors ligne par Whisper (ONNX), dans un fil séparé.
import { pipeline, env } from '../vendor/transformers.min.js';

env.allowLocalModels = false;
env.useBrowserCache = true;
try { env.useWasmCache = false; } catch {}
const base = new URL('../vendor/', import.meta.url).href;
env.backends.onnx.wasm.wasmPaths = { wasm: base + 'ort-wasm-simd-threaded.asyncify.wasm', mjs: base + 'ort-wasm-simd-threaded.asyncify.mjs' };
const hc = self.navigator?.hardwareConcurrency || 2;
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(6, hc - 1)) : 1;

let asr = null;
let current = null;

const DTYPES = {
  webgpu: {
    'onnx-community/whisper-base': { encoder_model: 'fp32', decoder_model_merged: 'q4' },
    'onnx-community/whisper-small': { encoder_model: 'fp32', decoder_model_merged: 'q4' },
    'onnx-community/whisper-large-v3-turbo': { encoder_model: 'fp16', decoder_model_merged: 'q4' },
  },
  wasm: { encoder_model: 'q8', decoder_model_merged: 'q8' },
};

// Phrases que Whisper produit sur le silence ou la musique.
const PARASITES = [
  /sous-?titr/i, /amara\.org/i, /merci d'avoir regard/i, /abonnez-vous/i, /n'oubliez pas de vous abonner/i,
  /^\s*\.+\s*$/, /^\s*(merci\.?)\s*$/i, /^\s*\[?(musique|music|silence|applaudissements)\]?\s*$/i, /^\s*♪+\s*$/,
];
const parasite = (t) => !t || PARASITES.some((r) => r.test(t));

async function gpuOk() {
  try {
    if (!self.navigator?.gpu) return false;
    const a = await navigator.gpu.requestAdapter();
    return !!a;
  } catch { return false; }
}

async function load(model, device) {
  const key = model + '|' + device;
  if (asr && current === key) return { device };
  if (asr && asr.dispose) { try { await asr.dispose(); } catch {} }
  asr = null;
  let dev = device === 'auto' ? ((await gpuOk()) ? 'webgpu' : 'wasm') : device;
  const progress = (p) => self.postMessage({ type: 'progress', p: { status: p.status, file: p.file, progress: p.progress, loaded: p.loaded, total: p.total } });
  try {
    asr = await pipeline('automatic-speech-recognition', model, {
      device: dev,
      dtype: dev === 'webgpu' ? DTYPES.webgpu[model] || DTYPES.wasm : DTYPES.wasm,
      progress_callback: progress,
    });
  } catch (e) {
    if (dev !== 'webgpu') throw e;
    dev = 'wasm';
    asr = await pipeline('automatic-speech-recognition', model, { device: 'wasm', dtype: DTYPES.wasm, progress_callback: progress });
  }
  current = model + '|' + device;
  return { device: dev };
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
      const out = await asr(m.audio, {
        language: 'french',
        task: 'transcribe',
        return_timestamps: true,
        chunk_length_s: 30,
        stride_length_s: 5,
      });
      const dur = m.audio.length / 16000;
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
