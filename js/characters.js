// Nahtlose, geskinnte Figuren: Geometrie aus char-design.js (im Web Worker berechnet), hier Skelett, Material und Gesicht
import * as THREE from 'three';
import { design, boneDefs, computeGeometry, PX, PY } from './char-design.js';
import { PARTY_DEFS } from './data.js';

const PI = Math.PI;
export const MODEL_VERSION = 'sk-1';
export const MODEL_IDS = ['rin', 'kaito', 'yuki', 'ghul', 'schwester', 'boss'];

function makeSkeleton(J, defs) {
  const bones = {}, list = [];
  const root = new THREE.Bone(); root.name = 'root'; bones.root = root;
  for (const d of defs) {
    const b = new THREE.Bone(); b.name = d.n; const pa = J[d.p] || [0, 0, 0];
    b.position.set(d.a[0] - pa[0], d.a[1] - pa[1], d.a[2] - pa[2]); bones[d.p].add(b); bones[d.n] = b; list.push(b);
  }
  root.updateMatrixWorld(true);
  return { root, bones, skeleton: new THREE.Skeleton(list) };
}

const texCache = {};
function faceTex(key, skin, hc, draw) {
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#' + new THREE.Color(skin).getHexString(); g.fillRect(0, 0, 512, 512);
  g.fillStyle = '#fff'; g.fillRect(486, 486, 26, 26); // weißes Feld für Kleidung/Haar
  draw(g, x => PX(x), y => PY(y, hc));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; texCache[key] = t; return t;
}

function toGeometry(r) {
  if (!r) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(r.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(r.col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(r.uv, 2));
  if (r.si) { g.setAttribute('skinIndex', new THREE.BufferAttribute(r.si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(r.sw, 4)); }
  g.setIndex(new THREE.BufferAttribute(r.index, 1));
  g.computeBoundingSphere();
  return g;
}

// ---------- Vorberechnung: Web Worker + IndexedDB-Cache ----------
const raw = {};
function idb() {
  return new Promise(res => {
    try { const rq = indexedDB.open('shiroi-kage-models', 1); rq.onupgradeneeded = () => rq.result.createObjectStore('m'); rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null); } catch (e) { res(null); }
  });
}
function idbGet(db, k) { return new Promise(res => { try { const r = db.transaction('m').objectStore('m').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } }); }
function idbPut(db, k, v) { try { db.transaction('m', 'readwrite').objectStore('m').put(v, k); } catch (e) { } }

export async function preloadCharacters(onProgress = () => { }) {
  const db = await idb(); let done = 0; const total = MODEL_IDS.length;
  const todo = [];
  for (const id of MODEL_IDS) {
    const hit = db && await idbGet(db, MODEL_VERSION + ':' + id);
    if (hit) { raw[id] = hit; onProgress(++done, total); } else todo.push(id);
  }
  if (!todo.length) return;
  const compute = id => new Promise(resolve => {
    let w;
    try { w = new Worker(new URL('./model-worker.js', import.meta.url), { type: 'module' }); } catch (e) { w = null; }
    const fallback = () => { raw[id] = computeGeometry(id, PARTY_DEFS[id]); resolve(); };
    if (!w) return setTimeout(fallback, 0);
    const timer = setTimeout(() => { w.terminate(); fallback(); }, 30000);
    w.onmessage = e => { clearTimeout(timer); w.terminate(); raw[id] = e.data; resolve(); };
    w.onerror = () => { clearTimeout(timer); w.terminate(); fallback(); };
    w.postMessage({ id });
  });
  const queue = todo.slice(); const lanes = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (queue.length) { const id = queue.shift(); await compute(id); if (db && raw[id]) idbPut(db, MODEL_VERSION + ':' + id, raw[id]); onProgress(++done, total); }
  }));
}

