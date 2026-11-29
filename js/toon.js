// Cel-Shading, Outlines, prozedurale Texturen und Figurenmodelle im Anime-Stil
import * as THREE from 'three';

let gradientMap = null;
export function getGradient() {
  if (gradientMap) return gradientMap;
  const data = new Uint8Array([60, 60, 60, 255, 140, 140, 140, 255, 230, 230, 230, 255, 255, 255, 255, 255]);
  gradientMap = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;
  return gradientMap;
}

export function toon(color, opts = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: getGradient(), ...opts });
}

const outlineMat = new THREE.MeshBasicMaterial({ color: 0x05050a, side: THREE.BackSide });
// Inverted-Hull Outline
export function addOutline(mesh, thickness = 0.035) {
  const o = new THREE.Mesh(mesh.geometry, outlineMat);
  o.scale.setScalar(1 + thickness / Math.max(0.05, boundingRadius(mesh.geometry)));
  o.userData.isOutline = true;
  o.castShadow = false;
  mesh.add(o);
  return mesh;
}
function boundingRadius(g) { if (!g.boundingSphere) g.computeBoundingSphere(); return g.boundingSphere.radius; }

function part(geo, mat, outline = true, thick = 0.03) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  if (outline) addOutline(m, thick);
  return m;
}

// ---------- Prozedurale Texturen ----------
const texCache = {};
function canvasTex(key, w, h, draw, repeat = [1, 1]) {
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache[key] = t; return t;
}
function noise(g, w, h, n, alpha, color = '0,0,0') {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${color},${Math.random() * alpha})`;
    const s = Math.random() * 3 + 1; g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}
function stains(g, w, h, n, col) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = 10 + Math.random() * 60;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

export const TEX = {
  tiles: () => canvasTex('tiles', 256, 256, (g, w, h) => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = (x + y) % 2 ? '#8d8a80' : '#5e5c57'; g.fillRect(x * 64, y * 64, 64, 64);
    }
    g.strokeStyle = 'rgba(20,20,20,.6)'; g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
    stains(g, w, h, 8, 'rgba(40,30,20,.35)'); noise(g, w, h, 1500, 0.25);
  }),
  wood: () => canvasTex('wood', 256, 256, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      const c = 70 + Math.random() * 25; g.fillStyle = `rgb(${c},${c * 0.6},${c * 0.38})`; g.fillRect(0, i * 32, w, 32);
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, i * 32, w, 2);
      g.fillRect(Math.random() * w, i * 32, 2, 32);
    }
    for (let i = 0; i < 60; i++) { g.strokeStyle = 'rgba(30,15,5,.25)'; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(80, y + 4, 160, y - 4, 256, y); g.stroke(); }
    stains(g, w, h, 5, 'rgba(10,5,0,.4)');
  }),
  wallpaper: () => canvasTex('wallpaper', 256, 256, (g, w, h) => {
    g.fillStyle = '#6d6252'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { g.fillStyle = 'rgba(90,40,40,.35)'; g.fillRect(x, 0, 12, h); }
    for (let y = 16; y < h; y += 48) for (let x = 6; x < w; x += 32) { g.fillStyle = 'rgba(200,180,140,.18)'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    stains(g, w, h, 10, 'rgba(30,25,10,.45)'); noise(g, w, h, 1200, 0.2);
    g.fillStyle = 'rgba(40,10,10,.5)'; for (let i = 0; i < 3; i++) { const x = Math.random() * w; g.fillRect(x, Math.random() * 80, 2, 60 + Math.random() * 120); }
  }),
  plaster: () => canvasTex('plaster', 256, 256, (g, w, h) => {
    g.fillStyle = '#9a9a8e'; g.fillRect(0, 0, w, h);
    stains(g, w, h, 18, 'rgba(60,70,40,.35)'); noise(g, w, h, 2500, 0.2);
    g.strokeStyle = 'rgba(30,30,30,.5)'; g.lineWidth = 1;
    for (let i = 0; i < 4; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (Math.random() - .5) * 40; y += Math.random() * 30; g.lineTo(x, y); } g.stroke(); }
  }),
  concrete: () => canvasTex('concrete', 256, 256, (g, w, h) => {
    g.fillStyle = '#48494a'; g.fillRect(0, 0, w, h);
    stains(g, w, h, 20, 'rgba(10,15,10,.5)'); noise(g, w, h, 4000, 0.3);
    stains(g, w, h, 3, 'rgba(70,0,0,.5)');
  }),
  books: () => canvasTex('books', 256, 128, (g, w, h) => {
    g.fillStyle = '#1e140c'; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 2; row++) { let x = 2; while (x < w - 4) { const bw = 6 + Math.random() * 10, bh = 40 + Math.random() * 20; const hue = Math.random() * 40; g.fillStyle = `hsl(${hue + (Math.random() < .3 ? 200 : 0)},${30 + Math.random() * 30}%,${15 + Math.random() * 20}%)`; g.fillRect(x, row * 64 + 62 - bh, bw, bh); x += bw + 1; } }
  }),
  blood: () => canvasTex('blood', 128, 128, (g, w, h) => {
    for (let i = 0; i < 14; i++) { const x = 64 + (Math.random() - .5) * 60, y = 64 + (Math.random() - .5) * 60, r = 6 + Math.random() * 26; g.fillStyle = `rgba(${80 + Math.random() * 40},0,0,${0.6 + Math.random() * .3})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  }),
};

