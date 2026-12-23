// Every sound in the theatre is synthesised here: no samples, no downloads.
const rnd = (a, b) => a + Math.random() * (b - a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export class TheatreAudio {
  constructor() { this.volume = 0.8; }
  /** Call from a click: browsers only allow sound after one. */
  async unlock() {
    if (!this.ctx) {
      const c = this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.master = new GainNode(c, { gain: this.volume });
      this.limit = new DynamicsCompressorNode(c, { threshold: -9, ratio: 10, attack: 0.003, release: 0.2 });
      this.master.connect(this.limit).connect(c.destination);
      this.fx = new GainNode(c, { gain: 1 }); this.music = new GainNode(c, { gain: 0.5 }); this.crowd = new GainNode(c, { gain: 0.8 });
      this.hall = new ConvolverNode(c, { buffer: this.impulse(1.7) }); const wet = new GainNode(c, { gain: 0.35 });
      this.hall.connect(wet).connect(this.master);
      for (const b of [this.fx, this.music, this.crowd]) { b.connect(this.master); b.connect(this.hall); }
      this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.meter = new AnalyserNode(c, { fftSize: 512 }); this.mbuf = new Float32Array(512);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  impulse(sec) {
    const c = this.ctx; const b = c.createBuffer(2, c.sampleRate * sec, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2; }
    return b;
  }
  get t() { return this.ctx.currentTime; }

  env(node, t, a, peak, d) { node.gain.setValueAtTime(0.0001, t); node.gain.linearRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  tone(f, t, d, { type = 'triangle', g = 0.2, a = 0.005, to = f, out = this.fx } = {}) {
    const o = new OscillatorNode(this.ctx, { type, frequency: f }); const v = new GainNode(this.ctx);
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d);
    this.env(v, t, a, g, d); o.connect(v).connect(out); o.start(t); o.stop(t + a + d + 0.05);
  }
  hit(t, d, { type = 'bandpass', f = 2000, q = 1, g = 0.3, a = 0.001, to = f, out = this.fx, pan = 0 } = {}) {
    const s = new AudioBufferSourceNode(this.ctx, { buffer: this.noise, loop: true }); const b = new BiquadFilterNode(this.ctx, { type, frequency: f, Q: q });
    const v = new GainNode(this.ctx); const p = new StereoPannerNode(this.ctx, { pan });
    b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(to, t + d); this.env(v, t, a, g, d);
    s.connect(b).connect(v).connect(p).connect(out); s.start(t, Math.random()); s.stop(t + a + d + 0.05);
  }

  // ------------------------------------------------------------------ stings
  click() { if (!this.ctx) return; this.tone(660, this.t, 0.05, { g: 0.08, type: 'square', to: 520 }); }
  drum(t, f = 150) { this.tone(f, t, 0.16, { type: 'sine', g: 0.6, to: f * 0.5 }); this.hit(t, 0.07, { f: 900, g: 0.12 }); }
  rimshot() {
    const t = this.t + 0.02; this.drum(t, 190); this.drum(t + 0.17, 130); this.hit(t + 0.36, 0.06, { f: 1800, g: 0.5 });
    this.hit(t + 0.36, 0.9, { type: 'highpass', f: 5200, g: 0.22 });
  }
  tick(clean, hard) { const t = this.t; if (clean) this.tone(hard ? 1320 : 990, t, 0.09, { type: 'sine', g: hard ? 0.05 : 0.025 }); }
  slip() { const t = this.t; this.tone(220, t, 0.22, { type: 'sawtooth', g: 0.12, to: 92 }); this.hit(t, 0.05, { f: 700, g: 0.25 }); }
  whoosh() { this.hit(this.t, 1.5, { f: 260, to: 1100, q: 0.7, g: 0.35, a: 0.5 }); }
  roll(d = 1.6) { const t = this.t; const n = Math.floor(d / 0.045); for (let i = 0; i < n; i++) this.hit(t + i * 0.045 + rnd(0, 0.008), 0.05, { f: 1500, g: 0.05 + 0.14 * i / n }); this.hit(t + d, 1.4, { type: 'highpass', f: 4500, g: 0.3 }); this.drum(t + d, 95); }
  fanfare() { const t = this.t; [[60, 0], [64, 0.13], [67, 0.26], [72, 0.4], [76, 0.4], [79, 0.4]].forEach(([m, o]) => { this.tone(hz(m), t + o, o < 0.4 ? 0.14 : 1.1, { type: 'sawtooth', g: 0.09, a: 0.02 }); this.tone(hz(m), t + o, o < 0.4 ? 0.14 : 1.1, { type: 'square', g: 0.03, a: 0.02 }); }); }
  sad() { const t = this.t; [58, 57, 56, 55].forEach((m, i) => this.tone(hz(m), t + i * 0.32, i === 3 ? 1.1 : 0.26, { type: 'sawtooth', g: 0.12, a: 0.03, to: hz(m - (i === 3 ? 1.5 : 0.2)) })); }
  gag(kind) {
    const t = this.t;
    if (kind === 'raspberry') { for (let i = 0; i < 26; i++) this.tone(rnd(70, 105) * (1 - i * 0.008), t + i * 0.036, 0.034, { type: 'sawtooth', g: 0.2 }); this.hit(t, 0.95, { f: 420, q: 0.8, g: 0.2, a: 0.02 }); }
    if (kind === 'boing') for (let i = 0; i < 9; i++) this.tone(190 + 120 * Math.abs(Math.sin(i * 1.3)), t + i * 0.09, 0.1, { type: 'triangle', g: 0.3 * (1 - i / 10), to: 330 - i * 16 });
    if (kind === 'honk') for (const o of [0, 0.22, 0.5]) { this.tone(330, t + o, 0.15, { type: 'sawtooth', g: 0.18, a: 0.02, to: 300 }); this.tone(415, t + o, 0.15, { type: 'square', g: 0.07, a: 0.02, to: 380 }); }
  }

  // ------------------------------------------------------------------- crowd
  /** One vowel pulse through three formants: the building block of every voice. */
  vowel(t, d, f0, F, g, { out = this.crowd, pan = 0, breath = 0.2, to = f0 } = {}) {
    const c = this.ctx; const o = new OscillatorNode(c, { type: 'sawtooth', frequency: f0 }); o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(to, t + d);
    const n = new AudioBufferSourceNode(c, { buffer: this.noise, loop: true }); const ng = new GainNode(c, { gain: breath });
    const e = new GainNode(c); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g, t + Math.min(0.03, d / 3)); e.gain.linearRampToValueAtTime(g * 0.7, t + d * 0.6); e.gain.linearRampToValueAtTime(0.0001, t + d);
    const p = new StereoPannerNode(c, { pan });
    F.forEach((f, i) => { const b = new BiquadFilterNode(c, { type: 'bandpass', frequency: f, Q: 7 }); const bg = new GainNode(c, { gain: [1, 0.55, 0.25][i] }); o.connect(b); n.connect(ng).connect(b); b.connect(bg).connect(e); });
    e.connect(p).connect(out); o.start(t); o.stop(t + d + 0.02); n.start(t, Math.random()); n.stop(t + d + 0.02);
  }
  laugh(size = 0.6) {
    const n = Math.round(4 + size * 11);
    for (let v = 0; v < n; v++) {
      const f0 = Math.random() < 0.5 ? rnd(110, 170) : rnd(210, 330); const s = f0 > 200 ? 1.15 : 1; const pan = rnd(-0.9, 0.9);
      let t = this.t + rnd(0, 0.45); const gap = rnd(0.13, 0.2); const k = Math.round(rnd(3, 5 + size * 5));
      for (let i = 0; i < k; i++, t += gap * (1 + i * 0.03)) this.vowel(t, 0.1, f0 * (1.25 - i * 0.05), [760 * s, 1250 * s, 2700], (0.12 + 0.1 * size) * (1 - i / (k + 2)), { pan, breath: 0.35 });
    }
  }
  clap(t, pan, g) { this.hit(t, 0.028, { f: rnd(900, 2100), q: 1.4, g, out: this.crowd, pan }); }
  applause(size = 0.6, d = 2.4) {
    const people = Math.round(8 + size * 18);
    for (let p = 0; p < people; p++) { const pan = rnd(-1, 1); const r = rnd(0.16, 0.24); for (let t = rnd(0, 0.5); t < d - rnd(0, 0.9); t += r * rnd(0.92, 1.08)) this.clap(this.t + t, pan, 0.1 * (0.5 + size) * (1 - (t / d) ** 3)); }
    if (size > 0.75) for (let i = 0; i < 3; i++) this.tone(rnd(1500, 1900), this.t + rnd(0.2, 1.4), 0.35, { type: 'sine', g: 0.05, a: 0.05, to: 2500, out: this.crowd });
  }
  gasp() { for (let v = 0; v < 9; v++) { const t = this.t + rnd(0, 0.12); this.hit(t, 0.4, { f: rnd(900, 1500), to: rnd(1700, 2500), q: 2, g: 0.09, a: 0.12, out: this.crowd, pan: rnd(-0.9, 0.9) }); } }
  what() { for (let v = 0; v < 5; v++) { const f = rnd(130, 280); this.vowel(this.t + rnd(0, 0.15), 0.3, f, [600, 1000, 2500], 0.14, { pan: rnd(-0.8, 0.8), to: f * 1.5 }); } }
  boo() { for (let v = 0; v < 12; v++) { const f = rnd(100, 220); this.vowel(this.t + rnd(0, 0.3), rnd(0.9, 1.5), f, [320, 800, 2300], 0.16, { pan: rnd(-0.9, 0.9), to: f * 0.8 }); } }
  murmur(on) {
    if (!this.ctx) return;
    if (!this.mur) {
      const c = this.ctx; const s = new AudioBufferSourceNode(c, { buffer: this.noise, loop: true, playbackRate: 0.5 }); const b = new BiquadFilterNode(c, { type: 'bandpass', frequency: 380, Q: 0.8 });
      this.mur = new GainNode(c, { gain: 0 }); const lfo = new OscillatorNode(c, { frequency: 0.7 }); const lg = new GainNode(c, { gain: 90 }); lfo.connect(lg).connect(b.frequency);
      s.connect(b).connect(this.mur).connect(this.crowd); s.start(); lfo.start();
    }
    this.mur.gain.setTargetAtTime(on ? 0.05 : 0, this.t, 0.4);
  }

  // ------------------------------------------------------------------ voices
  /** Mumbled speech for characters nobody recorded. Resolves when it ends. */
  async babble(syl, { pitch = 200, out = this.fx, g = 0.3, onSyl } = {}) {
    const V = [[730, 1090, 2440], [530, 1840, 2480], [390, 1990, 2550], [570, 840, 2410], [440, 1020, 2240]];
    let at = 0;
    for (let i = 0; i < syl; i++) {
      const d = rnd(0.1, 0.17); const f = pitch * rnd(0.85, 1.25) * (i === syl - 1 ? 0.8 : 1);
      setTimeout(() => { if (this.ctx.state === 'running') { this.vowel(this.t, d, f, V[Math.floor(rnd(0, 5))], g, { out, breath: 0.12, to: f * rnd(0.9, 1.1) }); this.hit(this.t, 0.02, { f: rnd(1500, 4000), g: 0.05 }); onSyl?.(); } }, at * 1000);
      at += d + rnd(0.01, 0.05);
    }
    await wait(at * 1000 + 80);
  }
  /** The player's own voice, small, wooden and pleased with itself. */
  asBarnaby(take, onLevel) {
    const c = this.ctx; const s = new AudioBufferSourceNode(c, { buffer: take.buf, playbackRate: 1.38 });
    const a = new BiquadFilterNode(c, { type: 'highpass', frequency: 320 }); const b = new BiquadFilterNode(c, { type: 'peaking', frequency: 1500, Q: 1.2, gain: 8 });
    const w = new BiquadFilterNode(c, { type: 'peaking', frequency: 640, Q: 4, gain: 6 }); const g = new GainNode(c, { gain: 0.95 });
    s.connect(a).connect(b).connect(w).connect(g).connect(this.fx); g.connect(this.meter);
    s.start();
    return new Promise((res) => {
      let on = true; const end = () => { on = false; onLevel?.(0); g.disconnect(); res(); };
      s.onended = end; setTimeout(() => on && end(), take.buf.duration / 1.38 * 1000 + 600);
      const tick = () => { if (!on) return; this.meter.getFloatTimeDomainData(this.mbuf); let x = 0; for (const v of this.mbuf) x += v * v; onLevel?.(Math.min(1, Math.sqrt(x / 512) * 5)); requestAnimationFrame(tick); };
      tick();
    });
  }

  // -------------------------------------------------------------------- band
  /** A slightly tipsy stride piano that loops until told to stop. */
  playBand(on, gain = 0.5) {
    if (!this.ctx) return;
    this.music.gain.setTargetAtTime(on ? gain : 0.0001, this.t, on ? 0.3 : 0.25);
    clearInterval(this.band); if (!on) { this.band = null; return; }
    const B = 0.27; const chords = [[48, 64, 67, 72], [45, 61, 64, 67], [50, 60, 65, 69], [43, 59, 62, 65]];
    const tune = [76, 0, 75, 76, 79, 0, 76, 0, 73, 0, 76, 73, 69, 0, 0, 0, 74, 0, 73, 74, 77, 0, 74, 0, 71, 74, 77, 79, 0, 74, 71, 0];
    let i = 0; let next = this.t + 0.1;
    const key = (m, t, d, g) => { this.tone(hz(m) * rnd(0.998, 1.002), t, d, { g, out: this.music }); this.tone(hz(m) * 2.003, t, d * 0.4, { type: 'sine', g: g * 0.35, out: this.music }); };
    this.band = setInterval(() => {
      while (next < this.t + 0.35) {
        const c = chords[Math.floor(i / 8) % 4]; const swing = i % 2 ? B * 0.18 : 0;
        if (i % 4 === 0) { key(c[0] - (i % 8 ? 5 : 0), next, 0.3, 0.28); }
        if (i % 4 === 2) for (const m of c.slice(1)) key(m, next, 0.14, 0.09);
        const n = tune[i % 32]; if (n) key(n, next + swing, 0.22, 0.17);
        i++; next += B * 0.62;
      }
    }, 90);
  }
}
