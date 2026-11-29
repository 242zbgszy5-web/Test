// Figuren-Design: Skelett, Körperformen, Kleidung, Frisuren (ohne three.js – läuft auch im Web Worker)
import { ellipsoid, sphere, cone, chain, torus, union, subtract, modify, clip, buildMesh, segDist, cappedCone, squash } from './sdf.js';

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const PI = Math.PI;
function scaleZ(p, s, cz = 0) { return { bb: [p.bb[0], p.bb[1], cz + (p.bb[2] - cz) * s, p.bb[3], p.bb[4], cz + (p.bb[5] - cz) * s], d: (x, y, z) => p.d(x, y, (z - cz) / s + cz) * Math.min(1, s) }; }
function grow(p, t) { return { bb: [p.bb[0] - t, p.bb[1] - t, p.bb[2] - t, p.bb[3] + t, p.bb[4] + t, p.bb[5] + t], d: (x, y, z) => p.d(x, y, z) - t }; }

// ---------- Skelett ----------
function joints(o) {
  const F = o.female, H = o.height || (F ? 1 : 1.04), sh = F ? 0.148 : 0.18, al = o.armLen || 1;
  const J = { root: [0, 0, 0], hips: [0, 0.93 * H, 0], spine: [0, 1.05 * H, 0], chest: [0, 1.2 * H, 0], neck: [0, 1.375 * H, -0.005], head: [0, 1.465 * H, 0], headEnd: [0, 1.7 * H, 0] };
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'R' : 'L';
    J['shoulder' + k] = [s * 0.05, 1.355 * H, -0.01];
    J['upperArm' + k] = [s * sh, 1.338 * H, -0.012];
    J['lowerArm' + k] = [s * (sh + 0.05), (1.34 - 0.27 * al) * H, -0.018];
    J['hand' + k] = [s * (sh + 0.088), (1.34 - 0.51 * al) * H, -0.005];
    J['handEnd' + k] = [s * (sh + 0.1), (1.34 - 0.61 * al) * H, 0.005];
    J['upperLeg' + k] = [s * (F ? 0.088 : 0.092), 0.905 * H, 0];
    J['lowerLeg' + k] = [s * (F ? 0.092 : 0.098), 0.5 * H, 0.008];
    J['foot' + k] = [s * (F ? 0.098 : 0.104), 0.085, -0.012];
    J['toe' + k] = [s * (F ? 0.1 : 0.108), 0.025, 0.12];
  }
  J.hc = J.head[1] + 0.118; // Kopfmitte
  return J;
}
const BONES = [
  ['hips', 'root', 'spine', 0], ['spine', 'hips', 'chest', 0], ['chest', 'spine', 'neck', 0], ['neck', 'chest', 'head', 0], ['head', 'neck', 'headEnd', 0],
  ['shoulderR', 'chest', 'upperArmR', -1], ['upperArmR', 'shoulderR', 'lowerArmR', -1], ['lowerArmR', 'upperArmR', 'handR', -1], ['handR', 'lowerArmR', 'handEndR', -1],
  ['shoulderL', 'chest', 'upperArmL', 1], ['upperArmL', 'shoulderL', 'lowerArmL', 1], ['lowerArmL', 'upperArmL', 'handL', 1], ['handL', 'lowerArmL', 'handEndL', 1],
  ['upperLegR', 'hips', 'lowerLegR', -1], ['lowerLegR', 'upperLegR', 'footR', -1], ['footR', 'lowerLegR', 'toeR', -1],
  ['upperLegL', 'hips', 'lowerLegL', 1], ['lowerLegL', 'upperLegL', 'footL', 1], ['footL', 'lowerLegL', 'toeL', 1],
];
export function boneDefs(J, tail) {
  const defs = BONES.map(([n, p, e, s]) => ({ n, p, a: J[n], b: J[e], s }));
  if (tail) { J.tail1 = tail[0]; J.tail2 = tail[1]; J.tailEnd = tail[2]; defs.push({ n: 'tail1', p: 'head', a: tail[0], b: tail[1], s: 0, tail: true }, { n: 'tail2', p: 'tail1', a: tail[1], b: tail[2], s: 0, tail: true }); }
  return defs;
}
export function autoWeights(defs, filter) {
  const cand = defs.map((d, i) => ({ ...d, i })).filter(d => !d.tail && (!filter || filter(d)));
  return (x, y, z) => {
    const out = [];
    for (const d of cand) {
      if (d.s && x * d.s < -0.012) continue;
      if (d.s && /Arm|hand|shoulder/.test(d.n) && Math.abs(x) < 0.085) continue;
      const dist = segDist(x, y, z, d.a, d.b);
      out.push([d.i, 1 / Math.pow(dist + 0.012, 4)]);
    }
    out.sort((a, b) => b[1] - a[1]); return out.slice(0, 4);
  };
}
export const idxOf = (defs, n) => defs.findIndex(d => d.n === n);