// ---------- Gesichter (Anime) ----------
export function drawAnimeFace(g, cx, cy, s, eyeColor, opts = {}) {
  const ew = 0.16 * s, eh = 0.22 * s, gap = 0.2 * s;
  for (const side of [-1, 1]) {
    const x = cx + side * gap;
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x, cy, ew, eh, 0, 0, 7); g.fill();
    const gr = g.createLinearGradient(0, cy - eh, 0, cy + eh);
    gr.addColorStop(0, '#111'); gr.addColorStop(0.5, eyeColor); gr.addColorStop(1, '#fff6');
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, cy + eh * 0.1, ew * 0.85, eh * 0.85, 0, 0, 7); g.fill();
    g.fillStyle = '#05050a'; g.beginPath(); g.ellipse(x, cy + eh * 0.12, ew * 0.35, eh * 0.4, 0, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x - ew * 0.35, cy - eh * 0.35, ew * 0.3, eh * 0.25, 0, 0, 7); g.fill();
    g.beginPath(); g.arc(x + ew * 0.3, cy + eh * 0.35, ew * 0.12, 0, 7); g.fill();
    // Wimpern/Oberlid
    g.strokeStyle = '#0a0a12'; g.lineWidth = s * 0.05; g.lineCap = 'round';
    g.beginPath(); g.ellipse(x, cy + eh * 0.05, ew * 1.1, eh * 1.0, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    // Augenbrauen
    g.lineWidth = s * 0.03; g.beginPath();
    const by = cy - eh * 1.55 - (opts.worried ? side * -0.04 * s : 0);
    g.moveTo(x - ew, by + (opts.worried ? (side < 0 ? 0.05 : -0.05) * s * -1 : 0)); g.quadraticCurveTo(x, by - 0.06 * s, x + ew, by + (opts.worried ? (side < 0 ? -0.05 : 0.05) * s * -1 : 0)); g.stroke();
  }
  // Mund
  g.strokeStyle = '#7a3036'; g.lineWidth = s * 0.025;
  g.beginPath(); g.moveTo(cx - 0.06 * s, cy + 0.5 * s); g.quadraticCurveTo(cx, cy + (opts.worried ? 0.47 : 0.54) * s, cx + 0.06 * s, cy + 0.5 * s); g.stroke();
  // Röte
  g.fillStyle = 'rgba(255,120,140,.25)';
  for (const side of [-1, 1]) { g.beginPath(); g.ellipse(cx + side * 0.32 * s, cy + 0.32 * s, 0.09 * s, 0.04 * s, 0, 0, 7); g.fill(); }
}

