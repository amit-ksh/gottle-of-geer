import { Stage } from './stage.js';
import { TheatreAudio } from './audio.js';
import { Sense, HINTS, SLOW } from './sense.js';
import { Voice } from './voice.js';
import { LineRun, Show, review } from './referee.js';
import { ROUTINES, HECKLERS, parseLine, plain } from './script.js';
import { wasStill } from './lipmath.js';
import { savePoster } from './poster.js';

const $ = (s, el = document) => el.querySelector(s);
const params = new URLSearchParams(location.search);
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// ---------------------------------------------------------------- settings
const DEFAULTS = { strict: 0.5, volume: 0.8, face: true, keepVoice: true, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches };
const load = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return { ...d }; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window: play on */ } };
const cfg = load('geer.settings', DEFAULTS); const best = load('geer.best', {});

const audio = new TheatreAudio(); audio.volume = cfg.volume;
const stage = new Stage($('#stage'), { reduced: cfg.reduced });
const sense = new Sense(); const voice = new Voice(audio);
const keys = { lips: false, smile: false };
let sim = false;          // understudy mode: keyboard instead of camera
let telemetry = false; let paused = false; let listening = null; let mirrorState = 'off'; let health = null; let lostFor = 0; let playing = false; let run = 0;
let puppetLevel = null;   // set while Barnaby is replaying a take
class Quit extends Error {}

const sig = () => ({ voice: voice.speaking, moving: sim ? keys.lips : sense.moving, tracked: sim || sense.tracked, smiling: sim ? keys.smile : sense.smiling });

// ------------------------------------------------------------- frame + time
const timers = new Set(); const tickers = new Set();
const token = () => run;
/** Pausable wait. Rejects when the player leaves the show. */
const sleep = (ms) => new Promise((res, rej) => timers.add({ left: ms, res, rej, run: token() }));
const each = (fn) => new Promise((res, rej) => tickers.add({ fn, res, rej, run: token() }));
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  for (const set of [timers, tickers]) for (const x of set) if (x.run !== run) { set.delete(x); x.rej(new Quit()); }
  if (!paused) {
    for (const x of timers) { x.left -= dt * 1000; if (x.left <= 0) { timers.delete(x); x.res(); } }
    for (const x of tickers) { let r; try { r = x.fn(dt); } catch (e) { tickers.delete(x); x.rej(e); continue; } if (r !== undefined) { tickers.delete(x); x.res(r); } }
  }
  puppet(); hud(now); stage.update(dt);
}

function puppet() {
  const s = sig(); const t = performance.now() / 1000;
  stage.puppet = sense.live && !sim; stage.eyesShut = stage.puppet && sense.blink; stage.smile = clamp((sim ? 0 : sense.happy) / 80);
  if (stage.puppet && sense.tracked) Object.assign(stage.poseIn, sense.pose); else Object.assign(stage.poseIn, { yaw: 0, pitch: 0, roll: 0 });
  // Barnaby only speaks when you do AND your lips are still.
  if (puppetLevel !== null) stage.mouth = puppetLevel;
  else if (listening === 'bar' && !paused) stage.mouth = s.voice && !(s.moving && s.tracked) ? voice.mouth(t) : 0;
  else stage.mouth = 0;
  if (listening) mirrorState = !s.tracked ? 'lost' : listening === 'you' ? 'own' : s.moving ? (s.voice ? 'moving' : 'own') : 'still';
  stage.drawMirror({ video: sense.stream ? sense.video : null, src: sense.src, points: sense.live && sense.tracked ? sense.points : null, state: mirrorState, showFace: cfg.face, understudy: sim });
}