// ---------- Körper ----------
function bodyParts(J, o) {
  const F = o.female, L = o.limb || 1, P = [];
  P.push(ellipsoid([0, J.hips[1] - 0.005, -0.005], F ? [0.152, 0.11, 0.105] : [0.138, 0.1, 0.098]));
  P.push(ellipsoid([0, J.spine[1] + 0.01, 0], F ? [0.112, 0.1, 0.082] : [0.14, 0.115, 0.09]));
  P.push(ellipsoid([0, J.chest[1] + 0.05, -0.008], F ? [0.132, 0.13, 0.092] : [0.165, 0.14, 0.094]));
  if (F) for (const s of [-1, 1]) P.push(sphere([s * 0.05, J.chest[1] + 0.035, 0.052], 0.052));
  else P.push(ellipsoid([0, J.chest[1] + 0.085, 0.02], [0.13, 0.055, 0.07]));
  P.push(cone(add3(J.neck, [0, -0.03, 0]), add3(J.head, [0, 0.05, 0.005]), F ? 0.045 : 0.054, F ? 0.039 : 0.047));
  for (const k of ['R', 'L']) {
    const s = k === 'R' ? -1 : 1;
    P.push(cone(add3(J['shoulder' + k], [0, 0.005, -0.005]), J['upperArm' + k], 0.042 * L, (F ? 0.045 : 0.055) * L));
    P.push(cone(J['upperArm' + k], J['lowerArm' + k], (F ? 0.044 : 0.052) * L, (F ? 0.033 : 0.04) * L));
    P.push(cone(J['lowerArm' + k], J['hand' + k], (F ? 0.034 : 0.04) * L, (F ? 0.023 : 0.027) * L));
    P.push(ellipsoid(add3(lerp3(J['hand' + k], J['handEnd' + k], 0.35), [0, 0, 0.006]), [0.017 * L, 0.048, (F ? 0.03 : 0.035)]));
    P.push(ellipsoid(add3(J['hand' + k], [-s * 0.012, -0.035, 0.026]), [0.011, 0.03, 0.012])); // Daumen
    P.push(cone(add3(J['upperLeg' + k], [s * 0.01, 0.02, 0]), J['lowerLeg' + k], (F ? 0.084 : 0.09) * L, (F ? 0.05 : 0.056) * L));
    P.push(cone(J['lowerLeg' + k], J['foot' + k], (F ? 0.05 : 0.056) * L, (F ? 0.032 : 0.036) * L));
    P.push(ellipsoid(add3(lerp3(J['lowerLeg' + k], J['foot' + k], 0.28), [0, 0, -0.014]), [0.046 * L, 0.11, 0.05 * L]));
    P.push(cone(add3(J['foot' + k], [0, -0.02, -0.02]), J['toe' + k], 0.04, 0.03));
  }
  return P;
}
function headParts(J, o) {
  const F = o.female, hc = J.hc, P = [];
  P.push(ellipsoid([0, hc + 0.012, -0.01], [0.088, 0.1, 0.097]));
  P.push(ellipsoid([0, hc - 0.012, 0.018], [F ? 0.078 : 0.082, 0.093, 0.083]));
  P.push(cone([0, hc - 0.03, 0.018], [0, hc - 0.095, 0.036], F ? 0.058 : 0.064, F ? 0.018 : 0.026));
  for (const s of [-1, 1]) {
    P.push(ellipsoid([s * 0.04, hc - 0.04, 0.045], [0.034, 0.036, 0.032]));
    P.push(ellipsoid([s * 0.083, hc - 0.008, -0.01], [0.011, 0.024, 0.016]));
  }
  P.push(cone([0, hc - 0.018, 0.088], [0, hc - 0.047, 0.1], 0.004, 0.0075));
  P.push(ellipsoid([0, hc - 0.062, 0.048], [0.042, 0.04, 0.05])); // Mundpartie (senkrecht statt fliehend)
  P.push(ellipsoid([0, hc - 0.09, 0.04], [0.03, 0.022, 0.035])); // Kinn
  return union(P, 0.03);
}
// Gesichtsprojektion
const FW = 0.22, FH = 0.25;
function faceUV(hc) { return (x, y, z) => z < -0.02 ? [0.975, 0.5] : [(x + FW / 2) / FW * 0.9, (y - (hc - 0.13)) / FH * 0.9]; }
export const PX = x => (x + FW / 2) / FW * 0.9 * 512;
export const PY = (y, hc) => (1 - (y - (hc - 0.13)) / FH * 0.9) * 512;

