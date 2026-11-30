// Collecte le signal du micro par blocs de 2048 échantillons.
class PcmCollecteur extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(2048);
    this.n = 0;
    this.port.onmessage = (e) => { if (e.data === 'flush' && this.n) { this.port.postMessage(this.buf.slice(0, this.n)); this.n = 0; } };
  }
  process(inputs) {
    const ch = inputs[0];
    if (!ch || !ch.length) return true;
    const a = ch[0], b = ch[1];
    for (let i = 0; i < a.length; i++) {
      this.buf[this.n++] = b ? (a[i] + b[i]) * 0.5 : a[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('pcm-collecteur', PcmCollecteur);