function faceTexture(def) {
  const key = 'face_' + def.name;
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#' + new THREE.Color(def.skin).getHexString(); g.fillRect(0, 0, 512, 256);
  // Front der Kugel liegt bei u = 0.25
  g.save(); g.translate(128, 140); g.scale(0.55, 1); drawAnimeFace(g, 0, 0, 120, def.eye, { worried: true }); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texCache[key] = t; return t;
}

// ---------- Figuren ----------
export function buildHero(id, def) {
  const root = new THREE.Group();
  const skin = toon(def.skin), outfit = toon(def.outfit), hair = toon(def.hair), dark = toon(0x18181f);
  const accent = toon(new THREE.Color(def.color));

  const hips = new THREE.Group(); hips.position.y = 0.82; root.add(hips);
  // Beine
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(0.1 * s, 0, 0); hips.add(leg);
    const thigh = part(new THREE.CylinderGeometry(0.075, 0.06, 0.45, 8), id === 'yuki' ? skin : dark); thigh.position.y = -0.22; leg.add(thigh);
    const shin = part(new THREE.CylinderGeometry(0.06, 0.05, 0.38, 8), id === 'kaito' ? dark : skin); shin.position.y = -0.6; leg.add(shin);
    const boot = part(new THREE.BoxGeometry(0.12, 0.1, 0.22), dark); boot.position.set(0, -0.78, 0.04); leg.add(boot);
    legs.push(leg);
  }
  // Torso
  const torso = new THREE.Group(); torso.position.y = 0.05; hips.add(torso);
  const body = part(new THREE.CylinderGeometry(0.17, 0.2, 0.55, 10), outfit); body.position.y = 0.28; torso.add(body);
  if (id === 'rin') { // Faltenrock
    const skirt = part(new THREE.ConeGeometry(0.3, 0.3, 12, 1, true), accent); skirt.position.y = -0.02; skirt.material.side = THREE.DoubleSide; hips.add(skirt);
    const scarf = part(new THREE.TorusGeometry(0.13, 0.04, 6, 12), accent); scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.56; torso.add(scarf);
  } else if (id === 'kaito') {
    const jacket = part(new THREE.CylinderGeometry(0.2, 0.23, 0.6, 10), toon(0x3a4f6e)); jacket.position.y = 0.25; torso.add(jacket);
    const band = part(new THREE.BoxGeometry(0.06, 0.06, 0.06), toon(0xffffff), false); band.position.set(-0.22, 0.42, 0); torso.add(band);
    const cross = part(new THREE.BoxGeometry(0.02, 0.05, 0.065), toon(0xd02020), false); cross.position.set(-0.225, 0.42, 0); torso.add(cross);
  } else if (id === 'yuki') {
    const hakama = part(new THREE.ConeGeometry(0.34, 0.62, 12, 1, true), toon(0xa0222e)); hakama.position.y = -0.2; hakama.material.side = THREE.DoubleSide; hips.add(hakama);
    const sleeveMat = toon(0xf4f4f4);
    root.userData.sleeveMat = sleeveMat;
  }
  // Arme
  const arms = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(0.23 * s, 0.5, 0); torso.add(arm);
    const up = part(new THREE.CylinderGeometry(id === 'yuki' ? 0.09 : 0.055, id === 'yuki' ? 0.12 : 0.05, 0.32, 8), id === 'kaito' ? toon(0x3a4f6e) : outfit); up.position.y = -0.16; arm.add(up);
    const fore = part(new THREE.CylinderGeometry(0.045, 0.04, 0.28, 8), skin); fore.position.y = -0.42; arm.add(fore);
    const hand = part(new THREE.SphereGeometry(0.05, 8, 6), skin); hand.position.y = -0.58; arm.add(hand);
    arms.push(arm);
  }
  // Waffe
  const weapon = new THREE.Group();
  if (id === 'rin') {
    const blade = part(new THREE.BoxGeometry(0.025, 0.95, 0.05), toon(0xdfe6ee), true, 0.01); blade.position.y = -0.5; weapon.add(blade);
    const guard = part(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 10), toon(0xc9a227)); weapon.add(guard);
    const grip = part(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 6), toon(0x2a1010)); grip.position.y = 0.11; weapon.add(grip);
    weapon.rotation.x = Math.PI; weapon.position.set(0, -0.6, 0.05);
  } else if (id === 'kaito') {
    const gun = part(new THREE.BoxGeometry(0.05, 0.08, 0.2), toon(0x222226), true, 0.01); gun.position.set(0, 0, 0.06); weapon.add(gun);
    const grip = part(new THREE.BoxGeometry(0.045, 0.12, 0.05), toon(0x222226), true, 0.01); grip.position.set(0, -0.06, -0.02); weapon.add(grip);
    weapon.position.set(0, -0.62, 0.04);
  } else {
    for (let i = 0; i < 3; i++) { const o = part(new THREE.PlaneGeometry(0.07, 0.18), toon(0xf8f0d8, { side: THREE.DoubleSide }), false); o.position.set(-0.04 + i * 0.04, 0, 0.03 + i * 0.01); o.rotation.z = (i - 1) * 0.25; weapon.add(o); }
    weapon.position.set(0, -0.65, 0.05);
  }
  arms[1].add(weapon);

  // Kopf
  const head = new THREE.Group(); head.position.y = 0.8; torso.add(head);
  const neck = part(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 8), skin, false); neck.position.y = -0.12; head.add(neck);
  const face = part(new THREE.SphereGeometry(0.2, 24, 16), toon(0xffffff, { map: faceTexture(def) }), true, 0.02);
  face.scale.set(1, 1.08, 0.95); face.position.y = 0.08; head.add(face);
  // Haare
  const hairCap = part(new THREE.SphereGeometry(0.225, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, true, 0.02);
  hairCap.position.set(0, 0.11, -0.015); hairCap.rotation.x = -0.25; head.add(hairCap);
  const back = part(new THREE.SphereGeometry(0.21, 14, 10), hair, true, 0.02); back.position.set(0, 0.06, -0.06); back.scale.set(1, 1.05, 0.9); head.add(back);
  // Pony-Strähnen
  const bangCount = 7;
  for (let i = 0; i < bangCount; i++) {
    const a = (i / (bangCount - 1) - 0.5) * 1.9;
    const spike = part(new THREE.ConeGeometry(0.06, 0.2, 5), hair, true, 0.012);
    spike.position.set(Math.sin(a) * 0.19, 0.17, Math.cos(a) * 0.17);
    spike.rotation.set(Math.PI - 0.5, 0, -a * 0.35); head.add(spike);
  }
  if (id === 'rin') { // Pferdeschwanz
    const tail = part(new THREE.ConeGeometry(0.09, 0.6, 8), hair, true, 0.015); tail.position.set(0, 0.05, -0.3); tail.rotation.x = -0.4; head.add(tail);
    const tie = part(new THREE.TorusGeometry(0.04, 0.015, 5, 8), accent, false); tie.position.set(0, 0.2, -0.24); head.add(tie);
    root.userData.tail = tail;
  } else if (id === 'yuki') { // lange Haare
    const longHair = part(new THREE.CylinderGeometry(0.2, 0.26, 0.75, 12, 1, true, Math.PI * 0.6, Math.PI * 1.8), hair, true, 0.015);
    longHair.material.side = THREE.DoubleSide; longHair.position.set(0, -0.25, -0.02); head.add(longHair);
    const ribbon = part(new THREE.BoxGeometry(0.18, 0.06, 0.03), toon(0xa0222e), false); ribbon.position.set(0.12, 0.25, -0.1); ribbon.rotation.z = 0.5; head.add(ribbon);
  } else { // Kaito: zerzaust
    for (let i = 0; i < 5; i++) { const s = part(new THREE.ConeGeometry(0.06, 0.2, 5), hair, true, 0.012); const a = (i / 4 - 0.5) * 2.4; s.position.set(Math.sin(a) * 0.15, 0.27, -0.05 + Math.cos(a) * 0.05); s.rotation.set(-0.4, 0, -a * 0.5); head.add(s); }
  }
  root.userData.rig = { hips, torso, head, legs, arms, weapon };
  root.userData.kind = 'hero';
  return root;
}