function animeFace(g, X, Y, hc, o) {
  const ey = Y(hc - 0.006), sep = X(0.036) - X(0), ew = 33, eh = 25, cx = X(0);
  for (const s of [-1, 1]) {
    const x = cx + s * sep;
    g.save(); g.translate(x, ey);
    g.fillStyle = '#fdf8f6'; g.beginPath(); g.ellipse(0, 2, ew, eh * 0.78, 0, 0, 7); g.fill();
    const ir = g.createLinearGradient(0, -eh, 0, eh); ir.addColorStop(0, '#120c18'); ir.addColorStop(0.5, o.eye); ir.addColorStop(1, '#ffffffbb');
    g.fillStyle = ir; g.beginPath(); g.ellipse(-s * 2, 2, ew * 0.6, eh * 0.86, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = '#07050a'; g.beginPath(); g.ellipse(-s * 2, 3, ew * 0.24, eh * 0.4, 0, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-8, -8, 6.5, 5.5, -0.3, 0, 7); g.fill(); g.beginPath(); g.arc(7, 10, 2.8, 0, 7); g.fill();
    g.strokeStyle = '#160c12'; g.lineCap = 'round'; g.lineWidth = 7;
    g.beginPath(); g.ellipse(0, 4, ew * 1.06, eh * 0.98, 0, PI * 1.06, PI * 1.96); g.stroke();
    g.lineWidth = 4; g.beginPath(); g.moveTo(s * ew * 1.0, -6); g.lineTo(s * (ew + 10), -13); g.stroke();
    g.strokeStyle = 'rgba(90,40,40,.55)'; g.lineWidth = 2; g.beginPath(); g.ellipse(0, -2, ew * 0.85, eh * 0.95, 0, PI * 0.22, PI * 0.78); g.stroke();
    g.strokeStyle = 'rgba(100,50,50,.35)'; g.lineWidth = 2; g.beginPath(); g.ellipse(0, 1, ew * 1.05, eh * 1.3, 0, PI * 1.18, PI * 1.82); g.stroke();
    g.restore();
    g.strokeStyle = o.brow || '#2a1a18'; g.lineWidth = o.male ? 6 : 4; g.lineCap = 'round'; g.beginPath();
    const by = Y(hc + 0.026); g.moveTo(x - s * 24, by + 4); g.quadraticCurveTo(x + s * 4, by - 8, x + s * 36, by + 2); g.stroke();
  }
  g.strokeStyle = 'rgba(150,80,70,.4)'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx + 3, Y(hc - 0.03)); g.lineTo(cx + 6, Y(hc - 0.047)); g.stroke();
  const my = Y(hc - 0.072);
  g.strokeStyle = 'rgba(120,45,50,.8)'; g.lineWidth = 2.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx - 13, my); g.quadraticCurveTo(cx, my + 3, cx + 13, my); g.stroke();
  g.strokeStyle = 'rgba(200,110,115,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 7, my + 7); g.lineTo(cx + 7, my + 7); g.stroke();
  g.fillStyle = 'rgba(255,120,135,.17)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(cx + s * 70, Y(hc - 0.045), 26, 13, 0, 0, 7); g.fill(); }
}