// --------------------------------------------------------------------- HUD
const bulbs = Array.from({ length: 10 }, () => $('#belief i').appendChild(document.createElement('b')));
let show = null;
function hud(now) {
  const s = sig();
  if (!$('#cue').hidden) {
    $('#gv u').style.transform = `scaleX(${clamp(voice.held ? 0.7 : voice.rms / (voice.threshold * 4))})`;
    $('#gl u').style.transform = `scaleX(${clamp((sim ? (keys.lips ? 1.5 : 0.2) : sense.level) / 1.6)})`;
    $('#gl').classList.toggle('hot', s.moving && listening === 'bar');
  }
  if (show && !$('#hud').hidden) {
    const n = Math.round(show.belief / 10); bulbs.forEach((b, i) => b.classList.toggle('on', i < n)); $('#belief').classList.toggle('low', show.belief < 30); $('#belief').setAttribute('aria-valuenow', Math.round(show.belief));
  }
  if (!$('#tech').hidden && now - (hud.at || 0) > 90) { hud.at = now; tech(s); }
}
function tech(s) {
  const c = $('#tech canvas').getContext('2d'); const H = sense.history; const top = Math.max(0.3, sense.cal.threshold * 3);
  c.clearRect(0, 0, 270, 70); c.strokeStyle = '#ff5c4d'; c.setLineDash([4, 4]); c.beginPath(); const y = 68 - sense.cal.threshold / top * 66; c.moveTo(0, y); c.lineTo(270, y); c.stroke(); c.setLineDash([]);
  c.strokeStyle = '#8dffc4'; c.lineWidth = 1.6; c.beginPath(); H.forEach((v, i) => c.lineTo(i * 1.8, 68 - Math.min(1, v / top) * 66)); c.stroke();
  const rows = sim ? [['Mode', 'Understudy'], ['Source', 'Keyboard, not Presage'], ['Voice (Space)', s.voice ? 'yes' : 'no', s.voice], ['Lips (L)', s.moving ? 'moving' : 'still', s.moving]] : [
    ['SmartSpectra', health?.sdk || ''], ['Camera / landmarks', `${sense.fps ?? 0} fps / ${sense.hz.toFixed(0)} Hz`], ['Camera to signal', `${sense.latency.toFixed(0)} ms`], ['Lip motion / limit', `${sense.motion.toFixed(3)} / ${sense.cal.threshold.toFixed(3)}`, sense.motion > sense.cal.threshold],
    ['TALKING', sense.talkFlag ? 'yes' : 'no', sense.talkFlag], ['BLINKING', sense.blink ? 'yes' : 'no', sense.blink], ['EXPRESSIONS happy', `${sense.happy.toFixed(0)}%`, s.smiling], ['PULSE_RATE', showPulse ? `${Math.round(showPulse)} bpm` : 'between acts'], ['Mic', s.voice ? 'voice' : 'quiet', s.voice]];
  $('#tech dl').innerHTML = rows.map(([k, v, on]) => `<dt>${k}</dt><dd class="${on ? 'on' : ''}">${v}</dd>`).join('');
}
const note = (msg) => { $('#note').hidden = !msg; if (msg && $('#note').textContent !== msg) $('#note').textContent = msg; };
function flash(text, good) { const f = $('#flash'); f.textContent = text; f.className = good ? 'good' : ''; void f.offsetWidth; f.classList.add('go'); }
async function card(small, title, sub, ms = 2100) { const c = $('#card'); $('small', c).textContent = small; $('h2', c).textContent = title; $('p', c).textContent = sub; c.hidden = false; try { await sleep(ms); } finally { c.hidden = true; } }

/** Swap the overlay. Buttons carry data-go names; resolves with the one pressed. */
function screen(node) {
  const el = $('#screen'); el.replaceChildren(...(node ? [node] : [])); if (!node) return new Promise(() => {});
  $('[autofocus]', node)?.focus({ preventScroll: true });
  return new Promise((res) => node.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b && !b.disabled) { audio.click(); res(b.dataset.go); } }));
}

// ------------------------------------------------------------------- title
async function title() {
  run++; playing = false; paused = false; listening = null; show = null; puppetLevel = null; mirrorState = 'off'; note(''); for (const id of ['#hud', '#cue', '#bubble', '#card']) $(id).hidden = true;
  stage.restore(); stage.heatTo = 0; stage.beat = 0; stage.curtain(true, true); stage.lamp = 1; stage.view('title'); stage.setMood('idle'); stage.heckler(null); stage.wakeTo = 1; stage.chase = true;
  if (sense.stream) await sense.stop(); voice.close(); sim = false;
  if (audio.ctx) audio.playBand(true, 0.32);
  const nokey = health && !health.hasKey;
  const go = await screen(h(`<div class="title"><h1>Gottle<br>of Geer</h1>
    <p class="lead">A ventriloquism game for your real face. Speak without moving your lips and Barnaby speaks for you. Move them, and everyone sees.</p>
    <div class="row"><button class="btn" data-go="play" autofocus ${nokey ? 'disabled' : ''}>Step on stage</button><button class="btn alt" data-go="sim">No camera? Understudy</button><button class="btn alt" data-go="settings">Settings</button></div>
    <p class="foot">${nokey ? 'No Presage API key found. Add PRESAGE_API_KEY to .env and restart, or try the understudy.' : 'You need a webcam, a microphone and about four minutes. Headphones help.'}</p></div>`));
  await audio.unlock();
  if (go === 'settings') { await settings(); return title(); }
  if (go === 'sim') { sim = true; voice.threshold = 9; audio.playBand(false); return billing(); }
  return contract();
}