const cache = {};
function compile(id, def) {
  if (cache[id]) return cache[id];
  const D = design(id, def); if (!D) return null;
  const r = raw[id] || computeGeometry(id, def);
  const defs = boneDefs(D.J, D.tail);
  const tex = faceTex(id, D.faceColor || (def ? def.skin : 0xd9c8b0), D.J.hc, D.face);
  return cache[id] = { D, defs, body: toGeometry(r.body), hair: toGeometry(r.hair), tex };
}
export function buildCharacter(id, def) {
  const C = compile(id, def); if (!C) return null;
  const { D, defs } = C;
  const { root: rootBone, bones, skeleton } = makeSkeleton(D.J, defs);
  const group = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({ map: C.tex, vertexColors: true, roughness: 0.72, sheen: 0.35, sheenColor: 0xffd8d0, sheenRoughness: 0.6 });
  const body = new THREE.SkinnedMesh(C.body, mat); body.add(rootBone); body.bind(skeleton); body.castShadow = true; body.receiveShadow = true; body.frustumCulled = false;
  group.add(body);
  if (C.hair) {
    const hm = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.35, sheen: 0.8, sheenColor: 0xffffff, sheenRoughness: 0.3 });
    const hair = new THREE.SkinnedMesh(C.hair, hm); hair.bind(skeleton); hair.castShadow = true; hair.frustumCulled = false; group.add(hair);
  }
  const rig = {
    bones, hips: bones.hips, hipsY: D.J.hips[1], torso: bones.spine, head: bones.head,
    legs: [bones.upperLegR, bones.upperLegL], knees: [bones.lowerLegR, bones.lowerLegL],
    arms: [bones.upperArmR, bones.upperArmL], elbows: [bones.lowerArmR, bones.lowerArmL], hands: [bones.handR, bones.handL],
  };
  if (bones.tail1) group.userData.tail = bones.tail1;
  // Waffen
  const metal = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 0.9 });
  const w = new THREE.Group();
  if (D.weapon === 'katana') {
    w.add(new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.8, 0.026).translate(0, -0.46, 0.004), metal(0xe6ecf2)));
    w.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 16).translate(0, -0.06, 0), metal(0xb08a2a)));
    w.add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.2, 10).translate(0, 0.04, 0), new THREE.MeshStandardMaterial({ color: 0x2a0e12, roughness: 0.5 })));
    w.position.set(0, -0.06, 0.02); w.rotation.x = 1.0;
  } else if (D.weapon === 'pistol') {
    w.add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.17).translate(0, 0, 0.06), metal(0x26262a)));
    w.add(new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.09, 0.04).translate(0, -0.04, -0.01).rotateX(0.25), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 })));
    w.position.set(0, -0.07, 0.02);
  } else if (D.weapon === 'ofuda') {
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.16), new THREE.MeshStandardMaterial({ color: 0xf8f0d8, side: THREE.DoubleSide, emissive: 0x302010 })); o.position.set(0.0, -0.1, 0.03 + i * 0.004); o.rotation.set(0, PI / 2, (i - 1) * 0.3); w.add(o); }
  } else if (D.weapon === 'syringe') {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 10), new THREE.MeshPhysicalMaterial({ color: 0xaaccdd, roughness: 0.1, transmission: 0.4 })); s.rotation.x = 1.3; s.position.set(0, -0.08, 0.05); w.add(s);
  }
  w.traverse(m => { if (m.isMesh) m.castShadow = true; });
  bones.handL.add(w); rig.weapon = w;
  if (D.glowEyes) {
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2030 })); e.position.set(s * 0.036, D.J.hc - D.J.head[1] - 0.004, 0.092); bones.head.add(e); }
    const l = new THREE.PointLight(0xff2030, 0.5, 1.2, 2); l.position.set(0, 0.11, 0.15); bones.head.add(l);
  }
  if (D.pose) D.pose(rig);
  group.userData.rig = rig; group.userData.kind = 'hero';
  return group;
}