// ---------- Charakterdefinitionen ----------
export function design(id, def) {
  if (id === 'rin') {
    const o = { female: true, height: 0.97 }; const J = joints(o); const hc = J.hc;
    const top = 0x6e1a28, skirtC = 0x2a2330, boot = 0x18141a, red = 0xe0566b;
    const B = bodyParts(J, o);
    const groups = [
      { name: 'skin', sdf: union(B, 0.035), color: def.skin },
      { name: 'face', sdf: headParts(J, o), color: 0xffffff, uv: faceUV(hc) },
      { name: 'top', sdf: union([grow(B[1], 0.007), grow(B[2], 0.008), grow(B[3], 0.007), grow(B[4], 0.007), ellipsoid([0, J.hips[1] + 0.06, -0.005], [0.122, 0.06, 0.092])], 0.03), color: top, bias: 0.003 },
      { name: 'skirt', sdf: modify(scaleZ(cappedCone([0, J.hips[1] - 0.06, 0], 0.13, 0.25, 0.122), 0.82), (d, x, y, z) => d - 0.006 * Math.sin(Math.atan2(z, x) * 18) * Math.max(0, Math.min(1, (J.hips[1] + 0.03 - y) / 0.15))), color: skirtC, bones: skirtBones },
      { name: 'belt', sdf: torus([0, J.hips[1] + 0.065, -0.004], 0.122, 0.011, 0.8), color: 0x3a2418 },
      { name: 'boots', sdf: union(['R', 'L'].flatMap(k => [cone(add3(J['lowerLeg' + k], [0, -0.06, 0]), J['foot' + k], 0.058, 0.04), cone(add3(J['foot' + k], [0, -0.02, -0.02]), J['toe' + k], 0.047, 0.037), torus(add3(J['lowerLeg' + k], [0, -0.06, -0.005]), 0.052, 0.009, 1)]), 0.02), color: boot },
      { name: 'gloves', sdf: union(['R', 'L'].map(k => cone(lerp3(J['lowerArm' + k], J['hand' + k], 0.45), add3(J['hand' + k], [0, -0.01, 0]), 0.037, 0.03)), 0.01), color: boot },
      { name: 'scarf', sdf: union([torus([0, J.neck[1] + 0.035, 0.003], 0.047, 0.022, 0.92), chain([[0.03, J.neck[1] + 0.03, -0.045], [0.06, J.neck[1] - 0.06, -0.1], [0.08, J.neck[1] - 0.2, -0.12]], 0.024, 0.02, 0.01)], 0.015), color: red },
    ];
    const tie = [0, hc + 0.065, -0.1];
    const hair = [
      { name: 'cap', sdf: hairCap(hc, { low: 0.1, thick: 0.011 }), color: def.hair },
      { name: 'layers', sdf: crownLayers(hc, 14, { r: 0.024 }), color: def.hair },
      { name: 'bangs', sdf: bangs(hc, 9, 0.078, 0.02, 0.06, 0.025), color: def.hair },
      { name: 'sides', sdf: union([-1, 1].map(s => squash(chain([[s * 0.075, hc + 0.07, 0.06], [s * 0.096, hc - 0.01, 0.068], [s * 0.094, hc - 0.1, 0.058], [s * 0.086, hc - 0.16, 0.05]], 0.03, 0.005), 0, 0.55, s * 0.092)), 0.01), color: def.hair },
      { name: 'tail', sdf: union([chain([tie, [0, hc + 0.04, -0.17], [0.005, hc - 0.07, -0.195], [0, hc - 0.22, -0.17], [-0.01, hc - 0.36, -0.13]], 0.042, 0.007, 0.02), chain([tie, [0.025, hc + 0.02, -0.17], [0.035, hc - 0.12, -0.18], [0.03, hc - 0.27, -0.14]], 0.026, 0.005, 0.02), chain([tie, [-0.025, hc + 0.02, -0.165], [-0.035, hc - 0.1, -0.17], [-0.03, hc - 0.25, -0.14]], 0.026, 0.005, 0.02)], 0.02), color: def.hair, tail: true },
      { name: 'tie', sdf: ellipsoid(tie, [0.034, 0.03, 0.02]), color: red },
    ];
    return { o, J, groups, hair, tail: [tie, [0, hc - 0.1, -0.19], [0, hc - 0.36, -0.13]], face: (g, X, Y) => animeFace(g, X, Y, hc, { eye: def.eye }), weapon: 'katana' };
  }
  if (id === 'kaito') {
    const o = { female: false, height: 1.04 }; const J = joints(o); const hc = J.hc;
    const jacket = 0x34465f, pants = 0x22252e, shoe = 0x2a2a30;
    const B = bodyParts(J, o);
    const armK = k => [cone(add3(J['shoulder' + k], [0, -0.005, 0]), J['upperArm' + k], 0.062, 0.07), cone(J['upperArm' + k], J['lowerArm' + k], 0.064, 0.054), cone(J['lowerArm' + k], add3(J['hand' + k], [0, 0.02, 0]), 0.052, 0.042)];
    const groups = [
      { name: 'skin', sdf: union(B, 0.035), color: def.skin },
      { name: 'face', sdf: headParts(J, o), color: 0xffffff, uv: faceUV(hc) },
      { name: 'jacket', sdf: union([squash(cone([0, J.hips[1] - 0.03, -0.006], [0, J.chest[1] + 0.07, -0.006], 0.155, 0.165), 2, 0.66, -0.006), grow(B[1], 0.014), grow(B[2], 0.016), grow(B[3], 0.014), clip(grow(B[0], 0.018), (x, y, z) => (J.hips[1] - 0.06) - y), ...armK('R'), ...armK('L'), cone([0, J.neck[1] - 0.03, -0.012], [0, J.neck[1] + 0.035, -0.014], 0.068, 0.06)], 0.03), color: jacket, bias: 0.004 },
      { name: 'cuffs', sdf: union(['R', 'L'].map(k => torus(add3(J['hand' + k], [0, 0.03, 0]), 0.045, 0.01, 1)), 0.01), color: 0x2a3850 },
      { name: 'zip', sdf: cone([0, J.neck[1] + 0.02, 0.05], [0, J.chest[1] + 0.1, 0.118], 0.0045, 0.0045), color: 0x8a8f96 },
      { name: 'pants', sdf: union([clip(grow(B[0], 0.008), (x, y, z) => y - (J.hips[1] - 0.02)), ...['R', 'L'].flatMap(k => [cone(add3(J['upperLeg' + k], [(k === 'R' ? -1 : 1) * 0.01, 0.03, 0]), J['lowerLeg' + k], 0.104, 0.068), cone(J['lowerLeg' + k], add3(J['foot' + k], [0, 0.03, 0]), 0.066, 0.05)])], 0.03), color: pants },
      { name: 'shoes', sdf: union(['R', 'L'].flatMap(k => [cone(add3(J['foot' + k], [0, -0.025, -0.025]), add3(J['toe' + k], [0, 0, 0.01]), 0.05, 0.04)]), 0.02), color: shoe },
      { name: 'soles', sdf: union(['R', 'L'].map(k => ellipsoid(add3(lerp3(J['foot' + k], J['toe' + k], 0.45), [0, -0.05, 0]), [0.05, 0.014, 0.125])), 0.01), color: 0xe8e8e2 },
      { name: 'band', sdf: cone(lerp3(J.upperArmR, J.lowerArmR, 0.35), lerp3(J.upperArmR, J.lowerArmR, 0.52), 0.074, 0.07), color: 0xf4f4f4 },
      { name: 'cross', sdf: ellipsoid(add3(lerp3(J.upperArmR, J.lowerArmR, 0.43), [-0.068, 0, 0.01]), [0.01, 0.02, 0.02]), color: 0xc81e1e },
    ];
    const spikes = [];
    for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2 + 0.25; if (Math.cos(a) > 0.55) continue; const sx = Math.sin(a), cz = Math.cos(a);
      spikes.push(chain([[sx * 0.03, hc + 0.122, cz * 0.03 - 0.01], [sx * 0.085, hc + 0.1, cz * 0.09 - 0.015], [sx * 0.118, hc + 0.05 + (i % 2) * 0.015, cz * 0.118 - 0.02], [sx * 0.13, hc + 0.035 + (i % 3) * 0.012, cz * 0.13 - 0.025]], 0.03, 0.004, 0.012)); }
    for (let i = 0; i < 6; i++) { const x = (i / 5 - 0.5) * 0.14; spikes.push(chain([[x, hc + 0.06, -0.09], [x * 1.25, hc - 0.02, -0.12], [x * 1.1, hc - 0.085, -0.105]], 0.03, 0.006, 0.012)); }
    const hair = [
      { name: 'cap', sdf: hairCap(hc, { thick: 0.018, low: 0.075 }), color: def.hair },
      { name: 'bangs', sdf: bangs(hc, 7, 0.085, 0.035, 0.03, 0.028, true), color: def.hair },
      { name: 'spikes', sdf: union(spikes, 0.012), color: def.hair },
      { name: 'sides', sdf: union([-1, 1].map(s => chain([[s * 0.08, hc + 0.06, 0.03], [s * 0.1, hc + 0.0, 0.03], [s * 0.095, hc - 0.045, 0.02]], 0.026, 0.006)), 0.01), color: def.hair },
    ];
    return { o, J, groups, hair, face: (g, X, Y) => animeFace(g, X, Y, hc, { eye: def.eye, male: true }), weapon: 'pistol' };
  }
  if (id === 'yuki') {
    const o = { female: true, height: 0.95 }; const J = joints(o); const hc = J.hc;
    const white = 0xf4f2ee, red = 0xa01e2c;
    const B = bodyParts(J, o);
    const sleeve = k => squash(cappedCone(add3(lerp3(J['upperArm' + k], J['lowerArm' + k], 0.75), [0, -0.03, -0.01]), 0.16, 0.11, 0.06, 0.012), 0, 0.7, J['lowerArm' + k][0]);
    const groups = [
      { name: 'skin', sdf: union(B, 0.035), color: def.skin },
      { name: 'face', sdf: headParts(J, o), color: 0xffffff, uv: faceUV(hc) },
      { name: 'kimono', sdf: union([grow(B[1], 0.012), grow(B[2], 0.013), grow(B[3], 0.012), grow(B[4], 0.012), ...['R', 'L'].map(k => cone(add3(J['shoulder' + k], [0, -0.005, 0]), J['upperArm' + k], 0.064, 0.064)), sleeve('R'), sleeve('L')], 0.03), color: white, bias: 0.003 },
      { name: 'collar', sdf: union([-1, 1].map(s => chain([[s * 0.048, J.neck[1] + 0.01, 0.03], [s * 0.035, J.chest[1] + 0.12, 0.085], [-s * 0.005, J.chest[1] + 0.03, 0.12]], 0.009, 0.008)), 0.005), color: red },
      { name: 'hakama', sdf: modify(scaleZ(cappedCone([0, (J.spine[1] + 0.06) / 2, 0], (J.spine[1] - 0.06) / 2, 0.27, 0.13), 0.8), (d, x, y, z) => d - 0.007 * Math.sin(Math.atan2(z, x) * 12) * Math.max(0, Math.min(1, (J.hips[1] - y) / 0.3))), color: red, bones: hakamaBones },
      { name: 'obi', sdf: torus([0, J.spine[1] - 0.005, -0.003], 0.125, 0.018, 0.8), color: red },
      { name: 'tabi', sdf: union(['R', 'L'].map(k => cone(add3(J['foot' + k], [0, -0.02, -0.02]), J['toe' + k], 0.044, 0.034)), 0.02), color: 0xfafafa },
      { name: 'zori', sdf: union(['R', 'L'].map(k => ellipsoid(add3(lerp3(J['foot' + k], J['toe' + k], 0.5), [0, -0.045, 0.0]), [0.045, 0.012, 0.12])), 0.01), color: 0x6a4a2a },
    ];
    const back = [];
    for (let i = 0; i < 9; i++) { const x = (i / 8 - 0.5) * 0.15; back.push(chain([[x * 0.7, hc + 0.09, -0.07], [x * 1.25, hc - 0.02, -0.125], [x * 1.45, hc - 0.25, -0.13], [x * 1.35, hc - 0.55, -0.115], [x * 1.25, hc - 0.68 - Math.abs(x) * 0.3, -0.1]], 0.036, 0.016, 0.012)); }
    const hair = [
      { name: 'cap', sdf: hairCap(hc, { low: 0.12, thick: 0.011 }), color: def.hair },
      { name: 'layers', sdf: crownLayers(hc, 16, { r: 0.025, len: 0.03 }), color: def.hair },
      { name: 'bangs', sdf: bangs(hc, 9, 0.078, 0.022, 0.0, 0.025), color: def.hair },
      { name: 'sides', sdf: union([-1, 1].map(s => squash(chain([[s * 0.075, hc + 0.07, 0.06], [s * 0.094, hc - 0.02, 0.066], [s * 0.098, hc - 0.15, 0.058], [s * 0.097, hc - 0.27, 0.056]], 0.028, 0.018), 0, 0.45, s * 0.095)), 0.01), color: def.hair },
      { name: 'back', sdf: squash(union(back, 0.014), 2, 0.6, -0.12), color: def.hair, long: true },
      { name: 'ribbon', sdf: union([-1, 1].map(s => ellipsoid([s * 0.04, hc + 0.035, -0.12], [0.04, 0.025, 0.015])), 0.01), color: red },
    ];
    return { o, J, groups, hair, face: (g, X, Y) => animeFace(g, X, Y, hc, { eye: def.eye, brow: '#9aa0b0' }), weapon: 'ofuda' };
  }
  return designEnemy(id);
}
function skirtBones(defs) { const h = idxOf(defs, 'hips'), lr = idxOf(defs, 'upperLegR'), ll = idxOf(defs, 'upperLegL'); return (x, y, z) => [[h, 0.72], [x < 0 ? lr : ll, 0.28]]; }
function hakamaBones(defs) {
  const h = idxOf(defs, 'hips'), sp = idxOf(defs, 'spine'), lr = idxOf(defs, 'upperLegR'), ll = idxOf(defs, 'upperLegL'), kr = idxOf(defs, 'lowerLegR'), kl = idxOf(defs, 'lowerLegL');
  return (x, y, z) => { if (y > 0.95) return [[sp, 0.5], [h, 0.5]]; const t = Math.max(0, Math.min(1, (0.95 - y) / 0.6)); const w = 0.45 * t; return [[h, 1 - w], [x < 0 ? lr : ll, w * 0.8], [x < 0 ? kr : kl, w * 0.2]]; };
}