async function contract() {
  audio.playBand(true, 0.2);
  const node = h(`<section class="panel mid contract" aria-labelledby="ch"><h2 id="ch">The performer’s contract</h2>
    <p>This game watches your lips, with your permission. Here is exactly what happens.</p>
    <ul><li><b>Your camera</b> is read live by the Presage SmartSpectra SDK, running on this computer. It finds your lips, blinks, smiles and head movement. No video is saved or uploaded.</li>
    <li><b>Your microphone</b> tells the game when you are speaking. Your Barnaby lines are kept in memory so he can repeat them, then wiped when you leave. They are never uploaded.</li>
    <li><b>Your pulse</b> is optional. We ask separately, between acts.</li>
    <li><b>Presage</b> is contacted to check the API key and usage. It is a game, not a medical check.</li></ul>
    <label><input type="checkbox" id="tel"><span>Also send SDK diagnostics to Presage: device and session details that can be linked to the API key’s account, never video or measurements. Off unless you tick this.</span></label>
    <label><input type="checkbox" id="kv" ${cfg.keepVoice ? 'checked' : ''}><span>Let Barnaby repeat my lines in his own voice.</span></label>
    <div class="row"><button class="btn" data-go="ok" autofocus>I agree, turn on the camera</button><button class="btn alt" data-go="no">Not today</button></div></section>`);
  if (await screen(node) === 'no') return title();
  telemetry = $('#tel', node).checked; cfg.keepVoice = $('#kv', node).checked; save('geer.settings', cfg);
  return mirror();
}

// ------------------------------------------------------- dressing-room mirror
async function mirror() {
  run++; const me = run; audio.playBand(false); stage.curtain(true); stage.view('mirror'); stage.lamp = 1; stage.chase = false; stage.wake = stage.wakeTo = 0; stage.restore(); mirrorState = 'off';
  const node = h(`<section class="panel side"><div class="steps"><i></i><i></i><i></i><i></i></div><h2></h2><div class="body" aria-live="polite"></div><p class="status" role="status"></p>
    <div class="devices"><label>Camera <select id="cam"></select></label><label>Microphone <select id="mic"></select></label><div class="meterline"><i></i></div></div>
    <div class="row" style="margin-top:1em"><button class="btn alt" data-go="back">Back</button></div></section>`);
  screen(node).then(() => { if (run === me) title(); });
  const H = $('h2', node); const body = $('.body', node); const st = $('.status', node); const step = (i, p) => $$steps[i].style.setProperty('--p', p); const $$steps = node.querySelectorAll('.steps i');
  const say = (msg, bad) => { if (st.textContent !== msg) st.textContent = msg; st.classList.toggle('bad', !!bad); };
  const meter = each(() => { $('.meterline i', node).style.width = `${clamp(voice.rms / Math.max(0.03, voice.threshold * 4)) * 100}%`; if (!node.isConnected) return true; }); meter.catch(() => {});
  try {
    H.textContent = 'Find your light'; body.textContent = 'Sit facing the mirror, with a lamp or window in front of you.'; say('Opening the camera…');
    try { await sense.openCamera(store.cam); } catch (e) { throw new Error(mediaError(e, 'camera')); }
    try { await voice.open(store.mic); } catch (e) { say(mediaError(e, 'microphone'), true); }
    await devices(node); say('Waking the SmartSpectra SDK…');
    sense.zoom = 1; sense.zx = sense.zy = 0.5; sense.crop(); await sense.start({ telemetry }); if (run !== me) return;
    // 1. Framing: a full second of clean tracking.
    let good = 0; await each((dt) => { const ok = sense.tracked && (!sense.hint || SOFT.has(sense.hint)); good = ok ? good + dt : Math.max(0, good - dt * 2); step(0, clamp(good / 1.2)); mirrorState = ok ? 'still' : 'lost'; say(ok ? 'There you are. Lovely.' : sense.sparse ? SLOW : HINTS[sense.hint] || 'Looking for your face…', !ok && !!HINTS[sense.hint]); return good >= 1.2 ? true : undefined; });
    sense.frameFace(); await sleep(500);
    // 2. Still.
    H.textContent = 'The frozen smile'; body.innerHTML = '<p>Rest your teeth together, lips just apart. <b>Don’t speak.</b> Hold it.</p>'; say('Hold…'); mirrorState = 'still';
    let still; let noise;
    for (let go = 0; go < 4; go++) {
      voice.sample(); still = await sense.collect(2200, { onProgress: (p) => step(1, p) }); noise = voice.endSample(); if (run !== me) return;
      if (!still.ok) throw new Error('I kept losing your face. Try more light in front of you.');
      if (wasStill(still.motion)) break;
      if (go === 3) throw new Error('Your lips never quite settled. Take a breath and try again.');
      say('Something twitched. Lips at rest, and hold…', true); await sleep(1100);
    }
    voice.calibrate(noise, noise); audio.tick(true, true);
    // 3. Talk normally.
    H.textContent = 'Now say it badly'; body.innerHTML = '<p>Out loud, lips flapping, like a normal person:</p><p class="say">“A bottle of beer.<br>A big bottle of beer!”</p>'; mirrorState = 'own';
    let talk; let speech;
    for (let go = 0; go < 3; go++) {
      say('Go on, nice and loud.'); const since = performance.now(); voice.sample();
      talk = await sense.collect(1900, { gate: () => voice.speaking || (!voice.available && sense.talkFlag), timeout: 45000, onProgress: (p) => { step(2, p); if (p === 0 && performance.now() - since > 7000) say(voice.available ? 'I can’t hear you. Check the microphone below, or hold Space while you speak.' : 'No microphone, so hold Space while you speak.', true); } });
      speech = voice.endSample(); if (run !== me) return; if (!talk.ok) throw new Error('I couldn’t hear a full sentence. Check the microphone and try again.');
      if (sense.setCalibration(still, talk, cfg.strict).clear) break; say('Your lips barely moved. Exaggerate!', true); await sleep(1300);
    }
    if (voice.available) voice.calibrate(noise, speech.filter((x) => x > voice.threshold * 0.6)); audio.tick(true, true);
    // 4. The trick, and the moment he wakes up.
    H.textContent = 'Now the trick'; body.innerHTML = '<p>Same words, <b>lips frozen</b>. Swap every B for a G made with your tongue:</p><p class="say">“A <em>g</em>ottle of <em>g</em>eer.”</p>'; say('Watch Barnaby.'); node.classList.add('compact'); stage.view('show'); await sleep(900);
    listening = 'bar'; let ok = false;
    for (let go = 0; go < 4 && !ok; go++) {
      const L = new LineRun({ who: 'bar', text: 'A [bottle|gottle] of [beer|geer].' }); voice.beginTake(); let slips = 0;
      await each((dt) => { const s = sig(); if (s.voice && !s.moving) stage.wakeTo = 1; for (const e of L.feed(dt, s)) if (e.type === 'slip') { slips++; audio.slip(); flash('LIPS!'); } step(3, L.progress); return L.done ? true : undefined; });
      const take = voice.endTake('A bottle of beer.', cfg.keepVoice); stage.wakeTo = 1; ok = slips === 0;
      if (ok) { stage.setMood('proud'); say('He’s alive! Listen.'); listening = null; await barnabySays(take, 'A bottle of beer.'); audio.rimshot(); await sleep(900); }
      else { stage.setMood('glare'); say(go < 3 ? 'I saw your lips. Smaller. Let the tongue do it. Again!' : 'We’ll fix it on the night.', true); await sleep(1300); stage.setMood('idle'); }
    }
    listening = null; voice.takes.length = 0; return billing();
  } catch (e) {
    listening = null; if (e instanceof Quit || run !== me) return; console.warn(e);
    node.classList.remove('compact'); H.textContent = 'A small hitch'; body.textContent = ''; say(e.message, true); const row = $('.row', node); const again = h('<button class="btn" type="button">Try again</button>'); again.onclick = () => mirror(); const un = h('<button class="btn alt" type="button">Understudy</button>'); un.onclick = async () => { run++; await sense.stop(); voice.close(); sim = true; voice.threshold = 9; billing(); }; row.prepend(again, un); again.focus();
  }
}
const store = load('geer.devices', {});
const SOFT = new Set(['kOk', 'kFrameRateTooLow', 'kCameraTuning', 'kChestNotVisible']); // fine for reading lips
async function devices(node) {
  const all = await navigator.mediaDevices.enumerateDevices();
  for (const [id, kind, cur] of [['cam', 'videoinput', sense.stream], ['mic', 'audioinput', voice.stream]]) {
    const sel = $(`#${id}`, node); const now = cur?.getTracks()[0]?.getSettings().deviceId;
    sel.replaceChildren(...all.filter((d) => d.kind === kind).map((d, i) => new Option(d.label || `${kind} ${i + 1}`, d.deviceId, false, d.deviceId === now)));
    sel.onchange = async () => { store[id] = sel.value; save('geer.devices', store); if (id === 'cam') return mirror(); try { await voice.open(sel.value); } catch (e) { note(mediaError(e, 'microphone')); setTimeout(() => note(''), 4000); } };
  }
}
const mediaError = (e, what) => ({ NotAllowedError: `The browser blocked the ${what}. Allow it from the icon in the address bar, then try again.`, NotFoundError: `No ${what} found. Is it plugged in and switched on?`, NotReadableError: `The ${what} is busy. Close other apps that use it.`, OverconstrainedError: `That ${what} has gone. Pick another.` }[e.name] || `Couldn’t open the ${what}: ${e.message}`);

