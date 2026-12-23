// Camera -> loopback socket -> SmartSpectra -> game signals.
import { LipMotion, calibrate, quantile } from './lipmath.js';

const W = 640; const H = 360;
const HAPPY = 5; const SURPRISE = 8;

export const SLOW = 'Too few lip readings to judge you fairly. Close other heavy apps.';
export const HINTS = {
  kNoFaceFound: 'I can’t see your face. Look into the mirror.',
  kMultipleFacesFound: 'One ventriloquist at a time, please.',
  kFaceNotCentered: 'Shuffle to the middle.',
  kFaceSizeOutOfRange: 'Move a little closer or further away.',
  kTooDark: 'Too dark. Put a light in front of you.',
  kTooBright: 'Too bright. Turn away from the lamp.',
  kChestNotVisible: 'Lean back so your chest is in the picture.',
  kCameraTuning: 'The camera is adjusting…',
  kFrameRateTooLow: 'The camera is running slowly. More light helps.',
  kExcessiveMotion: 'Hold your head a little steadier.',
  kFaceTooClose: 'Too close! Lean back a little.',
  kFaceTooFar: 'Come a little closer.',
  kFaceTooHigh: 'Slide down a little.',
  kFaceTooLow: 'Sit up a little.',
  kFaceNotForward: 'Face the mirror.',
};
const ERRORS = {
  nokey: 'No Presage API key yet. Put PRESAGE_API_KEY in the .env file and restart the server.',
  kAuthenticationFailed: 'Presage rejected the API key. Check PRESAGE_API_KEY in .env.',
  kCreditExhausted: 'Your Presage credits have run out.',
  kNetworkError: 'Couldn’t reach Presage to check the key. Are you online?',
  taken: 'The show moved to another tab.',
};

export class Sense {
  constructor() {
    this.on = {}; this.lips = new LipMotion(); this.video = document.createElement('video');
    this.video.muted = true; this.video.playsInline = true;
    this.worker = new Worker('/js/sense-worker.js', { type: 'module' }); this.worker.onmessage = (e) => this.message(e.data); this.link = 'closed';
    this.cal = { floor: 0.045, talk: 0.19, threshold: 0.086, clear: true };
    this.samples = null; this.zoom = 1; this.zx = 0.5; this.zy = 0.5; this.happyBase = 5; this.reset();
  }
  reset() {
    this.motion = 0; this.talkFlag = false; this.blink = false; this.happy = 0; this.surprise = 0; this.points = null; this.seenAt = -1e9;
    this.pose = { yaw: 0, pitch: 0, roll: 0 }; this.hint = null; this.hintSince = 0; this.hz = 0; this.latency = 0; this.pulse = null; this.metrics = [];
    this.lips.reset(); this.count = 0; this.countAt = 0; this.history = []; this.neutral = null; this.fps = null;
  }
  emit(k, v) { this.on[k]?.(v); }

  /** Can we currently see the performer well enough to judge them? */
  get tracked() { return this.live && !this.sparse && performance.now() - this.seenAt < 350; }
  /** Too few readings to be fair: the show pauses and says so. */
  get sparse() { return Math.min(this.hz || 99, this.fps ?? 99) < 7; }
  /** Fast per-syllable landmarks, confirmed or topped up by the TALKING model. */
  get moving() {
    if (!this.tracked) return false;
    return this.motion > this.cal.threshold || (this.talkFlag && this.motion > this.cal.threshold * 0.75);
  }
  get smiling() { return this.tracked && this.happy > Math.max(45, this.happyBase + 30); }
  get level() { return Math.min(1.6, this.motion / this.cal.threshold); }