// Haar-Grundform: Kappe um den Schädel, vorne fürs Gesicht ausgeschnitten
function hairCap(hc, o = {}) {
  const t = o.thick || 0.014;
  let cap = ellipsoid([0, hc + 0.014, -0.012], [0.088 + t, 0.1 + t, 0.097 + t]);
  cap = subtract(cap, ellipsoid([0, hc - 0.065, 0.12], [0.092, 0.115, 0.085]), 0.01);
  const low = o.low ?? 0.1;
  return clip(cap, (x, y, z) => (hc - low + Math.max(0, z) * 0.35) - y);
}
function bangs(hc, n, w, endY, sweep, r0, messy) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) - 0.5 : 0, x = t * 2 * w;
    const len = endY + (messy ? (i % 2) * 0.014 : -Math.abs(t) * 0.012) + (i % 3 === 1 ? -0.008 : 0);
    const zs = Math.cos(t * 2.0);
    list.push(chain([[x * 0.4, hc + 0.118, 0.02], [x * 0.92 + sweep * 0.3, hc + 0.085, 0.064 * zs], [x * 1.04 + sweep * 0.8, hc + 0.045, 0.093 * zs], [x * 1.08 + sweep, hc + len, 0.104 * zs - 0.003]], r0 * (1 - Math.abs(t) * 0.2) * 0.85, 0.003, 0.012));
  }
  return union(list, 0.012);
}
function crownLayers(hc, n, opts = {}) {
  const list = [], flick = opts.flick ?? 0.0, skipFront = opts.skipFront ?? 0.55, r = opts.r || 0.026, len = opts.len ?? 0.0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2 + 0.2; const sx = Math.sin(a), cz = Math.cos(a); if (cz > skipFront) continue;
    list.push(chain([[sx * 0.02, hc + 0.124, cz * 0.02 - 0.012], [sx * 0.07, hc + 0.112, cz * 0.075 - 0.014], [sx * 0.1, hc + 0.075, cz * 0.105 - 0.016], [sx * (0.112 + flick), hc + 0.03 - len + (i % 2) * 0.012, cz * (0.112 + flick) - 0.018]], r, 0.005, 0.01));
  }
  return union(list, 0.01);
}