// ----------------------------------------------------------------- billing
async function billing() {
  run++; stage.view('show'); stage.setMood('idle'); stage.wakeTo = 1; stage.chase = true; stage.curtain(true);
  const node = h(`<section class="panel mid"><h2>Tonight’s bill</h2><p>${sim ? '<b>Understudy rules:</b> hold <kbd>Space</kbd> to speak, <kbd>L</kbd> to move your lips, <kbd>K</kbd> to smile. These are keyboard stand-ins, not Presage signals.' : '<b>Green card:</b> your line, so move your lips. <b>Red card:</b> Barnaby’s line, so freeze them.'}</p>
    <div class="bill">${ROUTINES.map((r, i) => `<button data-go="${i}" ${i ? '' : 'autofocus'}><span><b>${r.name}</b>${r.blurb}</span><span aria-label="best ${best[r.id] || 0} stars">${best[r.id] ? '★'.repeat(best[r.id]) : 'New'}</span></button>`).join('')}</div>
    <div class="row"><button class="btn alt" data-go="out">Leave the theatre</button></div></section>`);
  const go = await screen(node); if (go === 'out') return title();
  return perform(ROUTINES[+go]);
}

// -------------------------------------------------------------------- show
let showPulse = null;
async function perform(routine) {
  const me = ++run; playing = true; show = new Show(cfg.strict); showPulse = null; voice.takes.length = 0; const log = [];
  screen(null); document.activeElement?.blur(); $('#hud').hidden = false; $('#act').textContent = ''; stage.restore(); stage.chase = false; stage.lamp = 0; stage.curtain(false); stage.heatTo = 0.12; stage.setMood('idle'); audio.playBand(false); audio.murmur(true);
  try {
    await sleep(900); audio.roll(1.5); await card('Tonight, for one night only', routine.name, sim ? 'with an understudy at the keyboard' : 'starring you, and somebody wooden', 1700);
    stage.lamp = 1; stage.curtain(true); audio.whoosh(); audio.applause(0.6, 2.4); stage.crowd(0.9); await sleep(1700);
    for (let a = 0; a < routine.acts.length; a++) {
      const act = routine.acts[a]; if (a === 2 && !sim) await stageFright();
      const snap = JSON.stringify(show); const logAt = log.length; const takeAt = voice.takes.length;
      $('#act').textContent = act.title; audio.fanfare(); await card(`Act ${['One', 'Two', 'Three'][a]}`, act.title, act.note); stage.heatTo = Math.max(stage.heatTo, [0.12, 0.35, 0.6][a]);
      let hooked = false;
      for (const line of act.lines) { if (line.who === 'heckle') await heckle(line); else await speak(line, log); if (show.belief <= 0) { hooked = true; break; } }
      if (hooked) {
        const again = await theHook(); const n = show.hooked + 1;
        if (again) { show = Object.assign(new Show(), JSON.parse(snap)); show.belief = Math.max(55, show.belief); show.hooked = n; log.length = logAt; voice.takes.length = takeAt; a--; continue; }
        show.hooked = n; break;
      }
    }
    await curtainCall(routine, log);
  } catch (e) { if (!(e instanceof Quit)) { console.error(e); note('Something fell over backstage.'); if (run === me) title(); } }
}

