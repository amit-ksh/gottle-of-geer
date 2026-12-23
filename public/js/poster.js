// A playbill you can keep. Barnaby only: your face is never drawn on it.
export async function savePoster(stage, { routine, stars, quote, rank, pct, sim }) {
  await document.fonts.load('80px Limelight'); const W = 1080; const H = 1350; const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#8e1220'; x.fillRect(0, 0, W, H); x.fillStyle = '#f8e9c8'; x.fillRect(34, 34, W - 68, H - 68); x.strokeStyle = '#8e1220'; x.lineWidth = 5; x.strokeRect(52, 52, W - 104, H - 104); x.textAlign = 'center'; x.fillStyle = '#b3202b';
  x.font = '132px Limelight'; x.fillText('Gottle of Geer', W / 2, 200, W - 150); x.fillStyle = '#2a1013'; x.font = '700 34px Zilla'; x.fillText(`${routine}, starring Barnaby Plum`, W / 2, 256);
  x.save(); x.beginPath(); x.roundRect(90, 292, 900, 620, 18); x.clip(); const p = stage.portrait(900, 760); x.drawImage(p, 90, 240); x.restore();
  x.fillStyle = '#b3202b'; x.font = '76px Zilla'; x.fillText('★'.repeat(stars) + '☆'.repeat(5 - stars), W / 2, 1000); x.fillStyle = '#2a1013'; x.font = '42px Limelight';
  const words = quote.split(' '); const lines = ['']; for (const w of words) { if (x.measureText(`${lines.at(-1)} ${w}`).width > 860) lines.push(''); lines[lines.length - 1] += (lines.at(-1) ? ' ' : '') + w; } lines.forEach((l, i) => x.fillText(l, W / 2, 1068 + i * 50));
  x.fillStyle = '#11646a'; x.font = '700 40px Zilla'; x.fillText(`${rank}: ${pct}% lips frozen${sim ? ' (understudy)' : ''}`, W / 2, 1092 + lines.length * 50); x.fillStyle = '#2a1013'; x.font = '500 26px Zilla'; x.fillText(sim ? 'Performed on a keyboard. No lips were judged.' : 'Lips judged live by the Presage SmartSpectra SDK', W / 2, H - 84);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'gottle-of-geer.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
