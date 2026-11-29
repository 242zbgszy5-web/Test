// Detaillierte Figurenmodelle: glatte Körper (Lathe-Profile), Gelenke, Haarsträhnen, weiche Materialien
import * as THREE from 'three';

// ---------- Geometrie-Helfer ----------
const V2 = (x, y) => new THREE.Vector2(x, y), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const bump = (y, c, w) => Math.exp(-(((y - c) / w) ** 2));
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Glattes Rotationsprofil: pts = [[radius, y], ...] von unten nach oben
function lathe(pts, seg = 28, n = 32) {
  const curve = new THREE.SplineCurve(pts.map(([r, y]) => V2(Math.max(0, r), y)));
  const p = curve.getPoints(n).map(v => V2(Math.max(0.0005, v.x), v.y));
  p[0].x = 0.0005; p[p.length - 1].x = Math.max(0.0005, pts[pts.length - 1][0]);
  return new THREE.LatheGeometry(p, seg);
}
function deform(g, fn) {
  const pos = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); fn(v); pos.setXYZ(i, v.x, v.y, v.z); }
  smoothNormals(g); return g;
}
// Normalen glätten (auch über die Lathe-Naht hinweg)
function smoothNormals(g) {
  g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal, map = new Map();
  const key = i => `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
  for (let i = 0; i < pos.count; i++) { const k = key(i); const n = map.get(k) || [0, 0, 0]; n[0] += nor.getX(i); n[1] += nor.getY(i); n[2] += nor.getZ(i); map.set(k, n); }
  for (let i = 0; i < pos.count; i++) { const n = map.get(key(i)); const l = Math.hypot(...n) || 1; nor.setXYZ(i, n[0] / l, n[1] / l, n[2] / l); }
  nor.needsUpdate = true;
}
// Gliedmaße von y=0 (Gelenk) nach unten bis -len
function limbGeo(len, rTop, rMid, rBot, midAt = 0.3, seg = 20) {
  return lathe([[0, -len - rBot * 0.5], [rBot * 0.85, -len], [rBot, -len + rBot], [rMid, -len * midAt], [rTop, -rTop * 0.6], [rTop * 0.75, 0.0], [0, rTop * 0.6]], seg, 24);
}
// Haarsträhne mit Verjüngung
export function strand(points, r0, r1, mat, radial = 6, segs = 14, flat = 0.45) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => Array.isArray(p) ? V3(...p) : p));
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const pos = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  const frames = curve.computeFrenetFrames(segs, false);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs; curve.getPointAt(t, c); const r = r0 + (r1 - r0) * Math.pow(t, 0.85);
    const b = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j; v.fromBufferAttribute(pos, k).sub(c);
      const along = v.dot(b); v.addScaledVector(b, -along * (1 - flat)); // abflachen
      v.multiplyScalar(r).add(c); pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}
function mesh(geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m; }

// ---------- Materialien ----------
export const MAT = {
  skin: c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.55, sheen: 0.35, sheenColor: 0xff9a8a, sheenRoughness: 0.5 }),
  cloth: (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.85, sheen: 0.22, sheenColor: 0xffffff, sheenRoughness: 0.7, ...o }),
  hair: c => { const col = new THREE.Color(c); return new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.35, sheen: 0.6, sheenColor: col.clone().lerp(new THREE.Color(0xffffff), 0.45), sheenRoughness: 0.35, side: THREE.DoubleSide }); },
  leather: c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.38, metalness: 0.15 }),
  metal: c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 0.9 }),
  glow: c => new THREE.MeshBasicMaterial({ color: c }),
};

// ---------- Gesichter ----------
const faceCache = {};
function faceTexture(key, skin, draw) {
  if (faceCache[key]) return faceCache[key];
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#' + new THREE.Color(skin).getHexString(); g.fillRect(0, 0, 1024, 512);
  // Kugel-Front liegt bei u = 0.25 -> x = 256
  draw(g, 256, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; faceCache[key] = t; return t;
}
function animeEyes(g, cx, eyeColor, o = {}) {
  const ey = 280, sep = 33, ew = 21, eh = 19;
  for (const s of [-1, 1]) {
    const x = cx + s * sep;
    g.save(); g.translate(x, ey); g.scale(1, 1);
    // Augenweiß
    g.fillStyle = '#fbf6f4'; g.beginPath(); g.ellipse(0, 1, ew, eh * 0.78, 0, 0, 7); g.fill();
    // Iris
    const ir = g.createLinearGradient(0, -eh, 0, eh); ir.addColorStop(0, '#120c18'); ir.addColorStop(0.45, eyeColor); ir.addColorStop(1, '#ffffffaa');
    g.fillStyle = ir; g.beginPath(); g.ellipse(s * 1.5, 1, ew * 0.62, eh * 0.84, 0, 0, 7); g.fill();
    g.fillStyle = '#07050a'; g.beginPath(); g.ellipse(s * 1.5, 2, ew * 0.25, eh * 0.4, 0, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-4, -5, 3.6, 3, 0, 0, 7); g.fill(); g.beginPath(); g.arc(4, 6, 1.6, 0, 7); g.fill();
    // Oberlid & Wimpern
    g.strokeStyle = '#1a0f14'; g.lineCap = 'round'; g.lineWidth = 4.2;
    g.beginPath(); g.ellipse(0, 3, ew * 1.08, eh * 0.95, 0, Math.PI * 1.06, Math.PI * 1.97); g.stroke();
    g.lineWidth = 2.5; g.beginPath(); g.moveTo(s * ew * 1.02, -4); g.lineTo(s * (ew + 6), -8); g.stroke();
    // Unterlid
    g.strokeStyle = 'rgba(80,40,40,.55)'; g.lineWidth = 1.3; g.beginPath(); g.ellipse(0, -1, ew * 0.9, eh * 0.9, 0, Math.PI * 0.2, Math.PI * 0.8); g.stroke();
    // Lidfalte
    g.strokeStyle = 'rgba(90,50,50,.35)'; g.lineWidth = 1.2; g.beginPath(); g.ellipse(0, 1, ew * 1.05, eh * 1.25, 0, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    g.restore();
    // Augenbrauen
    g.strokeStyle = o.brow || '#2a1a18'; g.lineWidth = o.male ? 3.4 : 2.4; g.beginPath();
    g.moveTo(x - s * 16, ey - 31 + (o.male ? 1 : 0)); g.quadraticCurveTo(x + s * 2, ey - 38, x + s * 24, ey - 31); g.stroke();
  }
  // Nasenschatten
  g.strokeStyle = 'rgba(150,80,70,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx + 2, ey + 22); g.lineTo(cx + 4, ey + 34); g.stroke();
  // Lippen
  g.fillStyle = o.lip || 'rgba(205,110,115,.75)'; g.beginPath(); g.ellipse(cx, ey + 56, 11, 3, 0, 0, 7); g.fill();
  g.strokeStyle = 'rgba(110,40,45,.8)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(cx - 12, ey + 55); g.quadraticCurveTo(cx, ey + 58, cx + 12, ey + 55); g.stroke();
  // Wangen
  g.fillStyle = 'rgba(255,130,140,.16)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(cx + s * 40, ey + 30, 16, 8, 0, 0, 7); g.fill(); }
}

// ---------- Humanoider Körper ----------
/**
 * o: { female, scale, skin, eye, face, hairColor,
 *      torsoMat, upperArmMat, foreArmMat, thighMat, shinMat, footMat, handMat }
 */
export function buildHumanoid(o) {
  const root = new THREE.Group(); const body = new THREE.Group(); root.add(body); body.scale.setScalar(o.scale || 1);
  const F = !!o.female, skinM = MAT.skin(o.skin);
  const hips = new THREE.Group(); hips.position.y = 0.9; body.add(hips);
  const rig = { hips, legs: [], knees: [], arms: [], elbows: [], hands: [] };

  // Beine
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * (F ? 0.082 : 0.092), -0.02, 0); hips.add(leg);
    leg.add(mesh(limbGeo(0.43, F ? 0.078 : 0.084, F ? 0.07 : 0.074, F ? 0.044 : 0.05, 0.25), o.thighMat || skinM));
    const knee = new THREE.Group(); knee.position.y = -0.43; leg.add(knee);
    knee.add(mesh(limbGeo(0.42, F ? 0.045 : 0.05, F ? 0.05 : 0.056, F ? 0.028 : 0.032, 0.28), o.shinMat || skinM));
    const foot = mesh(deform(new THREE.SphereGeometry(0.05, 18, 12), v => { v.x *= 0.72; v.y *= 0.55; v.z *= 1.9; if (v.z < 0) v.z *= 0.6; }), o.footMat || skinM, 0, -0.44, 0.04);
    knee.add(foot);
    rig.legs.push(leg); rig.knees.push(knee);
  }
  // Rumpf
  const torso = new THREE.Group(); hips.add(torso); rig.torso = torso;
  const prof = F
    ? [[0, -0.09], [0.1, -0.065], [0.155, 0.0], [0.165, 0.07], [0.142, 0.16], [0.112, 0.25], [0.12, 0.33], [0.135, 0.41], [0.13, 0.48], [0.118, 0.54], [0.075, 0.6], [0.042, 0.63], [0.04, 0.66]]
    : [[0, -0.09], [0.11, -0.065], [0.15, 0.0], [0.152, 0.08], [0.14, 0.17], [0.135, 0.26], [0.145, 0.35], [0.155, 0.43], [0.152, 0.5], [0.135, 0.56], [0.08, 0.61], [0.05, 0.64], [0.048, 0.67]];
  const tg = deform(lathe(prof, 32, 40), v => {
    const y = v.y; v.z *= F ? 0.7 : 0.66;
    v.x *= 1 + (F ? 0.42 : 0.5) * bump(y, 0.53, 0.06);
    if (v.z > 0 && F) v.z *= 1 + 0.42 * bump(y, 0.41, 0.05) * (1 - 0.6 * sstep(0.0, 0.03, Math.abs(Math.abs(v.x) - 0.055) - 0.02));
    if (v.z > 0 && !F) v.z *= 1 + 0.15 * bump(y, 0.43, 0.06);
    if (v.z < 0) v.z *= 1 + (F ? 0.28 : 0.15) * bump(y, 0.02, 0.07);
    if (v.z < 0) v.z *= 1 + 0.12 * bump(y, 0.48, 0.06);
  });
  torso.add(mesh(tg, o.torsoMat || skinM));
  // Hals
  const neck = mesh(lathe([[0, 0.54], [F ? 0.044 : 0.052, 0.55], [F ? 0.039 : 0.047, 0.6], [F ? 0.036 : 0.044, 0.655], [0, 0.675]], 18, 12), skinM); torso.add(neck);
  // Arme
  for (const s of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(s * (F ? 0.148 : 0.182), 0.525, -0.005); arm.rotation.z = s * 0.06; torso.add(arm);
    arm.add(mesh(new THREE.SphereGeometry(F ? 0.043 : 0.05, 16, 12).scale(1, 0.9, 0.9), o.upperArmMat || skinM, -s * 0.004, -0.005, 0));
    arm.add(mesh(limbGeo(0.27, F ? 0.044 : 0.05, F ? 0.04 : 0.048, F ? 0.031 : 0.036, 0.3), o.upperArmMat || skinM));
    const elbow = new THREE.Group(); elbow.position.y = -0.27; arm.add(elbow);
    elbow.add(mesh(limbGeo(0.24, F ? 0.032 : 0.037, F ? 0.033 : 0.039, F ? 0.023 : 0.027, 0.25), o.foreArmMat || skinM));
    const hand = new THREE.Group(); hand.position.y = -0.245; elbow.add(hand);
    buildHand(hand, o.handMat || skinM, s, F);
    rig.arms.push(arm); rig.elbows.push(elbow); rig.hands.push(hand);
  }
  // Kopf
  const head = new THREE.Group(); head.position.y = F ? 0.625 : 0.64; torso.add(head); rig.head = head;
  const skull = deform(new THREE.SphereGeometry(0.105, 40, 28), v => {
    const r = 0.105; v.y *= 1.12; v.z *= 1.04;
    if (v.y < 0) { const k = -v.y / (r * 1.12); v.x *= 1 - (F ? 0.42 : 0.33) * k * k; v.z += 0.012 * k * (v.z > 0 ? 1 : 0); }
    if (v.z < 0) v.z *= 1.08;
  });
  const faceTex = o.faceTex || faceTexture('face_' + (o.faceKey || o.eye), o.skin, (g, cx) => animeEyes(g, cx, o.eye || '#6a4a3a', { male: !F, brow: o.brow }));
  const face = mesh(skull, new THREE.MeshPhysicalMaterial({ map: faceTex, roughness: 0.6, sheen: 0.3, sheenColor: 0xff9a8a, emissive: o.skin, emissiveIntensity: 0.12, emissiveMap: faceTex }), 0, 0.11, 0); face.receiveShadow = false;
  head.add(face); rig.face = face;
  const nose = mesh(deform(new THREE.SphereGeometry(0.008, 10, 8), v => { v.y *= 1.8; v.z *= 0.8; if (v.y > 0) v.z *= 0.4; }), skinM, 0, 0.086, 0.106); head.add(nose);
  for (const s of [-1, 1]) { const ear = mesh(deform(new THREE.SphereGeometry(0.022, 10, 8), v => { v.x *= 0.4; v.y *= 1.4; }), skinM, s * 0.1, 0.1, -0.005); head.add(ear); }
  root.userData.rig = rig; root.userData.kind = 'hero';
  return { root, rig, head, torso, hips, body };
}

function buildHand(hand, mat, side, F) {
  const w = F ? 0.85 : 1;
  hand.add(mesh(deform(new THREE.SphereGeometry(0.04 * w, 14, 10), v => { v.x *= 0.85; v.y *= 1.15; v.z *= 0.45; }), mat, 0, -0.035, 0));
  const fingers = new THREE.Group(); fingers.position.set(0, -0.075 * w, 0); hand.add(fingers);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group(); f.position.set((i - 1.5) * 0.016 * w, 0, 0.004); fingers.add(f);
    f.add(mesh(new THREE.CapsuleGeometry(0.0078 * w, (0.042 - Math.abs(i - 1.5) * 0.006) * w, 4, 8), mat, 0, -0.022 * w, 0));
    f.rotation.x = -0.25;
  }
  const th = new THREE.Group(); th.position.set(-side * 0.028 * w, -0.03, 0.012); hand.add(th);
  th.add(mesh(new THREE.CapsuleGeometry(0.009 * w, 0.03 * w, 4, 8), mat, 0, -0.02, 0)); th.rotation.set(-0.5, 0, side * 0.6);
  hand.userData.fingers = fingers;
}
export function gripHand(hand) { hand.userData.fingers.children.forEach(f => f.rotation.x = -1.5); hand.userData.fingers.position.z = 0.012; }

// Kopfpunkt auf Kugel: theta von oben, phi um die Achse (0 = vorne)
function P(theta, phi, r) { return V3(r * Math.sin(theta) * Math.sin(phi), 0.11 + r * 1.12 * Math.cos(theta), r * 1.04 * Math.sin(theta) * Math.cos(phi)); }
const PI = Math.PI;

function hairCap(head, mat, opts = {}) {
  const cap = mesh(deform(new THREE.SphereGeometry(0.113, 36, 24, 0, PI * 2, 0, PI * (opts.cover || 0.6)), v => { v.y *= 1.12; v.z *= 1.06; if (v.z < 0) v.z *= 1.08; }), mat, 0, 0.115, -0.006);
  cap.rotation.x = -(opts.tilt ?? 0.32); head.add(cap); return cap;
}
function bangs(head, mat, n, spread, len, sweep = 0, r0 = 0.026) {
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) - 0.5 : 0, phi = t * spread;
    const a = P(0.12 * PI, phi * 0.5, 0.115), b = P(0.34 * PI, phi * 0.95 + sweep * 0.3, 0.132), c = P(len * PI, phi * 1.05 + sweep, 0.124);
    head.add(strand([a, b, c], r0 * (1 - Math.abs(t) * 0.3), 0.0025, mat, 6, 12));
  }
}
function backHair(head, mat, n, endFn, r0 = 0.03) {
  for (let i = 0; i < n; i++) {
    const phi = PI * 0.55 + (i / (n - 1)) * PI * 0.9;
    const a = P(0.1 * PI, phi, 0.112), b = P(0.5 * PI, phi, 0.135);
    head.add(strand([a, b, ...endFn(phi, i)], r0, 0.004, mat, 6, 16));
  }
}

// ---------- Helden ----------
export function buildHeroModel(id, def) {
  let H;
  if (id === 'rin') {
    const top = MAT.cloth(0x6e1a28), skirt = MAT.cloth(0x2a2330), boots = MAT.leather(0x18141a), hair = MAT.hair(0x1c1c2c), accent = MAT.cloth(0xe0566b);
    H = buildHumanoid({ female: true, scale: 0.93, skin: def.skin, eye: def.eye, torsoMat: top, shinMat: boots, footMat: boots, faceKey: 'rin' });
    // Faltenrock
    const sk = deform(lathe([[0.135, 0.05], [0.15, 0.0], [0.19, -0.1], [0.24, -0.2], [0.265, -0.26]], 48, 12), v => {
      const a = Math.atan2(v.z, v.x), d = sstep(0.04, -0.2, v.y); const f = 1 + 0.07 * d * Math.sign(Math.sin(a * 14)) * Math.abs(Math.sin(a * 14)) ** 0.5; v.x *= f; v.z *= f * 0.86;
    });
    const skirtM = mesh(sk, skirt); skirtM.material.side = THREE.DoubleSide; H.hips.add(skirtM);
    H.hips.add(mesh(new THREE.TorusGeometry(0.138, 0.012, 8, 40).rotateX(PI / 2).scale(1, 1, 0.78), MAT.leather(0x2a1a14), 0, 0.03, 0));
    // Stiefelschäfte
    H.rig.knees.forEach(k => k.add(mesh(lathe([[0, -0.15], [0.055, -0.14], [0.058, -0.02], [0.06, 0.02], [0, 0.03]], 20, 10), boots, 0, -0.02, 0)));
    // Schal
    const scarf = mesh(new THREE.TorusGeometry(0.058, 0.022, 10, 28).rotateX(PI / 2).scale(1, 1, 0.85), accent, 0, 0.62, 0.0); H.torso.add(scarf);
    const tail = strand([[0.03, 0.62, -0.05], [0.06, 0.55, -0.14], [0.08, 0.42, -0.2], [0.1, 0.3, -0.24]], 0.03, 0.02, accent, 8, 12, 0.35);
    H.torso.add(tail); H.root.userData.scarf = tail;
    // Fingerlose Handschuhe
    H.rig.elbows.forEach(e => e.add(mesh(lathe([[0, -0.25], [0.03, -0.245], [0.034, -0.17], [0.036, -0.12], [0, -0.115]], 16, 10), boots)));
    // Haare: Pony, Seitensträhnen, Pferdeschwanz
    hairCap(H.head, hair);
    bangs(H.head, hair, 9, 2.0, 0.47, 0.15);
    for (const s of [-1, 1]) H.head.add(strand([P(0.25 * PI, s * 1.1, 0.114), P(0.5 * PI, s * 1.25, 0.128), V3(s * 0.1, -0.02, 0.05), V3(s * 0.095, -0.1, 0.05)], 0.02, 0.003, hair, 6, 14));
    for (const s of [-1, 1]) for (const ph of [1.55, 1.9]) H.head.add(strand([P(0.15 * PI, s * ph, 0.112), P(0.5 * PI, s * ph, 0.13), P(0.78 * PI, s * (ph + 0.1), 0.125)], 0.026, 0.004, hair, 6, 12));
    backHair(H.head, hair, 7, phi => [P(0.75 * PI, phi, 0.125)], 0.03);
    const pony = new THREE.Group(); pony.position.copy(P(0.3 * PI, PI, 0.118)); H.head.add(pony);
    pony.add(mesh(new THREE.TorusGeometry(0.022, 0.008, 8, 16), accent));
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * PI * 2, ox = Math.cos(a) * 0.012, oz = Math.sin(a) * 0.01;
      pony.add(strand([[ox, 0, oz], [ox * 2, 0.02, -0.06 + oz], [ox * 3, -0.1, -0.11], [ox * 2.5 + (i - 3) * 0.008, -0.3, -0.1], [ox + (i - 3) * 0.01, -0.45, -0.06]], 0.022, 0.003, hair, 6, 18));
    }
    H.root.userData.tail = pony;
    // Katana in der rechten Hand
    const w = new THREE.Group();
    w.add(mesh(new THREE.BoxGeometry(0.006, 0.82, 0.028).translate(0, -0.47, 0), MAT.metal(0xdfe6ee)));
    w.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 16), MAT.metal(0xb08a2a), 0, -0.06, 0));
    w.add(mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.2, 10), MAT.leather(0x2a0e12), 0, 0.04, 0));
    w.rotation.x = PI; w.position.set(0, -0.06, 0.02);
    H.rig.hands[1].add(w); gripHand(H.rig.hands[1]); H.rig.weapon = w;
  } else if (id === 'kaito') {
    const jacket = MAT.cloth(0x34465f), pants = MAT.cloth(0x22252e), shoes = MAT.leather(0xd8d8d0), hair = MAT.hair(0x5a3a22), shirt = MAT.cloth(0xe8e8e0);
    H = buildHumanoid({ female: false, scale: 1.0, skin: def.skin, eye: def.eye, torsoMat: jacket, upperArmMat: jacket, foreArmMat: jacket, thighMat: pants, shinMat: pants, footMat: shoes, faceKey: 'kaito' });
    // Kragen + Shirt-Ausschnitt
    { const col = mesh(lathe([[0.075, 0.5], [0.09, 0.55], [0.08, 0.6], [0.07, 0.63]], 28, 10).scale(1, 1, 0.85), MAT.cloth(0x34465f, { side: THREE.DoubleSide })); H.torso.add(col); }
    H.torso.add(mesh(lathe([[0.056, 0.55], [0.058, 0.58], [0.052, 0.615]], 24, 6), shirt));
    // Jacke-Saum
    H.hips.add(mesh(deform(lathe([[0.16, 0.06], [0.165, -0.02], [0.17, -0.1]], 32, 6), v => { v.z *= 0.72; }), jacket));
    H.hips.children[H.hips.children.length - 1].material = jacket; H.hips.children[H.hips.children.length - 1].material.side = THREE.DoubleSide;
    // Armbinde
    const band = mesh(new THREE.CylinderGeometry(0.053, 0.053, 0.05, 20, 1, true), MAT.cloth(0xffffff), 0, -0.1, 0); band.material.side = THREE.DoubleSide; H.rig.arms[0].add(band);
    const cross = mesh(new THREE.BoxGeometry(0.012, 0.03, 0.01), MAT.cloth(0xc81e1e), -0.054, -0.1, 0); H.rig.arms[0].add(cross);
    // Ärmelbündchen
    H.rig.elbows.forEach(e => e.add(mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 16).rotateX(PI / 2), jacket, 0, -0.22, 0)));
    // Haare: zerzaust
    hairCap(H.head, hair, { tilt: 0.25 });
    bangs(H.head, hair, 7, 2.2, 0.42, -0.2, 0.024);
    for (let i = 0; i < 9; i++) { const phi = (i / 9) * PI * 2, th = 0.15 * PI; H.head.add(strand([P(0.05 * PI, phi, 0.11), P(th + 0.1, phi, 0.135), P(th + 0.28, phi + 0.2, 0.145)], 0.026, 0.004, hair, 6, 10)); }
    backHair(H.head, hair, 6, phi => [P(0.7 * PI, phi, 0.13)], 0.034);
    for (const s of [-1, 1]) H.head.add(strand([P(0.3 * PI, s * 1.2, 0.114), P(0.55 * PI, s * 1.3, 0.126)], 0.02, 0.004, hair, 6, 10));
    // Pistole
    const w = new THREE.Group(); const gm = MAT.metal(0x26262a);
    w.add(mesh(new THREE.BoxGeometry(0.03, 0.04, 0.16).translate(0, 0, 0.06), gm));
    w.add(mesh(new THREE.BoxGeometry(0.026, 0.09, 0.04).translate(0, -0.04, -0.005).rotateX(0.25), MAT.leather(0x1a1a1a)));
    w.position.set(0, -0.08, 0.02); w.rotation.x = -PI / 2;
    H.rig.hands[1].add(w); gripHand(H.rig.hands[1]); H.rig.weapon = w;
  } else {
    const white = MAT.cloth(0xf4f2ee), red = MAT.cloth(0xa01e2c), hair = MAT.hair(0xe6eaf4), tabi = MAT.cloth(0xf8f8f8);
    H = buildHumanoid({ female: true, scale: 0.9, skin: def.skin, eye: def.eye, torsoMat: white, upperArmMat: white, foreArmMat: white, footMat: tabi, thighMat: red, shinMat: red, faceKey: 'yuki', brow: '#9aa0b0' });
    // Hakama
    const hk = deform(lathe([[0.15, 0.22], [0.155, 0.1], [0.19, -0.1], [0.24, -0.45], [0.27, -0.78], [0.272, -0.82]], 48, 16), v => {
      const a = Math.atan2(v.z, v.x), d = sstep(0.1, -0.3, v.y); const f = 1 + 0.06 * d * Math.sin(a * 10); v.x *= f; v.z *= f * 0.82;
    });
    const hm = mesh(hk, red); hm.material = MAT.cloth(0xa01e2c, { side: THREE.DoubleSide }); H.hips.add(hm);
    H.hips.add(mesh(new THREE.TorusGeometry(0.152, 0.018, 8, 36).rotateX(PI / 2).scale(1, 1, 0.75), red, 0, 0.2, 0));
    // Kragen (gekreuzt)
    for (const s of [-1, 1]) { const c = mesh(new THREE.BoxGeometry(0.03, 0.22, 0.01), red, s * 0.025, 0.5, 0.085); c.rotation.z = s * 0.45; c.rotation.x = -0.25; H.torso.add(c); }
    // Weite Ärmel
    for (const [i, s] of [[0, -1], [1, 1]]) {
      const sl = deform(lathe([[0.05, 0.02], [0.07, -0.05], [0.11, -0.2], [0.13, -0.33], [0.13, -0.36]], 32, 10), v => { v.x *= 0.65; v.z *= 1.0; if (v.y < -0.25) v.z += (v.y + 0.25) * -0.3; });
      const m = mesh(sl, white); m.material = MAT.cloth(0xf4f2ee, { side: THREE.DoubleSide }); H.rig.arms[i].add(m);
    }
    // Zori
    H.rig.knees.forEach(k => k.add(mesh(new THREE.BoxGeometry(0.075, 0.015, 0.2), MAT.leather(0x6a4a2a), 0, -0.47, 0.04)));
    // Lange Haare
    hairCap(H.head, hair, { tilt: 0.3 });
    bangs(H.head, hair, 9, 1.9, 0.5, 0, 0.019);
    for (const s of [-1, 1]) H.head.add(strand([P(0.25 * PI, s * 1.15, 0.114), P(0.5 * PI, s * 1.3, 0.128), V3(s * 0.11, -0.05, 0.04), V3(s * 0.13, -0.3, 0.05), V3(s * 0.12, -0.45, 0.04)], 0.022, 0.003, hair, 6, 18));
    backHair(H.head, hair, 11, (phi, i) => [V3(Math.sin(phi) * 0.15, -0.1, Math.cos(phi) * 0.12 - 0.04), V3(Math.sin(phi) * 0.16, -0.4, Math.cos(phi) * 0.1 - 0.08), V3(Math.sin(phi) * 0.14, -0.62 - (i % 3) * 0.03, Math.cos(phi) * 0.06 - 0.1)], 0.035);
    // Haarband
    for (const s of [-1, 1]) { const rb = mesh(new THREE.SphereGeometry(0.035, 12, 8).scale(1.4, 0.6, 0.4), red, s * 0.03, 0.14, -0.15); rb.rotation.z = s * 0.5; H.head.add(rb); }
    // Ofuda-Fächer
    const w = new THREE.Group();
    for (let i = 0; i < 3; i++) { const o = mesh(new THREE.PlaneGeometry(0.06, 0.16), new THREE.MeshStandardMaterial({ color: 0xf8f0d8, side: THREE.DoubleSide, emissive: 0x302010 }), (i - 1) * 0.03, -0.08, 0.02 + i * 0.004); o.rotation.z = (i - 1) * 0.3; w.add(o); }
    H.rig.hands[1].add(w); gripHand(H.rig.hands[1]); H.rig.weapon = w;
  }
  H.root.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  H.root.userData.rig = H.rig; H.root.userData.kind = 'hero';
  return H.root;
}

// ---------- Gegner ----------
const ghoulFace = () => faceTexture('ghoul', 0x7d8a6a, (g, cx) => {
  g.fillStyle = 'rgba(40,50,30,.5)'; for (let i = 0; i < 30; i++) { g.beginPath(); g.arc(cx + (Math.random() - .5) * 200, 200 + Math.random() * 200, 4 + Math.random() * 14, 0, 7); g.fill(); }
  for (const s of [-1, 1]) { g.fillStyle = '#100808'; g.beginPath(); g.ellipse(cx + s * 30, 282, 20, 14, 0, 0, 7); g.fill(); g.fillStyle = '#ff2030'; g.beginPath(); g.arc(cx + s * 30, 284, 5, 0, 7); g.fill(); }
  g.fillStyle = '#1a0606'; g.beginPath(); g.ellipse(cx, 345, 28, 16, 0, 0, 7); g.fill();
  g.fillStyle = '#d8d0b0'; for (let i = -3; i <= 3; i++) g.fillRect(cx + i * 7 - 2, 332, 4, 8 + Math.random() * 6);
});
const nurseFace = () => faceTexture('nurse', 0xece6da, (g, cx) => {
  g.strokeStyle = 'rgba(150,130,110,.8)'; g.lineWidth = 3; for (let y = 120; y < 470; y += 16) { g.beginPath(); g.moveTo(0, y + Math.random() * 6); g.lineTo(1024, y + Math.random() * 6); g.stroke(); }
  g.fillStyle = 'rgba(120,0,0,.65)'; g.beginPath(); g.ellipse(cx + 10, 300, 22, 40, 0.2, 0, 7); g.fill();
});
const bossFace = () => faceTexture('boss', 0xd9c8b0, (g, cx) => {
  for (const s of [-1, 1]) { g.strokeStyle = '#111'; g.lineWidth = 5; g.beginPath(); g.arc(cx + s * 30, 282, 20, 0, 7); g.stroke(); g.fillStyle = '#300'; g.beginPath(); g.arc(cx + s * 30, 282, 15, 0, 7); g.fill(); g.fillStyle = '#ff2030'; g.beginPath(); g.arc(cx + s * 30, 282, 5, 0, 7); g.fill(); }
  g.beginPath(); g.moveTo(cx - 10, 282); g.lineTo(cx + 10, 282); g.stroke();
  g.fillStyle = '#1a0606'; g.beginPath(); g.moveTo(cx - 60, 340); g.quadraticCurveTo(cx, 380, cx + 60, 340); g.quadraticCurveTo(cx, 355, cx - 60, 340); g.fill();
  g.strokeStyle = 'rgba(90,30,30,.6)'; g.lineWidth = 2; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(cx - 80 + Math.random() * 160, 200); g.lineTo(cx - 80 + Math.random() * 160, 420); g.stroke(); }
});
function glowEyes(parent, y, z, spread, size = 0.012) {
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), MAT.glow(0xff2030)); e.position.set(s * spread, y, z); parent.add(e); }
  const l = new THREE.PointLight(0xff2030, 0.6, 1.5, 2); l.position.set(0, y, z + 0.05); parent.add(l);
}
function rags(g, color, top, bottom, rOut) {
  return mesh(deform(lathe([[top[0], top[1]], [rOut * 0.8, (top[1] + bottom) / 2], [rOut, bottom]], 40, 10), v => {
    const a = Math.atan2(v.z, v.x); if (v.y < bottom + 0.15) v.y += Math.abs(Math.sin(a * 7) * Math.sin(a * 3)) * 0.12; v.x *= 1 + Math.sin(a * 9) * 0.04;
  }), MAT.cloth(color, { side: THREE.DoubleSide }));
}

export function buildEnemyModel(model) {
  let root, rig;
  if (model === 'ghul') {
    const skin = 0x7d8a6a;
    const H = buildHumanoid({ female: false, scale: 1.0, skin, faceTex: ghoulFace(), torsoMat: MAT.cloth(0x9fa3a0) });
    root = H.root; rig = H.rig;
    H.torso.rotation.x = 0.45; H.head.rotation.x = -0.35; H.body.position.y = -0.05;
    H.hips.add(rags(H.hips, 0x8f938e, [0.16, 0.05], -0.45, 0.25));
    rig.arms.forEach(a => a.scale.set(0.8, 1.35, 0.8)); rig.elbows.forEach(e => e.rotation.x = -0.3);
    rig.hands.forEach(h => h.children.forEach(c => c.scale && c.scale.multiplyScalar(1.3)));
    glowEyes(H.head, 0.1, 0.11, 0.032, 0.008);
    for (let i = 0; i < 6; i++) H.head.add(strand([P(0.1 * PI + i * 0.1, i, 0.11), P(0.6 * PI, i + 0.2, 0.13), V3(Math.sin(i) * 0.1, -0.1, Math.cos(i) * 0.1)], 0.006, 0.001, MAT.hair(0x2a2a20), 4, 8));
  } else if (model === 'schwester') {
    const H = buildHumanoid({ female: true, scale: 1.05, skin: 0xc7b9a8, faceTex: nurseFace(), torsoMat: MAT.cloth(0xd8d4c8), upperArmMat: MAT.cloth(0xd8d4c8) });
    root = H.root; rig = H.rig;
    const dress = deform(lathe([[0.15, 0.2], [0.16, 0.0], [0.2, -0.3], [0.26, -0.65], [0.27, -0.7]], 40, 12), v => { v.z *= 0.85; });
    H.hips.add(mesh(dress, MAT.cloth(0xd8d4c8, { side: THREE.DoubleSide })));
    for (let i = 0; i < 5; i++) { const b = mesh(new THREE.SphereGeometry(0.02 + Math.random() * 0.02, 10, 8).scale(1, 1.8, 0.12), new THREE.MeshPhysicalMaterial({ color: 0x5a0008, roughness: 0.15, clearcoat: 1 }), (Math.random() - 0.5) * 0.15, -0.1 - Math.random() * 0.3, 0.2 + i * 0.004); b.rotation.x = -0.12; H.hips.add(b); }
    const cap = mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.06, 20).scale(1.2, 1, 0.8), MAT.cloth(0xffffff), 0, 0.23, 0.02); cap.rotation.x = -0.4; H.head.add(cap);
    cap.add(mesh(new THREE.BoxGeometry(0.03, 0.01, 0.01), MAT.cloth(0x9b0000), 0, 0.01, 0.075));
    hairCap(H.head, MAT.hair(0x2a2018), { cover: 0.55, tilt: 0.6 });
    for (let i = 0; i < 9; i++) { const phi = PI * 0.6 + i / 8 * PI * 0.8; H.head.add(strand([P(0.3 * PI, phi, 0.115), P(0.6 * PI, phi, 0.13), V3(Math.sin(phi) * 0.13, -0.15, Math.cos(phi) * 0.1)], 0.02, 0.003, MAT.hair(0x2a2018), 5, 12)); }
    const syr = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 10), new THREE.MeshPhysicalMaterial({ color: 0xaaccdd, transmission: 0.5, roughness: 0.1 }), 0, -0.1, 0.04); syr.rotation.x = 1.3; rig.hands[1].add(syr); gripHand(rig.hands[1]);
    root.userData.head = H.head;
  } else if (model === 'puppe') {
    root = new THREE.Group(); rig = { arms: [], legs: [] };
    const porcelain = new THREE.MeshPhysicalMaterial({ color: 0xf2ede6, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1 });
    const dress = MAT.cloth(0x4a1430, { side: THREE.DoubleSide }), lace = MAT.cloth(0xe8e0d0, { side: THREE.DoubleSide });
    root.add(mesh(deform(lathe([[0.06, 0.62], [0.09, 0.55], [0.2, 0.35], [0.28, 0.08], [0.3, 0.02]], 48, 14), v => { const a = Math.atan2(v.z, v.x); const f = 1 + 0.05 * Math.sin(a * 12) * sstep(0.4, 0.05, v.y); v.x *= f; v.z *= f; }), dress));
    root.add(mesh(new THREE.TorusGeometry(0.29, 0.02, 6, 40).rotateX(PI / 2), lace, 0, 0.04, 0));
    root.add(mesh(lathe([[0, 0.55], [0.08, 0.57], [0.085, 0.7], [0.05, 0.76], [0, 0.78]], 24, 12), dress));
    const head = new THREE.Group(); head.position.y = 0.9; root.add(head);
    const skull = mesh(new THREE.SphereGeometry(0.13, 32, 24), porcelain); skull.scale.set(1, 1.05, 1); head.add(skull);
    for (const s of [-1, 1]) {
      const e = mesh(new THREE.SphereGeometry(0.035, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0, clearcoat: 1 }), s * 0.048, 0.0, 0.11); e.scale.z = 0.5; head.add(e);
      head.add(mesh(new THREE.SphereGeometry(0.012, 8, 6), MAT.glow(0xffffff), s * 0.052, 0.012, 0.128));
    }
    head.add(mesh(new THREE.BoxGeometry(0.004, 0.09, 0.004), MAT.glow(0x220000), 0.035, 0.04, 0.125)).children;
    const hairM = MAT.hair(0xd9b45a);
    head.add(mesh(new THREE.SphereGeometry(0.138, 28, 18, 0, PI * 2, 0, PI * 0.55), hairM, 0, 0.012, -0.01));
    for (let i = 0; i < 10; i++) { const phi = PI * 0.4 + i / 9 * PI * 1.2; const x = Math.sin(phi), z = Math.cos(phi); const pts = []; for (let k = 0; k < 8; k++) { const t = k / 7; pts.push(V3(x * (0.13 + Math.sin(t * 9) * 0.02), 0.05 - t * 0.35, z * (0.12 + Math.cos(t * 9) * 0.02))); } head.add(strand(pts, 0.025, 0.012, hairM, 6, 24)); }
    const bow = mesh(new THREE.SphereGeometry(0.05, 12, 8).scale(1.6, 0.7, 0.5), dress, 0.08, 0.12, -0.02); head.add(bow);
    for (const s of [-1, 1]) { const arm = new THREE.Group(); arm.position.set(0.09 * s, 0.7, 0); root.add(arm); arm.add(mesh(new THREE.CapsuleGeometry(0.022, 0.25, 4, 10), porcelain, 0, -0.14, 0)); arm.rotation.z = s * 0.35; rig.arms.push(arm); }
    root.userData.head = head;
  } else if (model === 'hund') {
    root = new THREE.Group(); rig = { arms: [], legs: [] };
    const fur = new THREE.MeshPhysicalMaterial({ color: 0x17121c, roughness: 0.6, sheen: 1, sheenColor: 0x6a2030 }), flesh = new THREE.MeshPhysicalMaterial({ color: 0x6a1f22, roughness: 0.25, clearcoat: 0.8 });
    const body = mesh(deform(new THREE.CapsuleGeometry(0.2, 0.55, 12, 24), v => { v.x *= 0.9; if (v.y > 0) { v.x *= 1.1; v.z *= 1.15; } }), fur, 0, 0.62, 0); body.rotation.x = PI / 2 - 0.12; root.add(body);
    for (let i = 0; i < 5; i++) { const r = mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 16, PI), flesh, 0, 0.66, 0.15 - i * 0.08); r.rotation.y = PI / 2; r.rotation.z = PI / 2; root.add(r); }
    const head = new THREE.Group(); head.position.set(0, 0.78, 0.48); root.add(head);
    head.add(mesh(deform(new THREE.SphereGeometry(0.13, 24, 16), v => { v.x *= 0.9; v.z *= 1.2; }), fur));
    head.add(mesh(deform(new THREE.CapsuleGeometry(0.06, 0.16, 8, 14), v => { v.x *= 1.1; }), flesh, 0, -0.04, 0.16).rotateX(PI / 2 - 0.2));
    for (let i = 0; i < 6; i++) head.add(mesh(new THREE.ConeGeometry(0.008, 0.035, 6), MAT.cloth(0xe8e0c0), (i - 2.5) * 0.018, -0.06, 0.24).rotateX(PI));
    for (const s of [-1, 1]) head.add(mesh(new THREE.ConeGeometry(0.035, 0.1, 10), fur, s * 0.07, 0.11, -0.02).rotateZ(-s * 0.3));
    glowEyes(head, 0.04, 0.12, 0.05, 0.014);
    for (const [x, z] of [[-0.12, 0.33], [0.12, 0.33], [-0.12, -0.3], [0.12, -0.3]]) {
      const leg = new THREE.Group(); leg.position.set(x, 0.58, z); root.add(leg);
      leg.add(mesh(limbGeo(0.3, 0.06, 0.055, 0.03, 0.3), fur));
      const low = new THREE.Group(); low.position.y = -0.3; low.rotation.x = z < 0 ? 0.4 : -0.2; leg.add(low);
      low.add(mesh(limbGeo(0.27, 0.03, 0.03, 0.025, 0.3), fur)); low.add(mesh(new THREE.SphereGeometry(0.035, 10, 8).scale(1, 0.5, 1.5), fur, 0, -0.28, 0.02));
      rig.legs.push(leg);
    }
    for (let i = 0; i < 6; i++) root.add(mesh(new THREE.ConeGeometry(0.02, 0.12, 8), flesh, 0, 0.85, 0.3 - i * 0.12).rotateX(-0.4));
    const tail = strand([[0, 0.66, -0.4], [0, 0.7, -0.55], [0, 0.6, -0.7]], 0.04, 0.005, fur, 8, 10); root.add(tail);
  } else if (model === 'boss') {
    const flesh = new THREE.MeshPhysicalMaterial({ color: 0x6e2a30, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.3, sheen: 0.6, sheenColor: 0xff4050 });
    const coat = MAT.cloth(0xcfcac0, { side: THREE.DoubleSide });
    const H = buildHumanoid({ female: false, scale: 1.25, skin: 0xd9c8b0, faceTex: bossFace(), torsoMat: coat, upperArmMat: coat, foreArmMat: coat });
    root = H.root; rig = H.rig;
    H.body.position.y = 0.42;
    rig.legs.forEach(l => l.visible = false);
    const mass = mesh(deform(new THREE.SphereGeometry(0.85, 48, 32), v => { const n = Math.sin(v.x * 9) * Math.cos(v.z * 7) * Math.sin(v.y * 8); v.multiplyScalar(1 + n * 0.08); v.y *= 0.9; }), flesh, 0, 0.95, 0); root.add(mass);
    root.add(mesh(deform(lathe([[0.25, 1.85], [0.45, 1.5], [0.85, 0.9], [1.0, 0.35], [1.05, 0.25]], 48, 16), v => { const a = Math.atan2(v.z, v.x); if (v.y < 0.6) v.y += Math.abs(Math.sin(a * 6)) * 0.15; if (v.z > 0) { v.z *= 0.5 + 0.5 * sstep(0.2, 0.6, Math.abs(v.x)); } }), coat));
    hairCap(H.head, MAT.hair(0x8a8a88), { cover: 0.5, tilt: 0.7 });
    glowEyes(H.head, 0.1, 0.115, 0.036, 0.006);
    rig.arms.forEach(a => { a.rotation.x = -0.6; });
    const extra = [];
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
      const arm = new THREE.Group(); arm.position.set(side * (0.55 + row * 0.2), 1.6 - row * 0.4, 0.1); root.add(arm);
      arm.add(mesh(limbGeo(0.6, 0.06, 0.05, 0.03, 0.3), flesh)); const el = new THREE.Group(); el.position.y = -0.6; arm.add(el);
      el.add(mesh(limbGeo(0.55, 0.035, 0.035, 0.02, 0.3), flesh)); el.add(mesh(new THREE.ConeGeometry(0.025, 0.28, 8), MAT.metal(0xe0e6ea), 0, -0.68, 0).rotateX(PI));
      arm.rotation.z = side * (1.0 + row * 0.35); arm.rotation.x = -0.4; el.rotation.x = -0.6; extra.push(arm);
    }
    const tendrils = [];
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * PI * 2, r = 0.8 + Math.random() * 0.2;
      const t = strand([[Math.cos(a) * 0.7, 0.4, Math.sin(a) * 0.7], [Math.cos(a) * r * 1.2, 0.15, Math.sin(a) * r * 1.2], [Math.cos(a + 0.3) * r * 1.6, 0.02, Math.sin(a + 0.3) * r * 1.6]], 0.06, 0.008, flesh, 8, 12, 1);
      root.add(t); tendrils.push(t);
    }
    for (let i = 0; i < 16; i++) { const a = Math.random() * PI * 2; root.add(strand([[Math.cos(a) * 0.5, 1.6, Math.sin(a) * 0.4], [Math.cos(a) * 1.2, 2.4 + Math.random(), Math.sin(a) * 1.0 - 0.5], [Math.cos(a) * 2.5, 3.5, -1.5]], 0.006, 0.006, MAT.glow(0xb01020), 4, 10, 1)); }
    rig.arms = rig.arms.concat(extra); rig.legs = tendrils;
  }
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  root.userData.rig = rig; root.userData.kind = 'enemy'; root.userData.model = model;
  return root;
}
