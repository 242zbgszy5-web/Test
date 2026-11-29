// Cel-Shading, Outlines, prozedurale Texturen und Figurenmodelle im Anime-Stil
import * as THREE from 'three';
import { buildEnemyModel, bossExtras } from './models.js';
import { buildCharacter } from './characters.js';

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


// ---------- Figuren ----------
export function buildHero(id, def) { return buildCharacter(id, def); }
export function buildEnemy(model) {
  if (model === 'ghul' || model === 'schwester') {
    const g = buildCharacter(model); g.userData.kind = 'enemy'; g.userData.model = model; g.userData.head = g.userData.rig.head; return g;
  }
  if (model === 'boss') {
    const root = new THREE.Group(); const c = buildCharacter('boss'); c.scale.setScalar(1.2); c.position.y = 0.45; root.add(c);
    const rig = c.userData.rig; rig.legs.forEach(l => l.rotation.x = 0); rig.arms.forEach(a => a.rotation.x = -0.6);
    const { extra, tendrils } = bossExtras(root);
    root.userData.rig = { ...rig, arms: rig.arms.concat(extra), legs: tendrils, knees: null }; root.userData.kind = 'enemy'; root.userData.model = 'boss';
    return root;
  }
  return buildEnemyModel(model);
}

// Lauf-/Idle-Animation
export function animateRig(obj, t, moving, speed = 1) {
  const rig = obj.userData.rig; if (!rig) return;
  if (obj.userData.kind === 'hero') {
    const ph = t * 9 * speed, sw = moving ? Math.sin(ph) * 0.55 : 0;
    rig.legs[0].rotation.x = sw; rig.legs[1].rotation.x = -sw;
    if (rig.knees) {
      rig.knees[0].rotation.x = moving ? Math.max(0, Math.sin(ph - 1.6)) * 1.0 + 0.08 : 0.04;
      rig.knees[1].rotation.x = moving ? Math.max(0, Math.sin(ph + Math.PI - 1.6)) * 1.0 + 0.08 : 0.04;
    }
    rig.arms[0].rotation.x = -sw * 0.7; rig.arms[1].rotation.x = sw * 0.7 + (obj.userData.armPose || 0);
    if (rig.elbows) { rig.elbows[0].rotation.x = -0.25 - (moving ? Math.max(0, -sw) * 0.5 : 0); rig.elbows[1].rotation.x = -0.3 - (obj.userData.armPose ? 0.2 : 0); }
    rig.hips.position.y = (rig.hipsY ?? 0.9) + (moving ? Math.abs(Math.cos(ph)) * 0.025 - 0.02 : Math.sin(t * 2) * 0.004);
    rig.hips.rotation.y = moving ? Math.sin(ph) * 0.08 : 0;
    rig.torso.rotation.y = moving ? -Math.sin(ph) * 0.12 : 0;
    rig.torso.rotation.x = moving ? 0.08 : Math.sin(t * 1.8) * 0.01;
    rig.head.rotation.y = moving ? 0 : Math.sin(t * 0.7) * 0.25;
    if (obj.userData.tail) obj.userData.tail.rotation.x = Math.sin(t * 3.5) * 0.12 + (moving ? 0.15 : 0);
    if (obj.userData.tail) obj.userData.tail.rotation.z = Math.sin(t * 2.3) * 0.1;
    if (obj.userData.scarf) obj.userData.scarf.rotation.x = Math.sin(t * 3) * 0.06 + (moving ? -0.15 : 0);
  } else {
    const m = obj.userData.model;
    rig.arms.forEach((a, i) => { a.rotation.x = (m === 'ghul' ? -0.6 : m === 'boss' ? -0.3 : 0) + Math.sin(t * (moving ? 6 : 2) + i) * (moving ? 0.5 : 0.15); });
    rig.legs.forEach((l, i) => { if (m === 'boss') l.rotation.z += Math.sin(t * 2 + i) * 0.003; else l.rotation.x = moving ? Math.sin(t * 8 + i * Math.PI) * 0.5 : 0; });
    if (m === 'puppe' && obj.userData.head) obj.userData.head.rotation.z = Math.sin(t * 1.3) * 0.4 + (Math.random() < 0.01 ? 1.2 : 0);
    if (m === 'schwester' && obj.userData.head) obj.userData.head.rotation.z = Math.sin(t * 7) * 0.05;
    if (m === 'ghul' && rig.torso) rig.torso.rotation.z = Math.sin(t * 1.7) * 0.08;
    if (rig.knees && m !== 'boss') rig.knees.forEach((k, i) => k.rotation.x = moving ? Math.max(0, Math.sin(t * 8 + i * Math.PI - 1.6)) * 0.8 : 0.05);
  }
}