const eyeGlow = new THREE.MeshBasicMaterial({ color: 0xff2030 });
function glowEyes(parent, y, z, spread, size = 0.035) {
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), eyeGlow); e.position.set(s * spread, y, z); parent.add(e); }
}

export function buildEnemy(model) {
  const root = new THREE.Group();
  const rig = { arms: [], legs: [] };
  if (model === 'ghul') {
    const skin = toon(0x7d8a6a), cloth = toon(0x9fa3a0);
    const body = part(new THREE.CylinderGeometry(0.22, 0.28, 0.8, 9), cloth); body.position.y = 1.0; body.rotation.x = 0.45; root.add(body);
    const head = part(new THREE.SphereGeometry(0.2, 12, 10), skin); head.position.set(0, 1.42, 0.3); head.scale.set(0.9, 1.1, 1); root.add(head);
    const jaw = part(new THREE.BoxGeometry(0.2, 0.06, 0.14), toon(0x2a0a0a)); jaw.position.set(0, 1.3, 0.44); root.add(jaw);
    glowEyes(head, 0.05, 0.17, 0.07);
    for (const s of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(0.28 * s, 1.25, 0.2); root.add(arm);
      const a = part(new THREE.CylinderGeometry(0.05, 0.035, 0.95, 6), skin); a.position.y = -0.45; arm.add(a);
      const claw = part(new THREE.ConeGeometry(0.06, 0.18, 5), toon(0x2b2b22)); claw.position.y = -0.98; claw.rotation.x = Math.PI; arm.add(claw);
      arm.rotation.x = -0.5; rig.arms.push(arm);
      const leg = part(new THREE.CylinderGeometry(0.07, 0.05, 0.75, 6), skin); leg.position.set(0.12 * s, 0.38, -0.05); root.add(leg); rig.legs.push(leg);
    }
    const blood = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: TEX.blood(), transparent: true }));
    blood.position.set(0, 1.0, 0.3); blood.rotation.x = -0.4; root.add(blood);
  } else if (model === 'puppe') {
    const porcelain = toon(0xf0ebe4), dress = toon(0x5a1a3a);
    const skirt = part(new THREE.ConeGeometry(0.28, 0.5, 12), dress); skirt.position.y = 0.35; root.add(skirt);
    const body = part(new THREE.CylinderGeometry(0.1, 0.13, 0.25, 8), dress); body.position.y = 0.7; root.add(body);
    const head = part(new THREE.SphereGeometry(0.2, 16, 12), porcelain); head.position.y = 1.0; root.add(head);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color: 0x000000 })); e.position.set(s * 0.075, 0.02, 0.17); head.add(e); }
    const crack = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.18), new THREE.MeshBasicMaterial({ color: 0x220000 })); crack.position.set(0.05, 0.05, 0.2); crack.rotation.z = 0.4; head.add(crack);
    const hair = part(new THREE.SphereGeometry(0.22, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), toon(0xd9b45a)); hair.position.set(0, 0.03, -0.03); head.add(hair);
    for (const s of [-1, 1]) { const c = part(new THREE.CylinderGeometry(0.06, 0.04, 0.35, 8), toon(0xd9b45a)); c.position.set(s * 0.2, -0.12, -0.05); head.add(c); }
    for (const s of [-1, 1]) { const arm = new THREE.Group(); arm.position.set(0.13 * s, 0.8, 0); root.add(arm); const a = part(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), porcelain); a.position.y = -0.15; arm.add(a); arm.rotation.z = s * 0.4; rig.arms.push(arm); }
    root.userData.head = head;
  } else if (model === 'hund') {
    const fur = toon(0x1a1520), flesh = toon(0x5a1f22);
    const body = part(new THREE.CapsuleGeometry(0.22, 0.6, 4, 10), fur); body.rotation.z = Math.PI / 2; body.rotation.y = Math.PI / 2; body.position.y = 0.6; root.add(body);
    const head = part(new THREE.BoxGeometry(0.25, 0.24, 0.4), fur); head.position.set(0, 0.75, 0.5); root.add(head);
    const snout = part(new THREE.BoxGeometry(0.16, 0.12, 0.2), flesh); snout.position.set(0, 0.68, 0.75); root.add(snout);
    glowEyes(head, 0.06, 0.2, 0.08, 0.03);
    for (const [x, z] of [[-0.15, 0.3], [0.15, 0.3], [-0.15, -0.3], [0.15, -0.3]]) { const l = part(new THREE.CylinderGeometry(0.05, 0.035, 0.5, 6), fur); l.position.set(x, 0.25, z); root.add(l); rig.legs.push(l); }
    for (let i = 0; i < 4; i++) { const spine = part(new THREE.ConeGeometry(0.04, 0.18, 4), flesh, false); spine.position.set(0, 0.88, 0.25 - i * 0.18); root.add(spine); }
  } else if (model === 'schwester') {
    const dressM = toon(0xd8d4c8), skin = toon(0xc7b9a8), band = toon(0xece6da);
    const dress = part(new THREE.CylinderGeometry(0.2, 0.33, 1.2, 10), dressM); dress.position.y = 0.6; root.add(dress);
    const chest = part(new THREE.CylinderGeometry(0.17, 0.2, 0.4, 10), dressM); chest.position.y = 1.35; root.add(chest);
    const head = part(new THREE.SphereGeometry(0.19, 14, 10), band); head.position.y = 1.75; head.scale.set(1, 1.15, 1); root.add(head);
    for (let i = 0; i < 4; i++) { const b = part(new THREE.TorusGeometry(0.19, 0.015, 4, 16), toon(0xb8ad98), false); b.position.y = -0.1 + i * 0.07; b.rotation.x = Math.PI / 2 + (Math.random() - .5) * .3; head.add(b); }
    const cap = part(new THREE.BoxGeometry(0.25, 0.08, 0.12), toon(0xffffff)); cap.position.y = 0.22; head.add(cap);
    const capC = part(new THREE.BoxGeometry(0.03, 0.06, 0.13), toon(0x9b0000), false); capC.position.y = 0.22; head.add(capC);
    const bl = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.5), new THREE.MeshBasicMaterial({ map: TEX.blood(), transparent: true })); bl.position.set(0.05, 0.9, 0.29); root.add(bl);
    for (const s of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(0.22 * s, 1.5, 0); root.add(arm);
      const a = part(new THREE.CylinderGeometry(0.045, 0.035, 0.6, 6), skin); a.position.y = -0.3; arm.add(a); arm.rotation.z = s * 0.15; rig.arms.push(arm);
      if (s > 0) { const syr = part(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 6), toon(0xaaccdd)); syr.position.set(0, -0.62, 0.05); syr.rotation.x = 1.2; arm.add(syr); }
    }
    root.userData.head = head;
  } else if (model === 'boss') {
    const flesh = toon(0x6e2a30), coat = toon(0xcfcac0), dark = toon(0x1a0c10);
    const mass = part(new THREE.SphereGeometry(0.9, 18, 14), flesh); mass.position.y = 1.2; mass.scale.set(1.1, 1, 0.9); root.add(mass);
    const coatM = part(new THREE.CylinderGeometry(0.5, 1.0, 1.6, 12, 1, true), coat); coatM.material.side = THREE.DoubleSide; coatM.position.y = 1.3; root.add(coatM);
    const torso = part(new THREE.CylinderGeometry(0.28, 0.35, 0.7, 10), coat); torso.position.y = 2.3; root.add(torso);
    const head = part(new THREE.SphereGeometry(0.28, 16, 12), toon(0xd9c8b0)); head.position.y = 2.9; root.add(head);
    for (const s of [-1, 1]) { const lens = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 6, 12), new THREE.MeshBasicMaterial({ color: 0x111111 })); lens.position.set(s * 0.1, 0.03, 0.26); head.add(lens); }
    glowEyes(head, 0.03, 0.25, 0.1, 0.04);
    const mouth = part(new THREE.BoxGeometry(0.3, 0.05, 0.1), dark); mouth.position.set(0, -0.13, 0.22); head.add(mouth);
    for (let i = 0; i < 6; i++) {
      const arm = new THREE.Group(); const side = i % 2 ? 1 : -1; const row = Math.floor(i / 2);
      arm.position.set(side * (0.45 + row * 0.15), 2.3 - row * 0.45, 0.1); root.add(arm);
      const a = part(new THREE.CylinderGeometry(0.06, 0.03, 1.2, 6), i < 2 ? coat : flesh); a.position.y = -0.6; arm.add(a);
      const blade = part(new THREE.ConeGeometry(0.04, 0.3, 4), toon(0xe0e6ea), false); blade.position.y = -1.3; blade.rotation.x = Math.PI; arm.add(blade);
      arm.rotation.z = side * (0.8 + row * 0.3); arm.rotation.x = -0.3; rig.arms.push(arm);
    }
    for (let i = 0; i < 10; i++) { const t = part(new THREE.CylinderGeometry(0.04, 0.01, 1.4, 5), flesh, false); const a = i / 10 * Math.PI * 2; t.position.set(Math.cos(a) * 0.8, 0.3, Math.sin(a) * 0.8); t.rotation.set(Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8); root.add(t); rig.legs.push(t); }
    root.scale.setScalar(1.0);
  }
  root.traverse(o => { if (o.isMesh && !o.userData.isOutline) o.castShadow = true; });
  root.userData.rig = rig; root.userData.kind = 'enemy'; root.userData.model = model;
  return root;
}

