// The rules, with no DOM, audio or SDK: feed it time and signals, get events.
import { parseLine } from './script.js';

const SYLLABLE = 0.19;     // seconds of voice per syllable at a natural pace
const SLIP_HOLD = 0.09;    // lips must move this long before it counts
const SLIP_GAP = 0.5;      // one mistake is one slip, not five
const SETTLE = 1.0;        // after your own line, lips get this long to come to rest
const MUMBLE = 0.75;       // your own line, spoken with a frozen face

export class LineRun {
  constructor(line) {
    this.who = line.who;
    this.words = parseLine(line.text).map((w) => ({ ...w, state: 'todo', slipped: false }));
    this.total = this.words.reduce((n, w) => n + w.syl * SYLLABLE, 0);
    this.t = 0; this.spoken = 0; this.silence = 0; this.over = 0; this.idx = 0;
    this.hold = 0; this.lastSlip = -9; this.frozen = 0; this.mumbled = false; this.done = false; this.voicedAt = null;
    this.cleanVoice = 0; this.allVoice = 0; this.armed = false;
  }
  get progress() { return Math.min(1, this.spoken / this.total); }
  get current() { return this.words[Math.min(this.idx, this.words.length - 1)]; }

  /** voice: mic hears you. moving: Presage sees your lips move. tracked: we can see you. */
  feed(dt, { voice, moving, tracked = true }) {
    const ev = [];
    if (this.done) return ev;
    this.t += dt;
    if (voice) {
      this.voicedAt ??= this.t;
      this.spoken += dt; this.silence = 0; this.allVoice += dt;
      if (this.spoken > this.total) this.over += dt;
    } else if (this.voicedAt !== null) this.silence += dt;

    if (this.who === 'bar') {
      // Judging starts once the lips have come to rest, or after a second of
      // trying it on. No face in view means no evidence, so no penalty.
      if ((tracked && !moving) || this.t > SETTLE) this.armed = true;
      const bad = voice && moving && tracked && this.armed;
      this.hold = bad ? this.hold + dt : 0;
      if (voice && !bad) this.cleanVoice += dt;
      if (this.hold >= SLIP_HOLD && this.t - this.lastSlip > SLIP_GAP) {
        this.lastSlip = this.t;
        const w = this.current;
        if (!w.slipped) { w.slipped = true; ev.push({ type: 'slip', i: this.words.indexOf(w), word: w }); }
      }
    } else {
      this.frozen = voice && !moving && tracked ? this.frozen + dt : Math.max(0, this.frozen - dt * 2);
      if (this.frozen > MUMBLE && !this.mumbled) { this.mumbled = true; ev.push({ type: 'mumble' }); }
    }

    // Light up words as voice time accumulates.
    let acc = 0;
    for (let i = 0; i < this.words.length; i++) {
      acc += this.words[i].syl * SYLLABLE;
      if (i === this.idx && this.spoken >= acc - 1e-6) ev.push(this.finish(i));
    }
    const finished = this.spoken >= this.total && (this.silence > 0.4 || this.over > 2.5);
    const quick = this.progress >= 0.5 && this.silence > 0.9;
    if (finished || quick) {
      while (this.idx < this.words.length) ev.push(this.finish(this.idx));
      this.done = true;
      ev.push({ type: 'done', clean: this.words.every((w) => !w.slipped) });
    }
    return ev;
  }
  finish(i) {
    const w = this.words[i]; this.idx = i + 1;
    w.state = w.slipped ? 'slip' : 'clean';
    return { type: 'word', i, word: w, clean: !w.slipped };
  }
}

export class Show {
  constructor(strictness = 0.5) {
    this.strictness = strictness; this.belief = 60; this.words = 0; this.clean = 0; this.slips = []; this.cracks = 0; this.stony = 0;
    this.mumbles = 0; this.perfect = 0; this.lines = 0; this.letters = {}; this.streak = 0; this.best = 0; this.hooked = 0;
  }
  add(n) { this.belief = Math.max(0, Math.min(100, this.belief + n)); }
  apply(who, e) {
    if (e.type === 'slip') {
      this.slips.push(e.word.text.replace(/[^\w']/g, '')); this.streak = 0;
      for (const l of e.word.letters) this.letters[l] = (this.letters[l] || 0) + 1;
      this.add(-(5 + 4 * this.strictness));
    }
    if (e.type === 'mumble') { this.mumbles++; this.add(-4); }
    if (e.type === 'word' && who === 'bar') {
      this.words++;
      if (e.clean) { this.clean++; this.streak++; this.best = Math.max(this.best, this.streak); this.add(e.word.hard ? 3 : 1.5); }
    }
    if (e.type === 'done' && who === 'bar') { this.lines++; if (e.clean) { this.perfect++; this.add(5); } }
  }
  heckle(cracked) { if (cracked) { this.cracks++; this.add(-8); } else { this.stony++; this.add(6); } }
  get stillness() { return this.words ? this.clean / this.words : 0; }
  get stars() {
    const s = this.stillness - this.cracks * 0.04 - this.hooked * 0.08;
    return s >= 0.97 ? 5 : s >= 0.82 ? 4 : s >= 0.62 ? 3 : s >= 0.4 ? 2 : 1;
  }
  get nemesis() { return Object.entries(this.letters).sort((a, b) => b[1] - a[1])[0]?.[0] || null; }
}

export function review(show) {
  const n = show.nemesis;
  const quotes = {
    5: ['“I checked for strings. There are no strings. I am frightened.”', 'Lips of Stone'],
    4: ['“For one moment I forgot which of them was the dummy.”', 'Headliner'],
    3: ['“A convincing puppet, held by somebody with a busy chin.”', 'Promising Act'],
    2: ['“The lips were very good. I saw all of them.”', 'Matinee Only'],
    1: ['“Two people talking at once. Brave.”', 'Open Mic Night'],
  };
  const [quote, rank] = quotes[show.stars];
  const tips = {
    B: 'Swap B for a soft G or D, made with the tongue behind your teeth.',
    P: 'Swap P for T. Let the tongue pop instead of the lips.',
    M: 'Swap M for N, and hum it through your nose.',
    F: 'Swap F for TH. Nobody listens that closely.',
    V: 'Swap V for the TH in “the”.',
    W: 'Start W as “oo”, far back in the throat.',
  };
  const tip = n ? `Your nemesis is the letter ${n}. ${tips[n]}`
    : show.slips.length ? `“${show.slips[0]}” gave you away. Rest your teeth together and breathe out slowly.`
      : 'Not one slip. Try the Tough Crowd setting.';
  return { quote, rank, tip };
}