function nudge(msg) { if ($('#rule').textContent !== msg) $('#rule').textContent = msg; $('#cue').classList.add('nudge'); }
function drawLine(line, L) {
  const cue = $('#cue'); cue.hidden = false; cue.classList.toggle('bar', line.who === 'bar');
  $('#who').textContent = line.who === 'bar' ? 'Barnaby speaks' : 'You speak'; $('#rule').textContent = line.who === 'bar' ? 'Your voice, lips frozen' : 'Move your lips'; cue.classList.remove('nudge');
  $('#words').replaceChildren(...L.words.map((w) => { const el = h('<span class="w"><span></span></span>'); el.firstChild.textContent = w.text; if (w.say) { const s = document.createElement('small'); s.textContent = w.say; el.append(s); } return el; }));
}
async function speak(line, log) {
  const L = new LineRun(line); drawLine(line, L); const els = [...$('#words').children]; stage.view('show'); stage.setMood(line.who === 'bar' ? 'idle' : 'listen'); audio.murmur(false);
  voice.muted = true; await sleep(260); voice.muted = false; voice.lastLoud = -1e9; listening = line.who; if (line.who === 'bar') voice.beginTake();
  let quiet = 0; let glare = 0;
  await each((dt) => {
    const s = sig();
    // Camera lost sight of you: stop the clock, say why, never punish.
    if (!s.tracked) { lostFor += dt; if (lostFor > 0.8) { note(sense.sparse ? SLOW : HINTS[sense.hint] || 'I’ve lost your face. Look into the mirror.'); return; } } else if (lostFor) { lostFor = 0; note(''); }
    const ev = L.feed(dt, s); quiet = s.voice ? 0 : quiet + dt; glare -= dt;
    els.forEach((el, i) => el.classList.toggle('now', i === L.idx));
    for (const e of ev) {
      show.apply(line.who, e);
      if (e.type === 'slip') { els[e.i].classList.add('slip'); audio.slip(); audio.gasp(); stage.setMood('glare'); glare = 0.9; stage.shake = 0.6; stage.tomato(); stage.crowd(0.5); flash(e.word.letters.length ? `${e.word.letters[0]}!` : 'Lips!'); $('#cue').classList.remove('oops'); void $('#cue').offsetWidth; $('#cue').classList.add('oops'); }
      if (e.type === 'mumble') { audio.what(); nudge('That’s your line! Move your lips.'); }
      if (e.type === 'word') { els[e.i].classList.add(e.clean ? 'clean' : 'slip'); if (line.who === 'bar') audio.tick(e.clean, e.word.hard); }
    }
    if (glare <= 0 && stage.mood === 'glare') stage.setMood('idle');
    if (quiet > 4.5 && !L.voicedAt) nudge(sim ? 'Hold Space to speak.' : voice.available ? 'Your cue. Say it out loud.' : 'Hold Space while you say it.');
    return L.done || show.belief <= 0 ? true : undefined;
  });
  listening = null; mirrorState = 'off'; voice.muted = true;
  if (line.who === 'you') { await sleep(220); return; }
  const text = plain(line.text); const take = voice.endTake(text, cfg.keepVoice && !sim); log.push({ text, words: L.words.map((w) => ({ text: w.text, slipped: w.slipped })) }); if (show.belief <= 0) return;
  const clean = L.words.every((w) => !w.slipped); const frac = L.words.filter((w) => !w.slipped).length / L.words.length;
  stage.setMood(clean ? 'proud' : 'idle'); await barnabySays(take, text); if (clean) flash('Flawless', true);
  if (line.tag === 'rimshot' || line.tag === 'finale') { audio.rimshot(); await sleep(420); }
  if (frac > 0.45) { audio.laugh(0.25 + frac * 0.65); if (clean) audio.applause(0.45, 1.5); stage.crowd(frac); if (line.tag === 'finale' && clean) { stage.confetti(); } } else { audio.boo(); stage.setMood('glare'); }
  await sleep(1250); stage.setMood('idle');
}
async function barnabySays(take, text) {
  puppetLevel = 0;
  try {
    if (take) await audio.asBarnaby(take, (v) => { puppetLevel = v; });
    else await audio.babble(parseLine(text).reduce((n, w) => n + w.syl, 0), { pitch: 330, g: 0.4, onSyl: () => { puppetLevel = 1; setTimeout(() => { if (puppetLevel !== null) puppetLevel = 0; }, 80); } });
  } finally { puppetLevel = null; }
  await sleep(0);
}