  async openCamera(deviceId) {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      width: { ideal: 1280 }, height: { ideal: 720 }, aspectRatio: { ideal: 16 / 9 }, frameRate: { ideal: 30 },
    } });
    this.stream.getVideoTracks()[0].addEventListener('ended', () => this.emit('error', 'The camera was unplugged or switched off.'));
    this.video.srcObject = this.stream;
    await this.video.play();
    this.crop(); this.feed();
  }
  /** Hand frames to the worker: directly where the browser can, else via the video element. */
  feed() {
    const track = this.stream.getVideoTracks()[0];
    if (window.MediaStreamTrackProcessor) {
      this.track?.stop(); this.track = track.clone();
      const { readable } = new MediaStreamTrackProcessor({ track: this.track, maxBufferSize: 1 });
      this.worker.postMessage({ t: 'stream', stream: readable }, [readable]); return;
    }
    const step = async () => {
      if (this.stream?.getVideoTracks()[0] !== track) return;
      this.video.requestVideoFrameCallback(step);
      if (this.live) { const frame = await createImageBitmap(this.video); this.worker.postMessage({ t: 'frame', frame }, [frame]); }
    };
    this.video.requestVideoFrameCallback(step);
  }

  /** mode: 'face' (the game) or 'pulse' (the stage-fright check). */
  async start({ mode = 'face', telemetry = false } = {}) {
    this.wanted = { mode, telemetry }; this.reset(); this.live = false;
    if (this.link !== 'open') await this.connect();
    this.ready = Promise.withResolvers(); this.ready.promise.catch(() => {});
    this.crop(); this.send({ t: 'start', mode, telemetry });
    const late = setTimeout(() => this.ready.reject(new Error('Presage took too long to start. Check your connection and try again.')), 25000);
    try { await this.ready.promise; } finally { clearTimeout(late); }
    this.live = true; this.worker.postMessage({ t: 'live', on: true, fill: mode === 'face' });
  }
  send(msg) { this.worker.postMessage({ t: 'send', msg }); }
  connect() {
    return new Promise((res, rej) => {
      this.opened = { res, rej }; this.link = 'opening';
      this.worker.postMessage({ t: 'connect', url: `ws://${location.host}/sense` });
    });
  }
  /** Stop sensing. closeCamera also turns the camera light off. */
  async stop({ closeCamera = true } = {}) {
    this.live = false; this.worker.postMessage({ t: 'live', on: false });
    if (closeCamera) { this.dropCamera(); }
    if (this.link === 'open') {
      const done = new Promise((r) => { this.stopped = r; });
      this.send({ t: 'stop' });
      await Promise.race([done, new Promise((r) => setTimeout(r, 6000))]);
    }
    this.points = null;
  }
  dropCamera() { this.track?.stop(); this.track = null; this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.video.srcObject = null; }

  /** Source rectangle: 16:9 cover, optionally zoomed on the face. */
  crop() {
    const vw = this.video.videoWidth; const vh = this.video.videoHeight; if (!vw) return;
    let w = vw; let h = vw * 9 / 16; if (h > vh) { h = vh; w = vh * 16 / 9; }
    w /= this.zoom; h /= this.zoom;
    this.src = [Math.max(0, Math.min(vw - w, vw * this.zx - w / 2)), Math.max(0, Math.min(vh - h, vh * this.zy - h / 2)), w, h];
    this.worker.postMessage({ t: 'src', src: this.src });
  }
  /** Presage returns whole-pixel landmarks, so a distant face gets a digital zoom for sharper lips. */
  frameFace() {
    const p = this.points; if (!p?.[10] || !p?.[152]) return;
    const faceH = Math.abs(p[152][1] - p[10][1]) / H;
    const [sx, sy, sw, sh] = this.src;
    const want = Math.max(1, Math.min(2, this.zoom * 0.42 / faceH));
    if (want < this.zoom * 1.12) return;
    this.zx = (sx + (p[10][0] + p[152][0]) / 2 / W * sw) / this.video.videoWidth;
    this.zy = (sy + ((p[10][1] + p[152][1]) / 2 / H + 0.06) * sh) / this.video.videoHeight;
    this.zoom = want; this.crop(); this.lips.reset();
  }

  message(m) {
    if (m.t === 'm') return this.metricsIn(m);
    if (m.t === 'fps') { this.fps = m.v; return; }
    if (m.t === 'open') { this.link = 'open'; this.opened?.res(); }
    if (m.t === 'closed') {
      this.link = 'closed'; this.opened?.rej(new Error('Lost the stage door. Is the server still running (pnpm start)?'));
      if (this.live) { this.live = false; this.emit('error', 'Lost the connection to the local server. Run pnpm start again.'); }
    }
    if (m.t === 'started') { this.metrics = m.metrics; this.ready?.resolve(); }
    if (m.t === 'stopped') this.stopped?.();
    if (m.t === 'hint') { this.hint = m.code; this.hintSince = performance.now(); this.emit('hint', m.code); }
    if (m.t === 'error') {
      const msg = ERRORS[m.kind] || m.message || 'Sensing stopped unexpectedly.';
      if (m.kind === 'kSustainedLowFrameRate' && this.live) { this.live = false; this.restart(); return; }
      this.ready?.reject(new Error(msg));
      if (this.live && !m.retryable) { this.live = false; this.emit('error', msg); }
    }
  }
  /** A slow patch ends the SDK session. Pick up where we left off; the show waits. */
  async restart() {
    this.restarts = (this.restarts || 0) + 1; this.restarting = true; this.emit('stall', true);
    try { await this.start(this.wanted); this.emit('stall', false); }
    catch (e) { this.live = false; this.emit('error', e.message); } finally { this.restarting = false; }
  }
  metricsIn(m) {
    const now = performance.now();
    if (m.lm) {
      for (const s of m.lm) {
        const v = this.lips.push(s.ts, s.p); if (v === null) continue;
        this.motion = v; this.points = s.p; this.seenAt = now; this.latency += (performance.timeOrigin + now - s.ts - this.latency) * 0.1;
        this.samples?.push(v); this.count++;
        this.history.push(v); if (this.history.length > 150) this.history.shift();
      }
      if (now - this.countAt > 1000) { if (this.countAt) this.hz = this.count * 1000 / (now - this.countAt); this.count = 0; this.countAt = now; }
      this.readPose();
    }
    if (m.talk) this.talkFlag = m.talk.at(-1).on;
    if (m.blink) { const b = m.blink.at(-1).on; if (b && !this.blink) this.emit('blink'); this.blink = b; }
    if (m.ex) { this.happy = m.ex[HAPPY] || 0; this.surprise = m.ex[SURPRISE] || 0; this.ex = m.ex; this.happySamples?.push(this.happy); }
    if (m.pulse) { this.pulse = m.pulse; this.emit('pulse', m.pulse); }
  }
  readPose() {
    const p = this.points; if (!p?.[33] || !p?.[263] || !p?.[1]) return;
    const cx = (p[33][0] + p[263][0]) / 2; const cy = (p[33][1] + p[263][1]) / 2;
    const w = Math.hypot(p[263][0] - p[33][0], p[263][1] - p[33][1]) || 1;
    const raw = { roll: Math.atan2(p[263][1] - p[33][1], p[263][0] - p[33][0]), yaw: (p[1][0] - cx) / w * 2.2, pitch: (p[1][1] - cy) / w };
    this.neutral ??= { ...raw };
    for (const k in raw) {
      this.neutral[k] += (raw[k] - this.neutral[k]) * 0.002;
      this.pose[k] += (raw[k] - this.neutral[k] - this.pose[k]) * 0.35;
    }
  }

  /** Collect lip-motion samples for `ms`, but only while the face is really seen. */
  async collect(ms, { gate = () => true, onProgress, timeout = 30000 } = {}) {
    const out = []; const happy = []; this.samples = []; this.happySamples = happy;
    const t0 = performance.now(); let got = 0; let last = t0;
    while (got < ms && performance.now() - t0 < timeout && (this.live || this.restarting)) {
      await new Promise(requestAnimationFrame);
      const now = performance.now(); const dt = now - last; last = now;
      if (this.tracked && gate()) { got += dt; out.push(...this.samples); }
      this.samples.length = 0; onProgress?.(Math.min(1, got / ms));
    }
    this.samples = null; this.happySamples = null;
    return { motion: out, happy, ok: got >= ms };
  }
  setCalibration(still, talk, strictness) {
    this.raw = { still: still.motion, talk: talk.motion };
    this.happyBase = quantile(still.happy, 0.7);
    this.cal = calibrate(still.motion, talk.motion, strictness);
    return this.cal;
  }
  setStrictness(s) { if (this.raw) this.cal = calibrate(this.raw.still, this.raw.talk, s); }
}