// Lauf-/Idle-Animation
export function animateRig(obj, t, moving, speed = 1) {
  const rig = obj.userData.rig; if (!rig) return;
  if (obj.userData.kind === 'hero') {
    const sw = moving ? Math.sin(t * 9 * speed) * 0.7 : 0;
    rig.legs[0].rotation.x = sw; rig.legs[1].rotation.x = -sw;
    rig.arms[0].rotation.x = -sw * 0.8; rig.arms[1].rotation.x = sw * 0.8 + (obj.userData.armPose || 0);
    rig.hips.position.y = 0.82 + (moving ? Math.abs(Math.sin(t * 9 * speed)) * 0.04 : Math.sin(t * 2) * 0.008);
    rig.torso.rotation.x = moving ? 0.12 : 0;
    rig.head.rotation.y = moving ? 0 : Math.sin(t * 0.7) * 0.25;
    if (obj.userData.tail) obj.userData.tail.rotation.z = Math.sin(t * 4) * 0.15;
  } else {
    const m = obj.userData.model;
    rig.arms.forEach((a, i) => { a.rotation.x = (m === 'ghul' ? -0.6 : m === 'boss' ? -0.3 : 0) + Math.sin(t * (moving ? 6 : 2) + i) * (moving ? 0.5 : 0.15); });
    rig.legs.forEach((l, i) => { if (m === 'boss') l.rotation.z += Math.sin(t * 2 + i) * 0.003; else l.rotation.x = moving ? Math.sin(t * 8 + i * Math.PI) * 0.5 : 0; });
    if (m === 'puppe' && obj.userData.head) obj.userData.head.rotation.z = Math.sin(t * 1.3) * 0.4 + (Math.random() < 0.01 ? 1.2 : 0);
    if (m === 'schwester' && obj.userData.head) obj.userData.head.rotation.z = Math.sin(t * 7) * 0.05;
    if (m === 'ghul') obj.children[0].rotation.z = Math.sin(t * 1.7) * 0.08;
  }
}