async function heckle(line) {
  const who = HECKLERS[line.from]; $('#cue').hidden = true; stage.view('box'); stage.heckler(line.from); stage.setMood('heckled'); audio.murmur(false); const b = $('#bubble'); $('b', b).textContent = who.name; $('p', b).textContent = line.text; b.hidden = false;
  try {
    await audio.babble(plain(line.text).split(' ').length * 1.4 | 0, { pitch: who.pitch, g: 0.42, onSyl: () => stage.heckleMouth(line.from) });
    const cue = $('#cue'); cue.hidden = false; cue.classList.add('bar'); $('#who').textContent = 'Straight face'; $('#rule').textContent = 'Don’t you dare smile'; $('#words').innerHTML = '<span class="w now"><span>Hold it…</span></span>'; cue.classList.remove('nudge');
    audio.gag(line.gag); audio.laugh(0.5); stage.crowd(0.6); let t = 0; let grin = 0; mirrorState = 'still';
    const cracked = await each((dt) => { t += dt; const s = sig(); mirrorState = s.smiling ? 'moving' : 'still'; grin = t > 0.35 && s.smiling && s.tracked ? grin + dt : 0; if (grin > 0.25) return true; if (t > 3) return false; });
    show.heckle(cracked); mirrorState = 'off';
    if (cracked) { flash('You smiled!'); audio.laugh(1); stage.setMood('glare'); $('#words').firstChild.firstChild.textContent = 'You cracked.'; } else { flash('Stone cold', true); audio.applause(0.35, 1.2); $('#words').firstChild.firstChild.textContent = 'Not a flicker.'; }
    await sleep(1250);
  } finally { b.hidden = true; $('#cue').hidden = true; stage.heckler(null); }
  stage.view('show'); stage.setMood('idle'); await sleep(350);
}

