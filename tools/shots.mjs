// Dev: walk the understudy route in real Chrome and save screenshots.
import { chromium } from 'playwright-core';
const [W, H] = (process.argv[2] || '1280x720').split('x').map(Number); const tag = process.argv[3] || 's';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: W, height: H } }); const errs = [];
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text().slice(0, 300)); }); p.on('pageerror', (e) => errs.push('PAGE ' + e.stack.slice(0, 400)));
let n = 0; const shot = async (name) => p.screenshot({ path: `captures/${tag}${++n}-${name}.png` });
await p.goto(`http://localhost:${process.env.PORT || 4747}/?test`); await p.waitForTimeout(3500); await shot('title');
console.log('gpu', await p.evaluate(() => { const g = geer.stage.r.getContext(); const e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); }), 'frame ms', await p.evaluate(() => (geer.stage.slow * 1000).toFixed(1)), 'calls', await p.evaluate(() => geer.stage.r.info.render.calls));
await p.click('[data-go=play]').catch(() => {}); await p.waitForTimeout(700); await shot('contract'); await p.click('[data-go=no]').catch(() => {}); await p.waitForTimeout(300);
await p.click('[data-go=sim]'); await p.waitForTimeout(900); await shot('bill'); await p.click('[data-go="0"]'); await p.waitForTimeout(1800); await shot('opening');
const until = async (fn, ms = 40000) => p.waitForFunction(fn, null, { timeout: ms, polling: 30 });
let lines = 0; let sloppy = false; const seen = new Set(); const t0 = Date.now();
while (Date.now() - t0 < 240000) {
  if (await p.$('.review blockquote')) break;
  const st = await p.evaluate(() => ({ l: geer.listening, bub: !document.querySelector('#bubble').hidden, cue: document.querySelector('#cue').hidden ? '' : document.querySelector('#who').textContent, hook: !!document.querySelector('[data-go=end]') }));
  if (st.hook) { await shot('hook'); await p.click('[data-go=end]'); continue; }
  if (st.bub && !seen.has('bub' + lines)) { seen.add('bub' + lines); await p.waitForTimeout(1700); await shot('heckle'); }
  if (st.l === 'you') { await p.keyboard.down('KeyL'); await p.keyboard.down('Space'); await until(() => geer.listening !== 'you'); await p.keyboard.up('Space'); await p.keyboard.up('KeyL'); }
  if (st.l === 'bar') {
    lines++; sloppy = lines === 5 || lines === 7; await p.keyboard.down('Space'); await p.waitForTimeout(700); if (sloppy) { await p.keyboard.down('KeyL'); await p.waitForTimeout(330); await shot('slip'); await p.keyboard.up('KeyL'); } else if (lines === 1 || lines === 6) await shot('speak');
    await p.waitForTimeout(150); await p.evaluate(() => 0); await until(() => { const w = [...document.querySelectorAll('#words .w')]; return geer.listening !== 'bar' || w.every((x) => /clean|slip/.test(x.className)); }); await p.keyboard.up('Space'); await until(() => geer.listening !== 'bar'); if (lines === 1) { await p.waitForTimeout(900); await shot('reply'); }
  }
  await p.waitForTimeout(60);
}
await p.waitForTimeout(2500); await shot('review'); console.log('lines', lines, JSON.stringify(await p.evaluate(() => ({ stars: geer.show.stars, still: geer.show.stillness, slips: geer.show.slips, belief: geer.show.belief, cracks: geer.show.cracks, stony: geer.show.stony, mumbles: geer.show.mumbles }))), 'secs', (Date.now() - t0) / 1000);
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#post')]); await dl.saveAs(`captures/${tag}-poster.png`);
console.log('errors', errs.length ? errs.slice(0, 8) : 'none'); await b.close();