// ---------- Gegner (humanoid) ----------
function designEnemy(id) {
  if (id === 'ghul') {
    const o = { female: false, height: 1.0, limb: 0.72, armLen: 1.3 }; const J = joints(o); const hc = J.hc;
    const B = bodyParts(J, o);
    return { o, J, groups: [
      { name: 'skin', sdf: union(B, 0.03), color: 0x7d8a6a },
      { name: 'face', sdf: headParts(J, o), color: 0xffffff, uv: faceUV(hc) },
      { name: 'rags', sdf: modify(union([grow(B[1], 0.014), grow(B[2], 0.014), clip(scaleZ(cappedCone([0, (J.spine[1] + J.hips[1] - 0.38) / 2, 0], (J.spine[1] - J.hips[1] + 0.38) / 2, 0.2, 0.13), 0.8), (x, y, z) => (J.hips[1] - 0.36 + Math.abs(Math.sin(Math.atan2(z, x) * 5)) * 0.14) - y)], 0.03), (d, x, y, z) => d + Math.sin(y * 60 + x * 20) * 0.0015), color: 0x8f938e, bias: 0.004 },
    ], hair: [], face: (g, X, Y) => {
      g.fillStyle = 'rgba(40,50,30,.5)'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(Math.random() * 480, Math.random() * 480, 4 + Math.random() * 14, 0, 7); g.fill(); }
      for (const s of [-1, 1]) { g.fillStyle = '#100808'; g.beginPath(); g.ellipse(X(s * 0.036), Y(hc - 0.006), 34, 26, 0, 0, 7); g.fill(); g.fillStyle = '#ff2030'; g.beginPath(); g.arc(X(s * 0.036), Y(hc - 0.004), 8, 0, 7); g.fill(); }
      g.fillStyle = '#1a0606'; g.beginPath(); g.ellipse(X(0), Y(hc - 0.075), 44, 26, 0, 0, 7); g.fill();
      g.fillStyle = '#d8d0b0'; for (let i = -4; i <= 4; i++) g.fillRect(X(0) + i * 9 - 3, Y(hc - 0.06), 6, 10 + Math.random() * 8);
    }, glowEyes: true, pose: rig => { rig.torso.rotation.x = 0.4; rig.bones.chest.rotation.x = 0.15; rig.head.rotation.x = -0.4; } };
  }
  if (id === 'schwester') {
    const o = { female: true, height: 1.04 }; const J = joints(o); const hc = J.hc;
    const B = bodyParts(J, o); const dress = 0xd8d4c8;
    return { o, J, groups: [
      { name: 'skin', sdf: union(B, 0.035), color: 0xc7b9a8 },
      { name: 'face', sdf: headParts(J, o), color: 0xffffff, uv: faceUV(hc) },
      { name: 'dress', sdf: union([grow(B[1], 0.01), grow(B[2], 0.011), grow(B[3], 0.01), grow(B[4], 0.01), ...['R', 'L'].map(k => cone(J['shoulder' + k], lerp3(J['upperArm' + k], J['lowerArm' + k], 0.5), 0.058, 0.05)), scaleZ(cappedCone([0, (J.spine[1] + 0.2) / 2, 0], (J.spine[1] - 0.2) / 2, 0.25, 0.125), 0.82)], 0.03), color: dress, bias: 0.003, bones: hakamaBones },
      { name: 'blood', sdf: union([ellipsoid([0.04, J.hips[1] - 0.1, 0.152], [0.05, 0.12, 0.012]), ellipsoid([0.02, J.hips[1] - 0.25, 0.17], [0.04, 0.08, 0.012]), ellipsoid([-0.05, J.chest[1] + 0.02, 0.09], [0.03, 0.05, 0.012])], 0.02), color: 0x5a0a10, bias: 0.004 },
    ], hair: [
      { name: 'cap', sdf: hairCap(hc, { back: 0.05 }), color: 0x2a2018 },
      { name: 'bun', sdf: sphere([0, hc + 0.03, -0.12], 0.045), color: 0x2a2018 },
      { name: 'nursecap', sdf: ellipsoid([0, hc + 0.105, 0.02], [0.075, 0.03, 0.06]), color: 0xffffff },
      { name: 'redcross', sdf: ellipsoid([0, hc + 0.11, 0.08], [0.012, 0.012, 0.006]), color: 0x9b0000 },
    ], face: (g, X, Y) => {
      g.strokeStyle = 'rgba(150,130,110,.85)'; g.lineWidth = 6; for (let y = 60; y < 480; y += 22) { g.beginPath(); g.moveTo(0, y + Math.random() * 8); g.lineTo(512, y + Math.random() * 8); g.stroke(); }
      g.fillStyle = 'rgba(120,0,0,.7)'; g.beginPath(); g.ellipse(X(0.01), Y(hc - 0.01), 30, 60, 0.2, 0, 7); g.fill();
    }, faceColor: 0xece6da, weapon: 'syringe' };
  }
  if (id === 'boss') {
    const o = { female: false, height: 1.04 }; const J = joints(o); const hc = J.hc;
    const B = bodyParts(J, o); const coat = 0xcfcac0;
    return { o, J, groups: [
      { name: 'skin', sdf: union(B, 0.035), color: 0xd9c8b0 },
      { name: 'face', sdf: headParts(J, o), color: 0xffffff, uv: faceUV(hc) },
      { name: 'coat', sdf: union([grow(B[1], 0.016), grow(B[2], 0.017), grow(B[3], 0.015), ...['R', 'L'].flatMap(k => [cone(J['shoulder' + k], J['upperArm' + k], 0.062, 0.07), cone(J['upperArm' + k], J['lowerArm' + k], 0.064, 0.054), cone(J['lowerArm' + k], add3(J['hand' + k], [0, 0.02, 0]), 0.052, 0.046)]), cone([0, J.neck[1] - 0.02, -0.006], [0, J.neck[1] + 0.05, -0.004], 0.07, 0.064)], 0.03), color: coat, bias: 0.004 },
      { name: 'blood', sdf: union([ellipsoid([0.05, J.chest[1] + 0.02, 0.12], [0.05, 0.09, 0.03]), ellipsoid([-0.08, J.spine[1], 0.1], [0.04, 0.06, 0.03])], 0.03), color: 0x5a0a10, bias: 0.006 },
    ], hair: [{ name: 'cap', sdf: hairCap(hc, { back: 0.02, thick: 0.006 }), color: 0x8a8a88 }], face: (g, X, Y) => {
      for (const s of [-1, 1]) { const x = X(s * 0.036), y = Y(hc - 0.006); g.strokeStyle = '#111'; g.lineWidth = 7; g.beginPath(); g.arc(x, y, 36, 0, 7); g.stroke(); g.fillStyle = '#300'; g.beginPath(); g.arc(x, y, 28, 0, 7); g.fill(); g.fillStyle = '#ff2030'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
      g.beginPath(); g.moveTo(X(-0.01), Y(hc - 0.006)); g.lineTo(X(0.01), Y(hc - 0.006)); g.stroke();
      g.fillStyle = '#1a0606'; g.beginPath(); g.moveTo(X(-0.06), Y(hc - 0.065)); g.quadraticCurveTo(X(0), Y(hc - 0.1), X(0.06), Y(hc - 0.065)); g.quadraticCurveTo(X(0), Y(hc - 0.08), X(-0.06), Y(hc - 0.065)); g.fill();
    }, glowEyes: true };
  }
  return null;
}

