// Modelle für Puppe, Hund und die Anbauten des Endgegners (Fleischmasse, Zusatzarme, Tentakel)
import * as THREE from 'three';
const PI = Math.PI;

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

// ---------- Gegner ----------
function glowEyes(parent, y, z, spread, size = 0.012) {
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), MAT.glow(0xff2030)); e.position.set(s * spread, y, z); parent.add(e); }
  const l = new THREE.PointLight(0xff2030, 0.6, 1.5, 2); l.position.set(0, y, z + 0.05); parent.add(l);
}
export function buildEnemyModel(model) {
  let root, rig;
  if (model === 'puppe') {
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
  }
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  root.userData.rig = rig; root.userData.kind = 'enemy'; root.userData.model = model;
  return root;
}

// Fleischmasse, Mantel, Zusatzarme und Tentakel des Endgegners
export function bossExtras(root) {
  const flesh = new THREE.MeshPhysicalMaterial({ color: 0x6e2a30, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.3, sheen: 0.6, sheenColor: 0xff4050 });
  const coat = MAT.cloth(0xcfcac0, { side: THREE.DoubleSide });
  const mass = mesh(deform(new THREE.SphereGeometry(0.85, 48, 32), v => { const n = Math.sin(v.x * 9) * Math.cos(v.z * 7) * Math.sin(v.y * 8); v.multiplyScalar(1 + n * 0.08); v.y *= 0.9; }), flesh, 0, 0.95, 0); root.add(mass);
  root.add(mesh(deform(lathe([[0.25, 1.85], [0.45, 1.5], [0.85, 0.9], [1.0, 0.35], [1.05, 0.25]], 48, 16), v => { const a = Math.atan2(v.z, v.x); if (v.y < 0.6) v.y += Math.abs(Math.sin(a * 6)) * 0.15; if (v.z > 0) { v.z *= 0.5 + 0.5 * sstep(0.2, 0.6, Math.abs(v.x)); } }), coat));
  const extra = [];
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
    const arm = new THREE.Group(); arm.position.set(side * (0.45 + row * 0.18), 2.25 - row * 0.4, 0.05); root.add(arm);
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
  for (let i = 0; i < 16; i++) { const a = Math.random() * PI * 2; root.add(strand([[Math.cos(a) * 0.4, 2.2, Math.sin(a) * 0.3], [Math.cos(a) * 1.2, 2.8 + Math.random(), Math.sin(a) * 1.0 - 0.5], [Math.cos(a) * 2.5, 3.7, -1.5]], 0.006, 0.006, MAT.glow(0xb01020), 4, 10, 1)); }
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { extra, tendrils };
}
