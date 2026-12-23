// The theatre. Everything is modelled and painted in code: no downloads.
import * as THREE from '/vendor/three/three.module.js';

const TAU = Math.PI * 2;
const rnd = (() => { let s = 7; return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (s / 2147483647) * (b - a); }; })();
const ease = (a, b, dt, k) => a + (b - a) * (1 - Math.exp(-k * dt));
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

const LIP_OUT = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const LIP_IN = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

export class Stage {
  constructor(el, { reduced = false } = {}) {
    this.reduced = reduced; this.t = 0; this.quality = 1;
    const r = this.r = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x0b0406); this.scene.fog = new THREE.Fog(0x12060a, 11, 21);
    this.cam = new THREE.PerspectiveCamera(33, 1, 0.1, 60); this.shot = { p: new THREE.Vector3(0, 2.2, 9), l: new THREE.Vector3(0, 1.7, 0) }; this.look = this.shot.l.clone(); this.cam.position.copy(this.shot.p);
    this.environment(); this.set(); this.curtains(); this.house(); this.trunk(); this.barnaby(); this.mirror(); this.box(); this.lights(); this.particles();
    this.mouth = 0; this.blinkT = 0; this.pose = { yaw: 0, pitch: 0, roll: 0 }; this.poseIn = { yaw: 0, pitch: 0, roll: 0 }; this.mood = 'idle'; this.moodT = 0; this.open = 0; this.openTo = 0; this.heat = 0; this.heatTo = 0; this.hook = null; this.wake = 1; this.wakeTo = 1; this.crowdE = 0; this.shake = 0; this.nextBlink = 2;
    this.resize(); addEventListener('resize', () => this.resize());
  }

  // ---------------------------------------------------------------- materials
  environment() {
    // A few soft boxes give the varnish something to reflect.
    const s = new THREE.Scene(); s.background = new THREE.Color(0x1a0d0c);
    const panel = (x, y, z, w, h, c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    panel(-4, 5, 4, 3, 2, 0xffe2b0, 9); panel(5, 2, 3, 1.4, 4, 0xff9c5a, 4); panel(-5, 0, -3, 2, 5, 0x3e78a8, 3); panel(0, -4, 4, 7, 1, 0xffb45e, 3);
    const p = new THREE.PMREMGenerator(this.r); this.scene.environment = p.fromScene(s, 0.04).texture; this.scene.environmentIntensity = 0.42; p.dispose();
  }
  std(color, o = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o }); }
  gloss(color, o = {}) { return new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.85, clearcoatRoughness: 0.18, ...o }); }
  /** Repeated props in one draw call. at: [x, y, z, rotX] */
  many(g, m, at, parent) { const o = new THREE.InstancedMesh(g, m, at.length); const d = new THREE.Object3D(); at.forEach(([x, y, z, rx = 0], i) => { d.position.set(x, y, z); d.rotation.x = rx; d.updateMatrix(); o.setMatrixAt(i, d.matrix); }); o.computeBoundingSphere(); parent.add(o); return o; }
  mesh(g, m, x = 0, y = 0, z = 0, parent = this.scene, cast = true) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o; }

  // ---------------------------------------------------------------- the stage
  set() {
    const wood = canvas(1024, 512, (c, w, h) => {
      for (let i = 0; i < 16; i++) {
        const x = i * w / 16; const l = rnd(24, 33); c.fillStyle = `hsl(${rnd(20, 27)} 48% ${l}%)`; c.fillRect(x, 0, w / 16, h);
        c.globalAlpha = 0.16; for (let k = 0; k < 14; k++) { c.strokeStyle = k % 3 ? '#1b0b05' : '#c88a55'; c.beginPath(); const gx = x + rnd(3, w / 16 - 3); c.moveTo(gx, 0); c.bezierCurveTo(gx + rnd(-7, 7), h * 0.3, gx + rnd(-7, 7), h * 0.7, gx, h); c.stroke(); } c.globalAlpha = 1;
        c.fillStyle = '#0e0503'; c.fillRect(x, 0, 2.5, h); const j = rnd(60, h - 60); c.fillRect(x, j, w / 16, 2); c.fillStyle = '#3a2a1c'; for (const s of [9, w / 16 - 9]) for (const o of [-9, 9]) { c.beginPath(); c.arc(x + s, j + o, 1.8, 0, TAU); c.fill(); }
      }
    });
    wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.repeat.set(1.6, 1);
    const floor = this.mesh(new THREE.PlaneGeometry(15, 7.4), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.46, metalness: 0 }), 0, 0, -0.9, this.scene, false); floor.rotation.x = -Math.PI / 2;
    // Painted backdrop: a deco sunburst over a paper city, gone a little shabby.
    const back = canvas(1536, 900, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0e2f3c'); g.addColorStop(0.55, '#1c6670'); g.addColorStop(1, '#e0a05a'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.save(); c.translate(w / 2, h * 0.8); for (let i = 0; i < 26; i++) { c.rotate(TAU / 26); c.fillStyle = i % 2 ? 'rgba(255,214,140,.30)' : 'rgba(255,214,140,.06)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(-110, -1300); c.lineTo(110, -1300); c.fill(); } c.restore();
      const sun = c.createRadialGradient(w / 2, h * 0.8, 30, w / 2, h * 0.8, 260); sun.addColorStop(0, '#fff0c4'); sun.addColorStop(0.75, '#f6c26c'); sun.addColorStop(0.78, '#c96d3b'); sun.addColorStop(1, 'rgba(201,109,59,0)'); c.fillStyle = sun; c.beginPath(); c.arc(w / 2, h * 0.8, 260, 0, TAU); c.fill();
      for (const [col, base, a, b] of [['#2f7078', 0.72, 60, 250], ['#173f4a', 0.82, 40, 200]]) { let x = -20; while (x < w) { const bw = rnd(50, 120); const bh = rnd(a, b); const y = h * base - bh; c.fillStyle = col; c.fillRect(x, y, bw, h); if (rnd() > 0.55) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + bw / 2, y - 45); c.lineTo(x + bw, y); c.fill(); } c.fillStyle = 'rgba(255,219,140,.6)'; for (let yy = y + 16; yy < h * base; yy += 24) for (let xx = x + 11; xx < x + bw - 12; xx += 19) if (rnd() > 0.62) c.fillRect(xx, yy, 7, 11); x += bw + rnd(-8, 8); } }
      c.globalAlpha = 0.07; for (let i = 0; i < 900; i++) { c.fillStyle = rnd() > 0.5 ? '#fff' : '#000'; c.fillRect(rnd(0, w), rnd(0, h), rnd(2, 70), rnd(1, 3)); } c.globalAlpha = 1;
    });
    this.backdrop = this.mesh(new THREE.PlaneGeometry(12.5, 7.3), new THREE.MeshLambertMaterial({ map: back, emissive: 0xffffff, emissiveMap: back, emissiveIntensity: 0.1 }), 0, 3.3, -4.1, this.scene, false);
    // Stage lip with footlights.
    const gold = this.gold = this.std(0xc9973f, { metalness: 0.75, roughness: 0.34 });
    this.mesh(new THREE.BoxGeometry(15, 0.5, 0.24), this.std(0x3a0f12, { roughness: 0.5 }), 0, -0.26, 2.86); this.mesh(new THREE.BoxGeometry(15, 0.07, 0.3), gold, 0, 0.02, 2.88);
    const shell = new THREE.SphereGeometry(0.15, 14, 8, 0, TAU, 0, Math.PI / 2); const bulb = new THREE.SphereGeometry(0.06, 10, 8);
    this.footMat = new THREE.MeshBasicMaterial({ color: 0xffd48a });
    const row = [...Array(13)].map((_, i) => (i - 6) * 0.92); this.many(shell, gold, row.map((x) => [x, 0.05, 2.74, 1.15]), this.scene); this.many(bulb, this.footMat, row.map((x) => [x, 0.1, 2.64]), this.scene);
  }

  curtains() {
    const cloth = new THREE.MeshLambertMaterial({ color: 0xa81626, emissive: 0x2a0206 });
    const drape = (w, h, folds, depth) => { const g = new THREE.PlaneGeometry(w, h, folds * 10, 14); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w; const y = p.getY(i) / h + 0.5; p.setZ(i, Math.sin(x * folds * TAU) * depth * (0.65 + 0.35 * (1 - y)) + Math.sin(x * folds * 3.1 + 2) * depth * 0.35); } g.computeVertexNormals(); return g; };
    const fringe = (parent, w, y, z) => { this.mesh(new THREE.BoxGeometry(w, 0.05, 0.3), this.gold, 0, y, z, parent, false); };
    this.cur = [-1, 1].map((s) => { const g = new THREE.Group(); this.mesh(drape(5.4, 6.6, 13, 0.12), cloth, 0, 3.32, 0, g); fringe(g, 5.4, 0.12, 0.02); g.position.set(s * 2.55, 0, 1.72); g.userData.s = s; this.scene.add(g); return g; });
    // Swagged valance.
    const v = new THREE.PlaneGeometry(13, 1.5, 180, 12); const p = v.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i); const y = p.getY(i) / 1.5 + 0.5; const s = Math.abs(Math.sin((x / 13 + 0.5) * Math.PI * 5)); p.setY(i, p.getY(i) - (1 - y) * s * 0.42); p.setZ(i, 0.16 * Math.sin(x * 7) * (0.4 + (1 - y)) + s * 0.22); } v.computeVertexNormals();
    this.mesh(v, cloth, 0, 4.72, 2.0, this.scene, false);
    const pts = []; for (let i = 0; i <= 200; i++) { const x = i / 200; const s = Math.abs(Math.sin(x * Math.PI * 5)); pts.push(new THREE.Vector3((x - 0.5) * 13, 3.97 - s * 0.42, 2.06 + s * 0.22)); }
    this.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 400, 0.045, 6), this.gold, 0, 0, 0, this.scene, false);
    // Proscenium pillars.
    for (const s of [-1, 1]) { this.mesh(new THREE.BoxGeometry(0.9, 7, 0.5), this.std(0x4a1518, { roughness: 0.55 }), s * 5.5, 3.2, 2.2, this.scene, false); for (const o of [-0.3, 0, 0.3]) this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 7, 8), this.gold, s * 5.5 + o, 3.2, 2.48, this.scene, false); }
  }

  house() {
    // The audience, from behind: silhouettes that react.
    const m = new THREE.MeshBasicMaterial({ color: 0x090305 }); this.people = [];
    const parts = { head: [new THREE.SphereGeometry(0.21, 14, 12), 0.3], body: [new THREE.SphereGeometry(0.42, 14, 10).scale(1, 0.95, 0.7), -0.32], hat: [new THREE.CylinderGeometry(0.17, 0.18, 0.2, 14), 0.53], brim: [new THREE.CylinderGeometry(0.31, 0.31, 0.025, 16), 0.44], bun: [new THREE.SphereGeometry(0.12, 10, 8), 0.52] };
    for (let row = 0; row < 2; row++) for (let i = 0; i < 11; i++) { const k = rnd(); this.people.push({ x: (i - 5) * 0.92 + (row ? 0.45 : 0) + rnd(-0.1, 0.1), y: -0.62 - row * 0.3, z: 3.9 + row * 0.75, p: rnd(0, TAU), s: rnd(0.7, 1.3), wear: k < 0.25 ? ['hat', 'brim'] : k < 0.5 ? ['bun'] : [] }); }
    this.crowdG = new THREE.Group(); this.scene.add(this.crowdG); this.crowdO = new THREE.Object3D(); this.crowdParts = Object.entries(parts).map(([n, [g, dy]]) => { g.translate(0, dy, 0); const who = this.people.filter((p) => n === 'head' || n === 'body' || p.wear.includes(n)); const mesh = new THREE.InstancedMesh(g, m, who.length); mesh.frustumCulled = false; this.crowdG.add(mesh); return { mesh, who }; });
  }

  trunk() {
    const g = this.trunkG = new THREE.Group(); g.position.set(-1.15, 0, 0);
    const skin = canvas(512, 256, (c, w, h) => {
      c.fillStyle = '#5a3a22'; c.fillRect(0, 0, w, h); c.globalAlpha = 0.25; for (let i = 0; i < 500; i++) { c.fillStyle = rnd() > 0.5 ? '#2c1a0d' : '#8a6038'; c.fillRect(rnd(0, w), rnd(0, h), rnd(1, 9), rnd(1, 3)); } c.globalAlpha = 1;
      const tag = (x, y, r, bg, fg, t, s) => { c.save(); c.translate(x, y); c.rotate(r); c.fillStyle = bg; c.fillRect(-58, -26, 116, 52); c.strokeStyle = fg; c.lineWidth = 3; c.strokeRect(-53, -21, 106, 42); c.fillStyle = fg; c.font = `700 ${s}px Georgia`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 0, 1); c.restore(); };
      tag(120, 84, -0.14, '#e7d3a1', '#8e1220', 'BLACKPOOL', 17); tag(382, 176, 0.1, '#1c6670', '#f3dfb0', 'PARIS', 25); tag(250, 190, -0.05, '#c96d3b', '#2b0c0a', 'THIS WAY UP', 14); tag(392, 70, 0.16, '#f0e4c8', '#173f4a', 'FRAGILE-ISH', 14);
    });
    this.mesh(new THREE.BoxGeometry(1.75, 0.95, 1), new THREE.MeshStandardMaterial({ map: skin, roughness: 0.65 }), 0, 0.5, 0, g);
    for (const x of [-0.84, 0.84]) for (const y of [0.05, 0.95]) this.mesh(new THREE.BoxGeometry(0.16, 0.14, 1.06), this.gold, x, y, 0, g);
    for (const x of [-0.42, 0.42]) this.mesh(new THREE.BoxGeometry(0.1, 0.98, 1.03), this.std(0x2e190e), x, 0.5, 0, g);
    this.mesh(new THREE.BoxGeometry(0.2, 0.17, 0.06), this.gold, 0, 0.82, 0.52, g); this.scene.add(g);
  }

  // ----------------------------------------------------------------- Barnaby
  barnaby() {
    const B = this.b = {}; const g = B.root = new THREE.Group(); g.position.set(-1.15, 0.98, 0.08); this.scene.add(g);
    const HX = 0.94, HY = 1.1, HZ = 0.95; const R = 0.56;
    const paint = canvas(1024, 512, (c, w, h) => {
      c.fillStyle = '#e9b184'; c.fillRect(0, 0, w, h); c.globalAlpha = 0.1; c.strokeStyle = '#8b4a24'; for (let i = 0; i < 90; i++) { const y = rnd(0, h); c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w; x += 64) c.lineTo(x, y + Math.sin(x / 90 + i) * 5); c.stroke(); } c.globalAlpha = 1;
      for (const s of [-1, 1]) { const x = w * 0.25 + s * 76; const y = h * 0.565; const q = c.createRadialGradient(x, y, 4, x, y, 40); q.addColorStop(0, 'rgba(214,56,44,.85)'); q.addColorStop(0.6, 'rgba(214,56,44,.5)'); q.addColorStop(1, 'rgba(214,56,44,0)'); c.fillStyle = q; c.fillRect(x - 42, y - 42, 84, 84); c.fillStyle = 'rgba(140,70,35,.7)'; for (const [a, b] of [[-12, -22], [4, -27], [17, -18]]) { c.beginPath(); c.arc(x + a, y + b, 2.4, 0, TAU); c.fill(); } }
      // Upper lip, painted on.
      c.fillStyle = '#a81f23'; c.beginPath(); c.moveTo(w * 0.25 - 47, h * 0.655); c.quadraticCurveTo(w * 0.25 - 24, h * 0.62, w * 0.25, h * 0.637); c.quadraticCurveTo(w * 0.25 + 24, h * 0.62, w * 0.25 + 47, h * 0.655); c.lineTo(w * 0.25 + 47, h * 0.664); c.lineTo(w * 0.25 - 47, h * 0.664); c.fill();
    });
    const skin = this.gloss(0xffffff, { map: paint }); const plain = this.gloss(0xe9b184); const dark = this.std(0x1d0506, { roughness: 0.9 });
    // Body
    const plaid = canvas(256, 256, (c) => { c.fillStyle = '#1b5a58'; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 256; i += 64) { c.fillStyle = 'rgba(240,190,90,.55)'; c.fillRect(i, 0, 5, 256); c.fillRect(0, i, 256, 5); c.fillStyle = 'rgba(10,30,35,.5)'; c.fillRect(i + 24, 0, 18, 256); c.fillRect(0, i + 24, 256, 18); } }); plaid.wrapS = plaid.wrapT = THREE.RepeatWrapping; plaid.repeat.set(3, 1.6);
    const jacket = new THREE.MeshStandardMaterial({ map: plaid, roughness: 0.85 });
    B.torso = new THREE.Group(); g.add(B.torso);
    const lathe = new THREE.LatheGeometry([[0.02, 0], [0.4, 0.02], [0.46, 0.16], [0.42, 0.42], [0.37, 0.62], [0.3, 0.76], [0.14, 0.83], [0.02, 0.84]].map(([x, y]) => new THREE.Vector2(x, y)), 28); const t = this.mesh(lathe, jacket, 0, 0, 0, B.torso); t.scale.z = 0.78;
    const shirt = this.mesh(new THREE.SphereGeometry(0.3, 20, 16), this.std(0xf4ead6), 0, 0.48, 0.17, B.torso); shirt.scale.set(0.55, 1.12, 0.62);
    for (const y of [0.36, 0.52]) this.mesh(new THREE.SphereGeometry(0.026, 10, 8), this.gold, 0, y, 0.363, B.torso, false);
    for (const s of [-1, 1]) { const l = this.mesh(new THREE.BoxGeometry(0.12, 0.5, 0.05), this.std(0x123f3e), s * 0.15, 0.53, 0.3, B.torso); l.rotation.set(-0.12, s * 0.32, s * -0.3); }
    const bow = new THREE.Group(); bow.position.set(0, 0.79, 0.3); B.torso.add(bow); B.bow = bow; const red = this.std(0xc8202c, { roughness: 0.5 });
    for (const s of [-1, 1]) { const c = this.mesh(new THREE.ConeGeometry(0.115, 0.24, 14), red, s * 0.125, 0, 0, bow); c.rotation.z = s * Math.PI / 2; c.scale.z = 0.5; } this.mesh(new THREE.SphereGeometry(0.055, 12, 10), red, 0, 0, 0.02, bow);
    // Arms, gloves, legs
    B.arms = [-1, 1].map((s) => { const a = new THREE.Group(); a.position.set(s * 0.37, 0.65, 0); g.add(a); const u = this.mesh(new THREE.CapsuleGeometry(0.095, 0.32, 5, 12), jacket, s * 0.05, -0.2, 0.02, a); u.rotation.z = s * 0.2; const f = new THREE.Group(); f.position.set(s * 0.1, -0.4, 0.03); a.add(f); const fm = this.mesh(new THREE.CapsuleGeometry(0.085, 0.24, 5, 12), jacket, 0, -0.03, 0.14, f); fm.rotation.x = 1.25; this.mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 14), this.std(0xf4ead6), 0, -0.08, 0.29, f).rotation.x = 1.25; const hand = this.mesh(new THREE.SphereGeometry(0.1, 14, 12), this.std(0xfff7ea, { roughness: 0.6 }), 0, -0.1, 0.38, f); hand.scale.set(1, 0.72, 1.15); for (let i = 0; i < 3; i++) this.mesh(new THREE.CapsuleGeometry(0.028, 0.07, 4, 8), hand.material, (i - 1) * 0.055, -0.13, 0.47, f).rotation.x = 1.2; a.userData = { s, f }; return a; });
    const trouser = this.std(0x2b2530, { roughness: 0.9 }); B.legs = [-1, 1].map((s) => { const l = new THREE.Group(); l.position.set(s * 0.2, 0.08, 0.2); g.add(l); const th = this.mesh(new THREE.CapsuleGeometry(0.12, 0.3, 5, 12), trouser, 0, 0, 0.18, l); th.rotation.x = Math.PI / 2; const k = new THREE.Group(); k.position.set(0, 0, 0.4); l.add(k); this.mesh(new THREE.CapsuleGeometry(0.1, 0.36, 5, 12), trouser, 0, -0.24, 0, k); this.mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 12), this.std(0xf0c65a), 0, -0.5, 0, k); const sh = this.mesh(new THREE.SphereGeometry(0.15, 16, 12), this.gloss(0x1a1012), 0, -0.6, 0.07, k); sh.scale.set(0.8, 0.6, 1.35); l.userData = { s, k }; return l; });
    // Head: a shell, a dark mouth slot, and a jaw that drops.
    const H = B.head = new THREE.Group(); H.position.set(0, 1.42, 0.04); g.add(H);
    this.mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.2, 16), plain, 0, -0.62, 0, H);
    const shell = this.mesh(new THREE.SphereGeometry(R, 48, 36), skin, 0, 0, 0, H); shell.scale.set(HX, HY, HZ);
    const F = Math.PI / 2; const slot = (r, half, a, b, mat) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18, F - half, half * 2, a, b - a), mat); m.scale.set(HX, HY, HZ); m.castShadow = true; return m; };
    const TH = 0.664 * Math.PI; H.add(slot(R * 1.004, 0.29, TH, TH + 0.3, dark));
    // Upper teeth and tongue live in the slot.
    H.add(slot(R * 1.006, 0.23, TH, TH + 0.05, this.gloss(0xfff6e2)));
    const J = B.jaw = new THREE.Group(); H.add(J); J.add(slot(R * 1.024, 0.29, TH, Math.PI * 0.9, plain)); J.add(slot(R * 1.036, 0.285, TH, TH + 0.075, this.gloss(0xa81f23)));
    for (const s of [-1, 1]) { const pts = []; for (let i = 0; i <= 12; i++) { const th = TH + (Math.PI * 0.9 - TH) * i / 12; const ph = F + s * 0.295; const r = R * 1.018; pts.push(new THREE.Vector3(-r * Math.cos(ph) * Math.sin(th) * HX, r * Math.cos(th) * HY, r * Math.sin(ph) * Math.sin(th) * HZ)); } H.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.008, 6), dark)); }
    const nose = this.mesh(new THREE.SphereGeometry(0.095, 20, 16), this.gloss(0xe2956a), 0, -0.02, 0.56, H); nose.scale.set(0.95, 0.9, 1.15);
    for (const s of [-1, 1]) { const e = this.mesh(new THREE.SphereGeometry(0.13, 16, 12), plain, s * 0.53, 0.02, -0.02, H); e.scale.set(0.45, 1, 0.75); }
    // Eyes with real lids, so he can blink when you do.
    const white = this.gloss(0xfffaf0, { roughness: 0.15 }); const iris = canvas(128, 128, (c) => { const q = c.createRadialGradient(64, 64, 14, 64, 64, 62); q.addColorStop(0, '#0b0f12'); q.addColorStop(0.36, '#0b0f12'); q.addColorStop(0.4, '#5fd0c4'); q.addColorStop(0.85, '#176a72'); q.addColorStop(1, '#0b2a30'); c.fillStyle = q; c.beginPath(); c.arc(64, 64, 62, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(46, 44, 10, 0, TAU); c.fill(); });
    B.eyes = [-1, 1].map((s) => { const e = new THREE.Group(); e.position.set(s * 0.2, 0.14, 0.4); H.add(e); this.mesh(new THREE.SphereGeometry(0.135, 24, 18), white, 0, 0, 0, e, false); const p = new THREE.Group(); e.add(p); const i = new THREE.Mesh(new THREE.CircleGeometry(0.075, 24), new THREE.MeshStandardMaterial({ map: iris, transparent: true, roughness: 0.2, emissive: 0xffffff, emissiveMap: iris, emissiveIntensity: 0.18 })); i.position.z = 0.1375; p.add(i); const lid = new THREE.Group(); e.add(lid); const lm = this.mesh(new THREE.SphereGeometry(0.146, 24, 12, 0, TAU, 0, Math.PI / 2), this.gloss(0xd99a6c, { side: 2 }), 0, 0, 0, lid, false); lm.rotation.x = 0; return { s, p, lid }; });
    B.brows = [-1, 1].map((s) => { const b = this.mesh(new THREE.CapsuleGeometry(0.03, 0.17, 5, 10), this.std(0x7a2a12, { roughness: 0.8 }), s * 0.21, 0.345, 0.485, H, false); b.rotation.z = Math.PI / 2; b.userData.s = s; return b; });
    // Hair and a hat one size too small.
    const hair = this.std(0xb8431a, { roughness: 0.75 }); const cap = this.mesh(new THREE.SphereGeometry(R * 1.05, 32, 20, 0, TAU, 0, 1.02), hair, 0, 0.0, -0.045, H); cap.scale.set(HX, HY, HZ); cap.rotation.x = -0.32;
    for (const s of [-1, 1]) { const tuft = this.mesh(new THREE.SphereGeometry(0.15, 14, 12), hair, s * 0.45, 0.2, -0.06, H); tuft.scale.set(0.6, 1.3, 1); }
    for (let i = 0; i < 4; i++) { const c = this.mesh(new THREE.ConeGeometry(0.055, 0.25, 10), hair, -0.13 + i * 0.075, 0.5, 0.33, H); c.rotation.set(1.15, 0, -0.55 + i * 0.25); }
    const hat = B.hat = new THREE.Group(); hat.position.set(0.1, 0.6, -0.02); hat.rotation.set(-0.08, 0, -0.2); H.add(hat); const felt = this.std(0x2a1a20, { roughness: 0.8 }); this.mesh(new THREE.CylinderGeometry(0.4, 0.41, 0.03, 32), felt, 0, 0, 0, hat); const crown = this.mesh(new THREE.SphereGeometry(0.27, 28, 16, 0, TAU, 0, Math.PI / 2), felt, 0, 0.01, 0, hat); crown.scale.y = 1.05; this.mesh(new THREE.CylinderGeometry(0.273, 0.276, 0.075, 32, 1, true), red, 0, 0.045, 0, hat); const fl = this.mesh(new THREE.SphereGeometry(0.05, 12, 10), this.std(0xf6c26c), 0.22, 0.09, 0.19, hat); fl.scale.z = 0.6;
    // The hook.
    const hk = this.hookG = new THREE.Group(); const wood = this.gloss(0x9c6a35); const pole = this.mesh(new THREE.CylinderGeometry(0.045, 0.045, 7, 10), wood, -3.5, 0, 0, hk); pole.rotation.z = Math.PI / 2; const arc = this.mesh(new THREE.TorusGeometry(0.42, 0.045, 10, 26, Math.PI * 1.15), wood, 0, -0.42, 0, hk); arc.rotation.z = -Math.PI * 0.62; hk.position.set(-9, 2.0, 0.55); this.scene.add(hk);
  }

  // ------------------------------------------------------------- your mirror
  mirror() {
    const g = this.mir = new THREE.Group(); g.position.set(1.62, 2.0, -0.25); g.rotation.y = -0.13; this.scene.add(g);
    // Three thin layers: dark glass, live video straight from the GPU, lip overlay.
    const pane = new THREE.PlaneGeometry(2.36, 1.77); const layer = (mat, z) => { const m = new THREE.Mesh(pane, mat); m.position.z = z; g.add(m); return m; };
    layer(new THREE.MeshBasicMaterial({ color: 0x1a0d10 }), 0.066);
    this.video = layer(new THREE.MeshBasicMaterial({ color: 0xe8dcd6, toneMapped: false }), 0.07); this.video.visible = false;
    // The lip contour is geometry, not a canvas: re-uploading a canvas at 30 Hz halved the frame rate.
    const ribbon = (color, z, opacity = 1) => { const n = LIP_OUT.length; const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); const ix = []; for (let i = 0; i < n; i++) { const a = i * 2; const b = ((i + 1) % n) * 2; ix.push(a, a + 1, b, b, a + 1, b + 1); } q.setIndex(ix); const m = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ color, side: 2, toneMapped: false, transparent: opacity < 1, opacity })); m.position.z = z; m.frustumCulled = false; m.visible = false; g.add(m); return m; };
    this.lipLines = [[ribbon(0x140404, 0.073, 0.5), LIP_OUT, 0.012], [ribbon(0xffffff, 0.075), LIP_OUT, 0.0062], [ribbon(0xffffff, 0.075), LIP_IN, 0.004]];
    this.dots = this.many(new THREE.CircleGeometry(0.012, 10), new THREE.MeshBasicMaterial({ color: 0xffe0a0, toneMapped: false }), Array(9).fill([0, 0, -9]), g); this.dots.frustumCulled = false; this.dotO = new THREE.Object3D();
    this.alarm = new THREE.Group(); const am = new THREE.MeshBasicMaterial({ color: 0xff463a, toneMapped: false }); for (const [w, h, x, y] of [[2.36, 0.06, 0, 0.855], [2.36, 0.06, 0, -0.855], [0.06, 1.77, 1.15, 0], [0.06, 1.77, -1.15, 0]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), am); m.position.set(x, y, 0.08); this.alarm.add(m); } this.alarm.visible = false; g.add(this.alarm);
    this.sign = layer(new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: canvas(640, 480, (c) => { c.fillStyle = '#f6dfae'; c.font = '34px Limelight, Georgia'; c.textAlign = 'center'; c.fillText('Understudy', 320, 250); }) }), 0.076); this.sign.visible = false;
    const fr = this.std(0x5d1a1c, { roughness: 0.45 }); this.mesh(new THREE.BoxGeometry(2.86, 2.27, 0.1), fr, 0, 0, 0, g); for (const [w, h, x, y] of [[2.44, 0.05, 0, 0.905], [2.44, 0.05, 0, -0.905], [0.05, 1.86, 1.2, 0], [0.05, 1.86, -1.2, 0]]) this.mesh(new THREE.BoxGeometry(w, h, 0.05), this.gold, x, y, 0.07, g, false);
    const at = []; for (let i = 0; i < 8; i++) at.push([-1.22 + i * 0.349, 1.02, 0.09]); for (let i = 0; i < 4; i++) at.push([1.315, 0.6 - i * 0.4, 0.09]); for (let i = 0; i < 8; i++) at.push([1.22 - i * 0.349, -1.02, 0.09]); for (let i = 0; i < 4; i++) at.push([-1.315, -0.6 + i * 0.4, 0.09]);
    this.bulbs = this.many(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial(), at, g); this.bulbC = new THREE.Color();
    for (const s of [-1, 1]) { this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.1, 10), this.gold, s * 1.0, -1.55, -0.05, g); this.mesh(new THREE.BoxGeometry(0.12, 0.09, 1), this.gold, s * 1.0, -1.96, 0, g); }
  }
  /** Your camera, mirrored like a real mirror, with Presage's lip contour on top. */
  drawMirror({ video, src, points, state = 'off', showFace = true, understudy = false }) {
    const on = !!(showFace && video?.videoWidth && src); this.video.visible = on;
    if (on) {
      if (this.vt?.image !== video) { this.vt?.dispose(); this.vt = new THREE.VideoTexture(video); this.vt.colorSpace = THREE.SRGBColorSpace; this.vt.generateMipmaps = false; this.video.material.map = this.vt; this.video.material.needsUpdate = true; }
      // The sensed frame is 16:9; show its middle 4:3, flipped.
      const [x, y, w, h] = src; const vw = video.videoWidth; const vh = video.videoHeight; const uw = w * 0.75 / vw; const u0 = (x + w * 0.125) / vw;
      this.vt.repeat.set(-uw, h / vh); this.vt.offset.set(u0 + uw, 1 - (y + h) / vh);
    }
    this.alarm.visible = state === 'moving'; this.sign.visible = understudy; this.dots.visible = !!points && !showFace;
    for (const [m] of this.lipLines) m.visible = !!points; if (!points) return;
    const col = { still: 0x8dffc4, moving: 0xff5c4d }[state] || 0xffd27a; for (const i of [1, 2]) this.lipLines[i][0].material.color.setHex(col);
    if (points === this.lastPts) return; this.lastPts = points;
    const at = (p) => [(0.5 - (p[0] - 80) / 480) * 2.36, (0.5 - p[1] / 360) * 1.77];
    for (const [m, ids, w] of this.lipLines) {
      const P = ids.map((i) => at(points[i] || points[13])); const n = P.length; const pos = m.geometry.attributes.position;
      for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n]; const b = P[(i + 1) % n]; const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; const nx = -dy / l * w; const ny = dx / l * w; pos.setXYZ(i * 2, P[i][0] + nx, P[i][1] + ny, 0); pos.setXYZ(i * 2 + 1, P[i][0] - nx, P[i][1] - ny, 0); }
      pos.needsUpdate = true;
    }
    if (!showFace) { [33, 133, 362, 263, 168, 1, 2, 10, 152].forEach((id, i) => { const [x, y] = at(points[id] || points[1]); this.dotO.position.set(x, y, 0.075); this.dotO.updateMatrix(); this.dots.setMatrixAt(i, this.dotO.matrix); }); this.dots.instanceMatrix.needsUpdate = true; }
  }

  // ------------------------------------------------------------ hecklers' box
  box() {
    const g = this.bx = new THREE.Group(); g.position.set(3.75, 3.0, 0.6); g.rotation.y = -0.5; this.scene.add(g); const vel = this.std(0x6f121c, { roughness: 0.7 });
    this.mesh(new THREE.CylinderGeometry(0.98, 0.72, 0.6, 28, 1, false), vel, 0, -0.62, 0, g); this.mesh(new THREE.TorusGeometry(0.98, 0.05, 8, 36), this.gold, 0, -0.32, 0, g).rotation.x = Math.PI / 2; this.mesh(new THREE.TorusGeometry(0.74, 0.035, 8, 36), this.gold, 0, -0.9, 0, g).rotation.x = Math.PI / 2;
    this.mesh(new THREE.CylinderGeometry(0.98, 0.98, 1.9, 28, 1, true, Math.PI * 0.62, Math.PI * 0.76), this.std(0x2a0a10, { side: 2, roughness: 1 }), 0, 0.6, 0, g, false);
    const face = (skin, x) => { const h = new THREE.Group(); h.position.set(x, 0.18, 0.28); g.add(h); this.mesh(new THREE.SphereGeometry(0.25, 24, 18), this.std(skin, { roughness: 0.75 }), 0, 0, 0, h).scale.y = 1.12; for (const s of [-1, 1]) { this.mesh(new THREE.SphereGeometry(0.045, 12, 10), this.std(0xffffff, { roughness: 0.3 }), s * 0.085, 0.06, 0.215, h, false); this.mesh(new THREE.SphereGeometry(0.022, 8, 8), this.std(0x111111), s * 0.08, 0.055, 0.252, h, false); } this.mesh(new THREE.SphereGeometry(0.05, 12, 10), this.std(skin), 0, -0.02, 0.26, h, false); const m = this.mesh(new THREE.SphereGeometry(0.06, 12, 10), this.std(0x3a0a0c), 0, -0.125, 0.22, h, false); m.scale.set(1.1, 0.15, 0.4); h.userData = { m, y: 0.18, on: 0, to: 0 }; return h; };
    const a = face(0xe8b79a, -0.36); this.mesh(new THREE.SphereGeometry(0.34, 18, 14), this.std(0x5b3f7a, { roughness: 0.8 }), 0, -0.48, -0.04, a); const hat = this.mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.05, 28), this.std(0x3f8f7c), 0, 0.23, 0, a); hat.rotation.z = 0.1; this.mesh(new THREE.SphereGeometry(0.2, 18, 10, 0, TAU, 0, 1.6), this.std(0x3f8f7c), 0, 0.24, 0, a); for (const [x, y, z, c, r] of [[-0.12, 0.42, 0.12, 0xd8322e, 0.09], [0.06, 0.46, 0.1, 0xf2a93b, 0.1], [0.18, 0.38, 0.1, 0x8a4fae, 0.07], [0.2, 0.46, 0, 0x8a4fae, 0.06], [-0.02, 0.56, 0, 0xe9d24a, 0.07]]) this.mesh(new THREE.SphereGeometry(r, 14, 12), this.gloss(c), x, y, z, a, false); for (const s of [-1, 1]) this.mesh(new THREE.SphereGeometry(0.03, 8, 8), this.std(0xfaf3e6), s * 0.25, -0.12, 0.05, a, false);
    const b = face(0xe59a80, 0.36); this.mesh(new THREE.SphereGeometry(0.36, 18, 14), this.std(0x8b2a22, { roughness: 0.8 }), 0, -0.5, -0.04, b); for (const s of [-1, 1]) { const w = this.mesh(new THREE.ConeGeometry(0.05, 0.24, 12), this.std(0xf2ece0), s * 0.1, -0.07, 0.25, b, false); w.rotation.z = s * -1.9 + Math.PI; this.mesh(new THREE.SphereGeometry(0.035, 8, 8), this.gold, s * 0.12, -0.35, 0.28, b, false); this.mesh(new THREE.SphereGeometry(0.09, 10, 8), this.std(0xf2ece0), s * 0.24, 0.05, -0.02, b, false); } const mono = this.mesh(new THREE.TorusGeometry(0.07, 0.011, 8, 24), this.gold, 0.085, 0.06, 0.25, b, false); mono.rotation.y = 0.1;
    this.hecklers = { crabtree: a, colonel: b };
  }

  // ------------------------------------------------------------------- lights
  lights() {
    this.scene.add(new THREE.HemisphereLight(0x7d7f8e, 0x4a1c10, 0.62));
    const k = this.key = new THREE.SpotLight(0xffe3b5, 130, 16, 0.3, 0.45, 1.7); k.position.set(-2.6, 6.8, 5.6); k.target.position.set(-1.15, 1.5, 0); k.castShadow = true; k.shadow.mapSize.set(1024, 1024); k.shadow.bias = -0.0005; k.shadow.normalBias = 0.02; k.shadow.camera.near = 2; k.shadow.camera.far = 14; this.scene.add(k, k.target);
    const m = this.mirL = new THREE.SpotLight(0xffc98a, 42, 14, 0.36, 0.7, 1.7); m.position.set(3, 6, 5); m.target.position.set(1.6, 1.6, 0); this.scene.add(m, m.target);
    const rim = this.rim = new THREE.PointLight(0x4fb4d8, 16, 8, 1.8); rim.position.set(-2.6, 3.6, -2); this.scene.add(rim);
    const foot = this.foot = new THREE.PointLight(0xffa552, 9, 9, 1.5); foot.position.set(-0.4, 0.35, 2.9); this.scene.add(foot);
    const h = this.hl = new THREE.SpotLight(0xffe9c8, 0, 12, 0.24, 0.6, 1.5); h.position.set(0.5, 5.6, 6); h.target.position.set(3.7, 3.1, 0.6); this.scene.add(h, h.target);
    // Visible beam.
    const len = 7.6; const cone = new THREE.CylinderGeometry(0.12, 1.5, len, 40, 1, true); cone.translate(0, -len / 2, 0);
    this.beam = new THREE.Mesh(cone, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: 2, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(0xffdca0) }, o: { value: 0.2 }, t: { value: 0 } },
      vertexShader: 'varying vec2 u; varying vec3 n; varying vec3 v; void main(){ u=uv; vec4 p=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-p.xyz); gl_Position=projectionMatrix*p; }',
      fragmentShader: 'uniform vec3 c; uniform float o; uniform float t; varying vec2 u; varying vec3 n; varying vec3 v; void main(){ float f=pow(abs(dot(n,v)),1.6); float s=.86+.14*sin(u.x*38.+t*.35)*sin(u.x*17.-t*.2); gl_FragColor=vec4(c, o*f*s*smoothstep(0.,.45,u.y)); }' }));
    this.beam.position.copy(k.position); this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), k.target.position.clone().sub(k.position).normalize()); this.scene.add(this.beam);
  }
  particles() {
    const n = 170; const p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = rnd(-4.4, 3.4); p[i * 3 + 1] = rnd(0.3, 4.6); p[i * 3 + 2] = rnd(-1.5, 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const dot = canvas(32, 32, (c) => { const q = c.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, 'rgba(255,235,200,1)'); q.addColorStop(1, 'rgba(255,235,200,0)'); c.fillStyle = q; c.fillRect(0, 0, 32, 32); });
    this.dust = new THREE.Points(g, new THREE.PointsMaterial({ map: dot, size: 0.045, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending })); this.scene.add(this.dust);
    // Roses and confetti for the finale, tomatoes for everything else.
    this.bits = []; const q = new THREE.PlaneGeometry(0.075, 0.12); const cols = [0xe03a3a, 0xf6c26c, 0x5fd0c4, 0xfff0d0, 0xd86a9a].map((c) => new THREE.MeshBasicMaterial({ color: c, side: 2 })); for (let i = 0; i < 130; i++) { const m = new THREE.Mesh(q, cols[i % 5]); m.visible = false; this.scene.add(m); this.bits.push({ m, v: new THREE.Vector3(), r: rnd(2, 8) }); }
    this.tom = []; const tg = new THREE.SphereGeometry(0.13, 16, 12); const tm = this.gloss(0xd3261d); for (let i = 0; i < 4; i++) { const m = this.mesh(tg, tm, 0, -5, 0); m.visible = false; this.tom.push({ m, t: 9 }); }
  }
  confetti() { if (this.reduced) return; for (const b of this.bits) { b.m.visible = true; b.m.position.set(-5 + Math.random() * 10, 4.6 + Math.random() * 2.6, 0.4 + Math.random() * 2); b.v.set((Math.random() - 0.5) * 0.8, -0.8 - Math.random() * 0.9, 0); } }
  tomato() { const t = this.tom.find((x) => x.t > 1.4); if (!t) return; t.t = 0; t.from = new THREE.Vector3(-3 + Math.random() * 6, 0.2, 4.4); t.to = new THREE.Vector3(-1.15 + (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 0.35), 1.6 + Math.random() * 0.9, 0); }

  // ----------------------------------------------------------------- controls
  /** half: only his side opens, so the title sits on red velvet. */
  curtain(open, half = false) { this.openTo = open ? 1 : 0; this.half = half; }
  setMood(m) { this.mood = m; this.moodT = 0; }
  heckler(id) { for (const [k, h] of Object.entries(this.hecklers)) h.userData.to = k === id ? 1 : 0; this.boxOn = !!id; }
  heckleMouth(id) { const h = this.hecklers[id]; if (h) h.userData.open = 1; }
  crowd(e) { this.crowdE = Math.max(this.crowdE, e); }
  yank() { this.hook = 0; }
  restore() { this.hook = null; this.b.root.position.set(-1.15, 0.98, 0.08); this.b.root.rotation.set(0, 0, 0); this.hookG.position.x = -9; }
  view(name) {
    const narrow = this.cam.aspect < 1.5;
    const V = { title: [[0.3, 2.05, 7.3], [0.55, 1.95, 0]], mirror: [[1.25, 2.12, 5.3], [1.0, 1.72, 0]], show: [[0.1, 2.15, narrow ? 10 : 8.7], [0.42, 1.52, 0]], barnaby: [[-0.75, 2.35, 4.6], [-0.75, 1.92, 0]], box: [[1.4, 2.5, 6.6], [2.9, 2.55, 0.6]], result: [[-0.4, 2.1, 6.4], [0.55, 1.75, 0]] }[name];
    this.shot.p.set(...V[0]); this.shot.l.set(...V[1]);
  }
  resize() { const w = innerWidth; const h = innerHeight; this.r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5) * this.quality); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w / h < 1.5 ? 40 : 33; this.cam.updateProjectionMatrix(); }
  /** Drop resolution before dropping frames: lip timing matters more than pixels. */
  adapt(dt) { this.slow = (this.slow ?? 0.016) * 0.97 + dt * 0.03; if (this.t - (this.adaptAt || 3) > 2.5) { this.adaptAt = this.t; const q = this.slow > 0.023 ? Math.max(0.55, this.quality - 0.15) : this.slow < 0.0175 ? Math.min(1, this.quality + 0.05) : this.quality; if (Math.abs(q - this.quality) > 0.01) { this.quality = q; this.resize(); } } }

  update(dt) {
    this.t += dt; const t = this.t; this.moodT += dt; const B = this.b; const calm = this.reduced ? 0.25 : 1;
    this.open = ease(this.open, this.openTo, dt, 2.1); for (const c of this.cur) { const o = this.open * (this.half && c.userData.s > 0 ? 0 : 1); const k = c.userData.o = ease(c.userData.o ?? 0, o, dt, 4); c.scale.x = 1 - 0.85 * k; c.position.x = c.userData.s * (2.55 + 2.6 * k); }
    this.mir.visible = !this.half;
    // Camera
    this.cam.position.lerp(this.shot.p, 1 - Math.exp(-dt * 2.2)); this.look.lerp(this.shot.l, 1 - Math.exp(-dt * 2.6)); this.shake = Math.max(0, this.shake - dt * 2.4); this.cam.lookAt(this.look.x + Math.sin(t * 0.31) * 0.03 * calm, this.look.y + Math.sin(t * 0.47) * 0.02 * calm + Math.sin(t * 50) * 0.02 * this.shake * calm, this.look.z);
    // Puppet head: your head, slightly exaggerated, plus his own opinions.
    this.wake = ease(this.wake, this.wakeTo, dt, 3); const wk = this.wake; const P = this.pose; for (const k in P) P[k] = ease(P[k], this.poseIn[k], dt, 12);
    let yaw = P.yaw * -0.9 + Math.sin(t * 0.6) * 0.06 * calm; let pitch = P.pitch * 1.4 + Math.sin(t * 0.9) * 0.02; let roll = -P.roll * 1.1; let ex = 0.1; let ey = 0; let brow = 0; let ang = 0; const mt = this.moodT;
    if (this.mood === 'glare') { yaw += 0.62; ex = 1; brow = -0.05; ang = 0.5; roll += 0.1; } if (this.mood === 'proud') { pitch -= 0.13; brow = 0.06; yaw += Math.sin(mt * 7) * 0.05; } if (this.mood === 'heckled') { yaw += 0.7; pitch -= 0.12; ex = 0.9; ey = 0.4; ang = 0.35; } if (this.mood === 'listen') { yaw += 0.34; ex = 0.7; brow = 0.03; roll += 0.06; }
    const m = this.mouth * wk; const H = B.head; H.rotation.set((pitch + m * -0.05) * wk + (1 - wk) * 0.62, yaw * wk, roll * wk + (1 - wk) * 0.22); H.position.y = 1.42 + m * 0.018 - (1 - wk) * 0.07;
    B.jawY = ease(B.jawY || 0, m, dt, 34); B.jaw.position.y = -B.jawY * 0.115; B.jaw.position.z = -B.jawY * 0.012; B.hat.position.y = 0.6 + Math.max(0, B.jawY - 0.6) * 0.08;
    // Blinks: yours when you're on, his own otherwise.
    this.nextBlink -= dt; if (this.nextBlink < 0) { this.nextBlink = 2 + Math.random() * 3.5; if (!this.puppet) this.blinkT = 0.13; } this.blinkT = Math.max(0, this.blinkT - dt); const shut = this.eyesShut || this.blinkT > 0 || wk < 0.45 ? 1 : 0; B.lid = ease(B.lid ?? 0, shut, dt, 38);
    for (const e of B.eyes) { e.lid.rotation.x = -0.62 + B.lid * 1.75 + (this.mood === 'glare' ? 0.35 : 0); e.p.rotation.set(-ey * 0.35, ex * 0.42 - yaw * 0.25, 0); }
    B.br = ease(B.br || 0, brow + (this.smile || 0) * 0.04, dt, 12); B.an = ease(B.an || 0, ang, dt, 12); for (const b of B.brows) { b.position.y = 0.345 + B.br + m * 0.02; b.rotation.z = Math.PI / 2 + b.userData.s * (B.an + 0.1); }
    B.torso.scale.y = 1 + Math.sin(t * 1.7) * 0.008; B.bow.rotation.z = Math.sin(t * 9) * 0.1 * m; for (const a of B.arms) { const s = a.userData.s; const up = this.mood === 'proud' ? 0.9 : this.mood === 'glare' && s > 0 ? 0.35 : 0; a.userData.up = ease(a.userData.up || 0, up, dt, 9); a.rotation.set(-a.userData.up * 0.9 - m * 0.16, 0, s * (0.12 + a.userData.up * 0.45 + Math.sin(t * 1.3 + s) * 0.02)); a.userData.f.rotation.x = -a.userData.up * 0.7 - m * 0.2 * (s > 0 ? 1 : 0.4); } for (const l of B.legs) l.userData.k.rotation.x = Math.sin(t * 1.9 + l.userData.s) * 0.12 * calm + (this.mood === 'proud' ? Math.sin(t * 10 + l.userData.s * 1.5) * 0.35 * calm : 0);
    // The hook takes him from stage left.
    if (this.hook !== null) { this.hook += dt; const h = this.hook; if (h < 0.7) this.hookG.position.x = -9 + (7.95) * (1 - (1 - h / 0.7) ** 3); else { const k = Math.min(1, (h - 0.9) / 0.75); if (k > 0) { const d = k * k * 8; this.hookG.position.x = -1.05 - d; B.root.position.x = -1.15 - d; B.root.rotation.z = Math.min(0.5, k * 1.4); B.root.position.y = 0.98 + Math.sin(k * Math.PI) * 0.35; } } }
    // Hecklers and crowd
    for (const h of Object.values(this.hecklers)) { const u = h.userData; u.on = ease(u.on, u.to, dt, 7); u.open = Math.max(0, (u.open || 0) - dt * 8); h.position.y = u.y + u.on * 0.13 + Math.sin(t * 1.4 + h.position.x * 9) * 0.012; h.position.z = 0.28 + u.on * 0.16; h.rotation.set(u.on * 0.16, -0.42 + Math.sin(t * 0.7 + h.position.x) * 0.1, Math.sin(t * 13) * 0.05 * u.on * calm); u.m.scale.y = 0.15 + u.open * 0.95; }
    this.hl.intensity = ease(this.hl.intensity, this.boxOn ? 95 : 6, dt, 6); this.crowdE = Math.max(0, this.crowdE - dt * 0.42); const co = this.crowdO; for (const { mesh, who } of this.crowdParts) { who.forEach((u, i) => { co.position.set(u.x, u.y + Math.sin(t * 1.1 * u.s + u.p) * 0.012 + Math.abs(Math.sin(t * 7 * u.s + u.p)) * 0.11 * this.crowdE * calm, u.z); co.rotation.z = Math.sin(t * 6 * u.s + u.p) * 0.07 * this.crowdE * calm; co.updateMatrix(); mesh.setMatrixAt(i, co.matrix); }); mesh.instanceMatrix.needsUpdate = true; }
    // Light: hotter and redder with stage fright.
    this.heat = ease(this.heat, this.heatTo, dt, 1.5); const pulse = this.beat ? Math.max(0, Math.sin(t * this.beat / 60 * TAU)) ** 6 * this.heat * calm : 0; this.key.intensity = (120 + this.heat * 60 + pulse * 26) * (0.35 + 0.65 * Math.max(this.open, this.lamp || 0)); this.key.color.setHSL(0.105 - this.heat * 0.06, 1, 0.84 - this.heat * 0.12); this.beam.material.uniforms.o.value = (0.17 + this.heat * 0.09 + pulse * 0.04) * Math.max(this.open, this.lamp || 0); this.beam.material.uniforms.t.value = t; this.foot.intensity = 8.5 + Math.sin(t * 11) * 0.12;
    const beat = this.chase && !this.reduced ? Math.floor(t * 5) : -1; if (beat !== this.bulbBeat) { this.bulbBeat = beat; for (let i = 0; i < this.bulbs.count; i++) { const on = beat < 0 ? 0.92 : (beat + i) % 3 ? 0.45 : 1; this.bulbs.setColorAt(i, this.bulbC.setRGB(on, 0.82 * on, 0.52 * on)); } this.bulbs.instanceColor.needsUpdate = true; }
    const d = this.dust.geometry.attributes.position; for (let i = 0; i < d.count; i++) { let y = d.getY(i) + dt * 0.035 * calm; if (y > 4.7) y = 0.3; d.setY(i, y); d.setX(i, d.getX(i) + Math.sin(t * 0.4 + i) * dt * 0.03 * calm); } d.needsUpdate = true;
    for (const b of this.bits) if (b.m.visible) { b.m.position.addScaledVector(b.v, dt); b.m.position.x += Math.sin(t * 2 + b.r) * dt * 0.4; b.m.rotation.set(t * b.r, t * b.r * 0.7, 0); if (b.m.position.y < 0.02) b.m.visible = false; }
    for (const o of this.tom) if (o.t < 1.6) { o.t += dt; const k = Math.min(1, o.t / 0.6); o.m.visible = o.t < 1.5; if (k < 1) { o.m.position.lerpVectors(o.from, o.to, k); o.m.position.y += Math.sin(k * Math.PI) * 1.3; } else { const f = o.t - 0.6; o.m.position.y = Math.max(0.1, o.to.y - 4.5 * f * f); o.m.position.z = o.to.z + f * 0.6; } o.m.rotation.x = o.t * 9; } else o.m.visible = false;
    this.tick = (this.tick || 0) + 1; this.r.shadowMap.needsUpdate = this.tick % 3 === 1; // soft stage shadows don't need every frame
    this.adapt(dt); this.r.render(this.scene, this.cam);
  }
  /** A clean portrait of Barnaby for the poster: no mirror, so never your face. */
  portrait(w = 900, h = 760) {
    const keep = { p: this.cam.position.clone(), q: this.cam.quaternion.clone(), a: this.cam.aspect, f: this.cam.fov, s: this.r.getSize(new THREE.Vector2()), pr: this.r.getPixelRatio() };
    this.mir.visible = this.bx.visible = this.crowdG.visible = false; this.r.setPixelRatio(1); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = 30; this.cam.updateProjectionMatrix(); this.cam.position.set(-0.7, 2.45, 6.1); this.cam.lookAt(-1.15, 2.16, 0); this.r.render(this.scene, this.cam);
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(this.r.domElement, 0, 0);
    this.mir.visible = this.bx.visible = this.crowdG.visible = true; this.r.setPixelRatio(keep.pr); this.cam.position.copy(keep.p); this.cam.quaternion.copy(keep.q); this.resize(); return c;
  }
}