// ---------- Geometrie berechnen (rein numerisch) ----------
export function computeGeometry(id, def) {
  const D = design(id, def); if (!D) return null;
  const defs = boneDefs(D.J, D.tail);
  const autoW = autoWeights(defs);
  const groups = D.groups.map(g => ({ ...g, bones: g.bones ? g.bones(defs) : null }));
  const body = buildMesh(groups, 0.0085, 0.008, autoW);
  const headI = idxOf(defs, 'head'), chestI = idxOf(defs, 'chest'), neckI = idxOf(defs, 'neck'), t1 = idxOf(defs, 'tail1'), t2 = idxOf(defs, 'tail2');
  const neckY = D.J.neck[1];
  const hairW = (x, y, z) => {
    if (D.tail && z < -0.11 && y < D.J.hc + 0.05) { const a = D.tail[0], b = D.tail[1], c = D.tail[2]; const d1 = segDist(x, y, z, a, b), d2 = segDist(x, y, z, b, c); return [[t1, 1 / (d1 + 0.01) ** 3], [t2, 1 / (d2 + 0.01) ** 3], [headI, 0.3 / (Math.hypot(z - a[2], y - a[1]) + 0.01) ** 3]]; }
    if (y > neckY + 0.06) return [[headI, 1]];
    const t = Math.max(0, Math.min(1, (neckY + 0.06 - y) / 0.15)); return [[headI, 1 - t], [neckI, t * 0.3], [chestI, t * 0.7]];
  };
  const hair = D.hair.length ? buildMesh(D.hair.map(g => ({ ...g, bones: hairW })), 0.0055, 0.01, hairW) : null;
  return { body, hair };
}
