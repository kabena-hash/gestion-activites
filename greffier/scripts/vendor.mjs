// Copie dans ui/vendor les fichiers du moteur de transcription (Transformers.js et ONNX Runtime).
import { copyFileSync, mkdirSync } from 'node:fs';
const out = new URL('../ui/vendor/', import.meta.url);
mkdirSync(out, { recursive: true });
const nm = new URL('../node_modules/', import.meta.url);
copyFileSync(new URL('@huggingface/transformers/dist/transformers.min.js', nm), new URL('transformers.min.js', out));
for (const f of ['ort-wasm-simd-threaded.asyncify.wasm', 'ort-wasm-simd-threaded.asyncify.mjs']) copyFileSync(new URL('onnxruntime-web/dist/' + f, nm), new URL(f, out));
console.log('vendor prêt');
