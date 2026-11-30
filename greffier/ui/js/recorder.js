// Captation du micro : PCM 16 kHz mono, niveau sonore, fenêtres découpées aux silences pour la transcription.

const RATE = 16000;

export function f32ToI16(f) {
  const o = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const s = Math.max(-1, Math.min(1, f[i]));
    o[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return o;
}

export function i16ToF32(i) {
  const o = new Float32Array(i.length);
  for (let k = 0; k < i.length; k++) o[k] = i[k] / 0x8000;
  return o;
}

export function rms(f, a = 0, b = f.length) {
  let s = 0;
  for (let i = a; i < b; i++) s += f[i] * f[i];
  return Math.sqrt(s / Math.max(1, b - a));
}

function concat(chunks, total) {
  const o = new Float32Array(total);
  let p = 0;
  for (const c of chunks) { o.set(c, p); p += c.length; }
  return o;
}

/** Rééchantillonne linéairement vers 16 kHz (secours si le contexte audio refuse 16 kHz). */
export function resample(f, from) {
  if (from === RATE) return f;
  const ratio = from / RATE, n = Math.floor(f.length / ratio), o = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * ratio, k = Math.floor(x), t = x - k;
    o[i] = (f[k] || 0) * (1 - t) + (f[k + 1] ?? f[k] ?? 0) * t;
  }
  return o;
}

/** Point de coupe : l'instant le plus calme des dernières secondes. */
export function cutPoint(f, searchSec = 4) {
  const frame = Math.floor(RATE * 0.2);
  const from = Math.max(0, f.length - Math.floor(searchSec * RATE));
  let best = f.length, bestR = Infinity;
  for (let s = from; s + frame <= f.length; s += Math.floor(frame / 2)) {
    const r = rms(f, s, s + frame);
    if (r < bestR) { bestR = r; best = s + Math.floor(frame / 2); }
  }
  return best;
}

export class Recorder {
  constructor({ onPcm, onLevel, onWindow, maxWindow = 24, minWindow = 9 } = {}) {
    Object.assign(this, { onPcm, onLevel, onWindow, maxWindow, minWindow });
    this.state = 'repos';
    this.offset = 0;
    this.samples = 0;
    this.win = [];
    this.winLen = 0;
    this.winStart = 0;
    this.pcmBuf = [];
    this.pcmLen = 0;
    this.quiet = 0;
    this.speech = false;
  }

  get elapsed() { return this.offset + this.samples / RATE; }

  static async devices() {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      return all.filter((d) => d.kind === 'audioinput');
    } catch { return []; }
  }

  async start(deviceId, offset = 0) {
    this.offset = offset;
    this.winStart = offset;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    try {
      this.ctx = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' });
    } catch {
      this.ctx = new AudioContext();
    }
    await this.ctx.audioWorklet.addModule(new URL('./pcm-worklet.js', import.meta.url));
    this.src = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, 'pcm-collecteur', { numberOfInputs: 1, numberOfOutputs: 0 });
    this.node.port.onmessage = (e) => this._block(e.data);
    this.src.connect(this.node);
    this.state = 'enregistrement';
  }

  _block(raw) {
    if (this.state !== 'enregistrement') return;
    const f = resample(raw, this.ctx.sampleRate);
    this.samples += f.length;
    const r = rms(f);
    this.onLevel && this.onLevel(r);

    const i16 = f32ToI16(f);
    this.pcmBuf.push(i16);
    this.pcmLen += i16.length;
    if (this.pcmLen >= RATE) this._flushPcm();

    this.win.push(f);
    this.winLen += f.length;
    if (r > 0.012) { this.speech = true; this.quiet = 0; } else { this.quiet += f.length; }
    const sec = this.winLen / RATE;
    if (sec >= this.maxWindow) this._emit(false);
    else if (sec >= this.minWindow && this.quiet >= RATE * 0.7) this._emit(false);
  }

  _flushPcm() {
    if (!this.pcmLen) return;
    const o = new Int16Array(this.pcmLen);
    let p = 0;
    for (const c of this.pcmBuf) { o.set(c, p); p += c.length; }
    this.pcmBuf = [];
    this.pcmLen = 0;
    this.onPcm && this.onPcm(o);
  }

  _emit(final) {
    if (!this.winLen) return;
    const all = concat(this.win, this.winLen);
    const cut = final ? all.length : cutPoint(all, this.quiet >= RATE * 0.7 ? 1 : 4);
    const part = all.subarray(0, cut);
    const rest = all.slice(cut);
    const t0 = this.winStart;
    this.winStart = t0 + part.length / RATE;
    this.win = rest.length ? [rest] : [];
    this.winLen = rest.length;
    const hadSpeech = this.speech || rms(part) > 0.01;
    this.speech = false;
    this.quiet = 0;
    if (part.length > RATE * 0.5) this.onWindow && this.onWindow(part.slice(0), t0, hadSpeech);
  }

  pause() {
    if (this.state !== 'enregistrement') return;
    this.state = 'pause';
    this._flushPcm();
    this._emit(true);
  }

  resume() { if (this.state === 'pause') this.state = 'enregistrement'; }

  async stop() {
    if (this.state === 'repos') return;
    this.state = 'enregistrement';
    await new Promise((r) => { this.node.port.postMessage('flush'); setTimeout(r, 120); });
    this.state = 'arret';
    this._flushPcm();
    this._emit(true);
    try { this.src.disconnect(); } catch {}
    this.stream.getTracks().forEach((t) => t.stop());
    await this.ctx.close().catch(() => {});
    this.state = 'repos';
  }
}