/** Optional pulse check in the wings. Sets how hot the lights get. */
async function stageFright() {
  $('#cue').hidden = true; stage.curtain(false); stage.view('result'); const node = h(`<section class="panel review"><h2>In the wings</h2><div class="body"><p>One act left, and it’s the hard one. Stage fright? The camera can read your pulse from tiny colour changes in your skin.</p><p>Sit quietly for up to 30 seconds with your <b>head and chest in view</b>. Your heartbeat will run the spotlight. It’s for show only: it never changes your score, and it isn’t a medical reading.</p></div><p class="status" role="status"></p><div class="meterline" hidden><i></i></div><div class="row" style="margin-top:1em"><button class="btn" data-go="yes" autofocus>Read my pulse</button><button class="btn alt" data-go="no">Skip, I’m made of wood</button></div></section>`);
  const wait = screen(node); const me = run; const go = await wait; if (run !== me) throw new Quit();
  if (go === 'yes') {
    const zoom = sense.zoom; const st = $('.status', node); $('.row', node).replaceChildren(h('<button class="btn alt" data-go="stop">Skip</button>')); $('.meterline', node).hidden = false; let skip = false; $('.row', node).onclick = () => { skip = true; };
    try {
      st.textContent = 'Finding your pulse…'; await sense.stop({ closeCamera: false }); sense.zoom = 1; sense.zx = sense.zy = 0.5; await sense.start({ mode: 'pulse', telemetry }); let t = 0; let good = 0;
      // Gives up early if there is no usable view, rather than making them wait.
      const got = await each((dt) => { t += dt; const ok = !sense.hint || sense.hint === 'kOk'; st.textContent = ok ? 'Quiet now. Breathe. Listening for your heart…' : HINTS[sense.hint] || 'Hold still…'; if (ok && sense.hint) good += dt; st.classList.toggle('bad', !ok); $('.meterline i', node).style.width = `${clamp(t / 30) * 100}%`; if (sense.pulse && (sense.pulse.stable || sense.pulse.c >= 40)) return sense.pulse.v; return skip || t > 30 || (t > 14 && good < 2) ? 0 : undefined; });
      if (got) { showPulse = got; stage.beat = got; stage.heatTo = clamp((got - 55) / 55, 0.35, 1); st.classList.remove('bad'); st.textContent = `${Math.round(got)} beats a minute. ${got > 95 ? 'The spotlight can feel that.' : got > 75 ? 'Pleasantly terrified.' : 'Are YOU the dummy?'}`; await sleep(2300); } else if (!skip) { st.textContent = 'Couldn’t get a clear reading. No matter, on with the show.'; await sleep(1700); }
    } catch (e) { if (e instanceof Quit) throw e; st.textContent = 'The pulse check isn’t available. On with the show.'; await sleep(1500); }
    st.textContent = 'Back to your lips…'; await sense.stop({ closeCamera: false }); sense.zoom = 1; await sense.start({ telemetry }); sense.zoom = 1; if (run !== me) throw new Quit(); await sleep(400); if (zoom > 1) sense.frameFace();
  }
  screen(null); document.activeElement?.blur(); stage.view('show'); stage.curtain(true); audio.whoosh(); audio.murmur(true); await sleep(1100);
}

async function theHook() {
  $('#cue').hidden = true; note(''); audio.boo(); audio.sad(); stage.setMood('glare'); stage.yank(); await sleep(2300);
  const me = run; const go = await screen(h('<section class="panel mid"><h2>The hook!</h2><p>They saw your lips and pulled him off. It happened to all the greats, usually in Doncaster.</p><p><b>Try this:</b> teeth together, breathe out slowly, and say the red spelling under each word.</p><div class="row" style="margin-top:1.2em"><button class="btn" data-go="again" autofocus>Take the act again</button><button class="btn alt" data-go="end">Read the reviews</button></div></section>'));
  if (run !== me) throw new Quit(); screen(null); document.activeElement?.blur(); stage.restore(); return go === 'again';
}

async function curtainCall(routine, log) {
  $('#cue').hidden = true; $('#hud').hidden = true; const r = review(show); const stars = show.stars; playing = false; stage.heatTo = 0.1; stage.beat = 0; stage.view('result'); stage.setMood(stars >= 3 ? 'proud' : 'idle');
  audio.fanfare(); audio.applause(stars / 5, 4); stage.crowd(stars / 5); if (stars >= 4) stage.confetti();
  if (!sim) { await sense.stop(); voice.close(); } // Camera light off the moment the show ends.
  if (!sim && stars > (best[routine.id] || 0)) { best[routine.id] = stars; save('geer.best', best); }
  const s = show; const pct = Math.round(s.stillness * 100); const esc = (x) => x.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const node = h(`<section class="panel review"><div class="stars" aria-label="${stars} out of 5 stars">${'★'.repeat(stars)}<span>${'★'.repeat(5 - stars)}</span></div><blockquote>${r.quote}</blockquote>
    <div class="stats"><div><b>${pct}%</b><span>lips frozen</span></div><div><b>${s.slips.length}</b><span>${s.slips.length === 1 ? 'slip' : 'slips'}</span></div><div><b>${s.best}</b><span>words in a row</span></div><div><b>${showPulse ? Math.round(showPulse) : s.cracks}</b><span>${showPulse ? 'bpm backstage' : s.cracks === 1 ? 'smile cracked' : 'smiles cracked'}</span></div></div>
    <p class="script">${log.map((l) => l.words.map((w) => `<span class="${w.slipped ? 'slip' : ''}">${esc(w.text)}</span>`).join(' ')).join(' ')}</p><p class="tip">${r.tip}</p>
    <div class="row"><button class="btn" data-go="again" autofocus>Another show</button>${voice.takes.length ? '<button class="btn alt" type="button" id="enc">Play the encore</button>' : ''}<button class="btn alt" type="button" id="post">Save poster</button><button class="btn alt" data-go="out">Leave</button></div>
    <p style="margin-top:.9em;font-size:.92em">${sim ? 'Understudy show: keyboard, no camera.' : 'The camera is off. Leaving wipes your voice clips.'}</p></section>`);
  const done = screen(node);
  $('#post', node).onclick = () => savePoster(stage, { routine: routine.name, stars, quote: r.quote, rank: r.rank, pct, sim });
  const enc = $('#enc', node); if (enc) enc.onclick = async () => { enc.disabled = true; audio.murmur(false); for (const t of voice.takes) { if (!node.isConnected) break; stage.setMood('idle'); puppetLevel = 0; await audio.asBarnaby(t, (v) => { puppetLevel = v; }); puppetLevel = null; await new Promise((x) => setTimeout(x, 260)); } if (node.isConnected) { audio.rimshot(); audio.laugh(0.8); stage.setMood('proud'); } enc.disabled = false; };
  const go = await done; puppetLevel = null; voice.forget(); audio.murmur(false);
  if (go === 'out') return title(); if (sim) return billing(); return mirror();
}

