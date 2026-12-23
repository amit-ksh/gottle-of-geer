// Microphone: "is somebody speaking?", plus short in-memory takes that are
// played back as Barnaby. Audio never leaves the page.
import { quantile } from './lipmath.js';

export class Voice {
  constructor(audio) { this.audio = audio; this.rms = 0; this.env = 0; this.floor = 0.004; this.threshold = 0.012; this.active = false; this.lastLoud = -1e9; this.takes = []; this.rec = null; this.held = false; this.pre = []; this.muted = false; }

  async open(deviceId) {
    this.close();
    this.stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: false, channelCount: 1,
    } });
    const ctx = this.audio.ctx;
    if (!this.worklet) { await ctx.audioWorklet.addModule('/js/recorder-worklet.js'); this.worklet = true; }
    this.src = ctx.createMediaStreamSource(this.stream);
    this.hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 110 });
    this.tap = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 0 });
    this.src.connect(this.hp).connect(this.tap);
    this.tap.port.onmessage = (e) => this.chunk(e.data);
  }
  close() { this.stream?.getTracks().forEach((t) => t.stop()); this.src?.disconnect(); if (this.tap) this.tap.port.onmessage = null; this.stream = null; this.rms = 0; }
  get available() { return !!this.stream; }

  chunk(c) {
    let s = 0; for (let i = 0; i < c.length; i++) s += c[i] * c[i];
    const r = Math.sqrt(s / c.length); const k = r > this.rms ? 0.5 : 0.08;
    this.rms += (r - this.rms) * k;
    this.sampling?.push(r);
    const now = performance.now();
    if (this.rms > this.threshold) this.lastLoud = now;
    if (this.rec) this.rec.push(c);
    else { this.pre.push(c); if (this.pre.length > 60) this.pre.shift(); } // ~160 ms, so takes never lose their first letter
  }
  /** True while speaking, with a short tail so gaps between syllables don't flicker. */
  get speaking() { return !this.muted && (this.held || performance.now() - this.lastLoud < 170); }
  /** 0..1 mouth opening for the puppet. */
  mouth(t) {
    const x = this.held ? 0.35 + 0.35 * Math.abs(Math.sin(t * 13) * Math.sin(t * 5.3 + 1)) : Math.max(0, (this.rms - this.threshold * 0.7) / (this.loud || this.threshold * 5));
    return this.speaking ? Math.min(1, x) : 0;
  }
  sample() { this.sampling = []; }
  endSample() { const s = this.sampling || []; this.sampling = null; return s; }
  /** Personal mic gate from room noise and the player's own loud line. */
  calibrate(noise, speech) {
    this.floor = Math.max(0.0008, quantile(noise, 0.95)); const loud = quantile(speech, 0.85);
    this.loud = Math.max(loud * 1.1, this.floor * 6);
    this.threshold = Math.max(this.floor * 1.8, this.floor * (Math.max(loud, this.floor * 3) / this.floor) ** 0.42);
    return loud > this.floor * 2.5;
  }

  beginTake() { this.rec = [...this.pre]; }
  endTake(line, keep = true) {
    const chunks = this.rec; this.rec = null; this.pre = []; if (!chunks?.length || !this.available || !keep) return null;
    const n = chunks.reduce((a, c) => a + c.length, 0); const all = new Float32Array(n); let o = 0;
    for (const c of chunks) { all.set(c, o); o += c.length; }
    // Trim silence, normalise.
    const hop = 256; let a = n; let b = 0; let peak = 0;
    for (let i = 0; i + hop < n; i += hop) {
      let s = 0; for (let j = 0; j < hop; j++) s += all[i + j] ** 2;
      if (Math.sqrt(s / hop) > this.threshold * 0.8) { a = Math.min(a, i); b = i + hop; }
    }
    if (b - a < 0.25 * this.audio.ctx.sampleRate) return null;
    a = Math.max(0, a - 1500); b = Math.min(n, b + 2500);
    const cut = all.slice(a, b); for (const v of cut) peak = Math.max(peak, Math.abs(v));
    const g = 0.85 / (peak || 1); for (let i = 0; i < cut.length; i++) cut[i] *= g * Math.min(1, i / 400, (cut.length - i) / 800);
    const buf = this.audio.ctx.createBuffer(1, cut.length, this.audio.ctx.sampleRate); buf.copyToChannel(cut, 0);
    const take = { buf, line }; this.takes.push(take); return take;
  }
  forget() { this.takes.length = 0; this.pre.length = 0; this.rec = null; }
}