// ---------------------------------------------------------- settings, pause
async function settings(inShow = false) {
  const prev = $('#screen').firstElementChild; const node = h(`<section class="panel mid opts"><h2>${inShow ? 'Interval' : 'Settings'}</h2><fieldset><legend>Tonight’s crowd</legend>${[[0, 'Kind', 'Small lip movements are forgiven'], [0.5, 'Fair', 'The proper test'], [1, 'Tough', 'They have opera glasses']].map(([v, n, d]) => `<label><input type="radio" name="st" value="${v}" ${cfg.strict === v ? 'checked' : ''}><span><b>${n}.</b> ${d}</span></label>`).join('')}</fieldset>
    <fieldset><legend><label for="vol" style="display:inline">Volume</label></legend><input id="vol" type="range" min="0" max="1" step="0.05" value="${cfg.volume}"></fieldset>
    <label><input type="checkbox" id="fc" ${cfg.face ? 'checked' : ''}><span>Show my face in the mirror (off shows only the lip outline)</span></label><label><input type="checkbox" id="rm" ${cfg.reduced ? 'checked' : ''}><span>Reduce motion</span></label>
    <div class="row" style="margin-top:1.2em"><button class="btn" data-go="ok" autofocus>${inShow ? 'Back to the show' : 'Done'}</button>${inShow ? '<button class="btn alt" data-go="quit">Leave the show</button>' : ''}</div></section>`);
  node.addEventListener('input', () => { cfg.strict = +$('[name=st]:checked', node).value; cfg.volume = +$('#vol', node).value; cfg.face = $('#fc', node).checked; cfg.reduced = stage.reduced = $('#rm', node).checked; audio.setVolume(cfg.volume); sense.setStrictness(cfg.strict); if (show) show.strictness = cfg.strict; save('geer.settings', cfg); });
  const go = await screen(node); if (inShow) { screen(null); if (prev) $('#screen').replaceChildren(prev); } return go;
}
async function pause() {
  if (paused || !playing || $('#screen').firstElementChild) return; paused = true; audio.ctx?.suspend(); document.activeElement?.blur();
  const go = await settings(true); await audio.ctx?.resume(); voice.lastLoud = -1e9; paused = false; if (go === 'quit') title();
}
$('#pause').onclick = pause;

addEventListener('keydown', (e) => {
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.code !== 'Escape') return;
  if (e.code === 'Space' && !e.target.closest?.('button')) { e.preventDefault(); voice.held = true; }
  if (e.repeat) return;
  if (e.code === 'KeyL') keys.lips = true; if (e.code === 'KeyK') keys.smile = true; if (e.code === 'KeyB') $('#tech').hidden = !$('#tech').hidden;
  if (e.code === 'Escape') { if (paused) $('#screen [data-go=ok]')?.click(); else pause(); }
});
addEventListener('keyup', (e) => { if (e.code === 'Space') voice.held = false; if (e.code === 'KeyL') keys.lips = false; if (e.code === 'KeyK') keys.smile = false; });
addEventListener('blur', () => { voice.held = keys.lips = keys.smile = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('pagehide', () => { sense.stop(); voice.close(); });

sense.on.stall = (busy) => note(busy ? 'The camera slowed down. One moment…' : '');
sense.on.error = (msg) => { if (!playing) { note(msg); setTimeout(() => note(''), 6000); return; } run++; playing = false; listening = null; $('#cue').hidden = $('#hud').hidden = $('#bubble').hidden = true; note(''); screen(h(`<section class="panel mid"><h2>A small hitch</h2><p>${msg}</p><div class="row" style="margin-top:1.2em"><button class="btn" data-go="again" autofocus>Back to the mirror</button><button class="btn alt" data-go="out">Leave</button></div></section>`)).then((g) => (g === 'again' ? mirror() : title())); };

try { health = await (await fetch('/api/health')).json(); } catch { health = { hasKey: false }; }
if (params.has('test')) window.geer = { stage, sense, voice, audio, sig, cfg, get show() { return show; }, get listening() { return listening; }, get paused() { return paused; } };
if (params.has('backstage')) $('#tech').hidden = false;
requestAnimationFrame(frame); title();
