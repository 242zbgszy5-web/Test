// Nahtlose Figuren: Signed-Distance-Modellierung (weiches Verschmelzen von Formen),
// Oberflächenerzeugung per Surface Nets und automatische Skelett-Gewichtung (Skinning).

// ---------- Primitive ----------
export function ellipsoid(c, r) {
  const [cx, cy, cz] = c, [rx, ry, rz] = r;
  return { bb: [cx - rx, cy - ry, cz - rz, cx + rx, cy + ry, cz + rz], d(x, y, z) {
    const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
    const k0 = Math.sqrt(px * px + py * py + pz * pz);
    const qx = px / rx, qy = py / ry, qz = pz / rz; const k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
    return k1 === 0 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
  } };
}
export function sphere(c, r) { const [cx, cy, cz] = c; return { bb: [cx - r, cy - r, cz - r, cx + r, cy + r, cz + r], d: (x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r }; }
// Kegel mit runden Enden (exakt, nach Inigo Quilez): Radius r1 bei a, r2 bei b
export function cone(a, b, r1, r2) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const R = Math.max(r1, r2);
  return { bb: [Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.min(a[2], b[2]) - R, Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, Math.max(a[2], b[2]) + R], d(x, y, z) {
    const pax = x - a[0], pay = y - a[1], paz = z - a[2];
    const yy = pax * bax + pay * bay + paz * baz, zz = yy - l2;
    const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy;
    const x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * l2, z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
  } };
}
// Kette aus Kegeln durch mehrere Punkte (für Haarsträhnen, Schals …)
export function chain(pts, r0, r1, k = 0.01) {
  const parts = []; const n = pts.length - 1;
  for (let i = 0; i < n; i++) parts.push(cone(pts[i], pts[i + 1], r0 + (r1 - r0) * (i / n), r0 + (r1 - r0) * ((i + 1) / n)));
  return union(parts, k);
}
export function torus(c, R, r, sz = 1) {
  const [cx, cy, cz] = c;
  return { bb: [cx - R - r, cy - r, cz - (R + r) * sz, cx + R + r, cy + r, cz + (R + r) * sz], d(x, y, z) { const qx = Math.hypot(x - cx, (z - cz) / sz) - R; return Math.hypot(qx, y - cy) - r; } };
}
// Senkrechter Kegelstumpf mit flachen Enden (Röcke): Mitte c, halbe Höhe h, unten rb, oben rt, Kantenrundung rr
export function cappedCone(c, h, rb, rt, rr = 0.006) {
  const [cx, cy, cz] = c, R = Math.max(rb, rt);
  return { bb: [cx - R, cy - h, cz - R, cx + R, cy + h, cz + R], d(x, y, z) {
    const qx = Math.hypot(x - cx, z - cz), qy = y - cy;
    const k1x = rt, k1y = h, k2x = rt - rb, k2y = 2 * h;
    const cax = qx - Math.min(qx, qy < 0 ? rb : rt), cay = Math.abs(qy) - h;
    const t = Math.max(0, Math.min(1, ((k1x - qx) * k2x + (k1y - qy) * k2y) / (k2x * k2x + k2y * k2y)));
    const cbx = qx - k1x + k2x * t, cby = qy - k1y + k2y * t;
    const sgn = (cbx < 0 && cay < 0) ? -1 : 1;
    return sgn * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby)) - rr;
  } };
}
// Form entlang einer Achse stauchen/strecken (0=x, 1=y, 2=z) um Zentrum c
export function squash(p, axis, s, c = 0) {
  const bb = p.bb.slice(); bb[axis] = c + (bb[axis] - c) * s; bb[axis + 3] = c + (bb[axis + 3] - c) * s;
  return { bb, d(x, y, z) { const q = [x, y, z]; q[axis] = (q[axis] - c) / s + c; return p.d(q[0], q[1], q[2]) * Math.min(1, s); } };
}
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export function union(list, k) {
  const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const p of list) for (let i = 0; i < 3; i++) { bb[i] = Math.min(bb[i], p.bb[i]); bb[i + 3] = Math.max(bb[i + 3], p.bb[i + 3]); }
  const n = list.length;
  return { bb, d(x, y, z) {
    let r = 1e9;
    for (let i = 0; i < n; i++) {
      const p = list[i], b = p.bb, m = k;
      // schneller Abstand zur Bounding-Box, um teure Auswertung zu sparen
      const ex = Math.max(b[0] - x, x - b[3], 0), ey = Math.max(b[1] - y, y - b[4], 0), ez = Math.max(b[2] - z, z - b[5], 0);
      const bd = Math.sqrt(ex * ex + ey * ey + ez * ez); if (bd > r + m) continue;
      r = smin(r, p.d(x, y, z), m);
    }
    return r;
  } };
}
export function subtract(a, b, k = 0.005) { return { bb: a.bb, d(x, y, z) { const da = a.d(x, y, z), db = -b.d(x, y, z); const h = Math.max(k - Math.abs(da - db), 0) / k; return Math.max(da, db) + h * h * k * 0.25; } }; }
export function modify(p, fn) { return { bb: p.bb, d: (x, y, z) => fn(p.d(x, y, z), x, y, z) }; }
export function clip(p, fn) { return { bb: p.bb, d: (x, y, z) => Math.max(p.d(x, y, z), fn(x, y, z)) }; }

// ---------- Surface Nets ----------
function sampleGrid(sdf, bb, h) {
  const ox = bb[0] - 2 * h, oy = bb[1] - 2 * h, oz = bb[2] - 2 * h;
  const nx = Math.ceil((bb[3] - bb[0]) / h) + 5, ny = Math.ceil((bb[4] - bb[1]) / h) + 5, nz = Math.ceil((bb[5] - bb[2]) / h) + 5;
  const f = new Float32Array(nx * ny * nz);
  // Grobraster: weit entfernte Bereiche nur interpolieren
  const C = 4, cx = Math.ceil((nx - 1) / C) + 1, cy = Math.ceil((ny - 1) / C) + 1, cz = Math.ceil((nz - 1) / C) + 1;
  const g = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) g[i + cx * (j + cy * k)] = sdf.d(ox + i * C * h, oy + j * C * h, oz + k * C * h);
  const T = C * h * 1.8;
  for (let k = 0; k < nz; k++) {
    const kc = Math.min(cz - 2, Math.floor(k / C)), tz = k / C - kc;
    for (let j = 0; j < ny; j++) {
      const jc = Math.min(cy - 2, Math.floor(j / C)), ty = j / C - jc;
      for (let i = 0; i < nx; i++) {
        const ic = Math.min(cx - 2, Math.floor(i / C)), tx = i / C - ic;
        const b = ic + cx * (jc + cy * kc);
        const c000 = g[b], c100 = g[b + 1], c010 = g[b + cx], c110 = g[b + cx + 1];
        const c001 = g[b + cx * cy], c101 = g[b + cx * cy + 1], c011 = g[b + cx * cy + cx], c111 = g[b + cx * cy + cx + 1];
        const mn = Math.min(c000, c100, c010, c110, c001, c101, c011, c111), mx = Math.max(c000, c100, c010, c110, c001, c101, c011, c111);
        let v;
        if (mn > T || mx < -T) {
          const a = c000 + (c100 - c000) * tx, bq = c010 + (c110 - c010) * tx, c = c001 + (c101 - c001) * tx, d = c011 + (c111 - c011) * tx;
          const e = a + (bq - a) * ty, fq = c + (d - c) * ty; v = e + (fq - e) * tz;
        } else v = sdf.d(ox + i * h, oy + j * h, oz + k * h);
        f[i + nx * (j + ny * k)] = v;
      }
    }
  }
  return { f, nx, ny, nz, ox, oy, oz };
}

export function surfaceNets(sdf, h, bbOverride) {
  const { f, nx, ny, nz, ox, oy, oz } = sampleGrid(sdf, bbOverride || sdf.bb, h);
  const NX = nx - 1, NY = ny - 1;
  const cell = new Int32Array(NX * NY * (nz - 1)).fill(-1);
  const pos = [];
  const co = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const ed = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { const o = co[c]; v[c] = f[(i + o[0]) + nx * ((j + o[1]) + ny * (k + o[2]))]; if (v[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of ed) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]); const A = co[a], B = co[b];
      sx += A[0] + (B[0] - A[0]) * t; sy += A[1] + (B[1] - A[1]) * t; sz += A[2] + (B[2] - A[2]) * t; n++;
    }
    cell[i + NX * (j + NY * k)] = pos.length / 3;
    pos.push(ox + (i + sx / n) * h, oy + (j + sy / n) * h, oz + (k + sz / n) * h);
  }
  const C = (i, j, k) => cell[i + NX * (j + NY * k)];
  const idx = [];
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = f[i + nx * (j + ny * k)], b = f[i + 1 + nx * (j + ny * k)]; if ((a < 0) === (b < 0)) continue;
    quad(C(i, j - 1, k - 1), C(i, j, k - 1), C(i, j, k), C(i, j - 1, k), a < 0);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = f[i + nx * (j + ny * k)], b = f[i + nx * (j + 1 + ny * k)]; if ((a < 0) === (b < 0)) continue;
    quad(C(i - 1, j, k - 1), C(i - 1, j, k), C(i, j, k), C(i, j, k - 1), a < 0);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = f[i + nx * (j + ny * k)], b = f[i + nx * (j + ny * (k + 1))]; if ((a < 0) === (b < 0)) continue;
    quad(C(i - 1, j - 1, k), C(i, j - 1, k), C(i, j, k), C(i - 1, j, k), a < 0);
  }
  return { pos: new Float32Array(pos), idx };
}

/**
 * Baut eine Geometrie aus Gruppen: [{ sdf, color, k?, uv?: fn(x,y,z)->[u,v], bones?: fn(x,y,z)->[[boneIndex, w],...] }]
 * Gesamtform = weiche Vereinigung aller Gruppen (Übergang crossK), Farbe/UV/Bones von der nächsten Gruppe.
 */
export function buildMesh(groups, h, crossK, skin) {
  const all = union(groups.map(g => g.sdf), crossK);
  const { pos, idx } = surfaceNets(all, h);
  const n = pos.length / 3;
  const nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const e = h * 0.5, c = [0, 0, 0], c2 = [0, 0, 0];
  const hex = (v, o) => { o[0] = ((v >> 16) & 255) / 255; o[1] = ((v >> 8) & 255) / 255; o[2] = (v & 255) / 255; };
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const gx = all.d(x + e, y, z) - all.d(x - e, y, z), gy = all.d(x, y + e, z) - all.d(x, y - e, z), gz = all.d(x, y, z + e) - all.d(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1; nor[i * 3] = gx / l; nor[i * 3 + 1] = gy / l; nor[i * 3 + 2] = gz / l;
    let best = 0, bd = 1e9, second = -1, sd = 1e9;
    for (let g = 0; g < groups.length; g++) { const d = groups[g].sdf.d(x, y, z) - (groups[g].bias || 0); if (d < bd) { second = best; sd = bd; bd = d; best = g; } else if (d < sd) { sd = d; second = g; } }
    const G = groups[best];
    hex(G.color, c);
    // weicher Farbübergang an Kleidungskanten
    if (second >= 0 && sd - bd < 0.004 && !G.uv && !groups[second].uv) { const t = 0.5 + 0.5 * (sd - bd) / 0.004; hex(groups[second].color, c2); for (let q = 0; q < 3; q++) c[q] += (c2[q] - c[q]) * (1 - t); }
    // sRGB -> linear (wie THREE.Color.set)
    for (let q = 0; q < 3; q++) col[i * 3 + q] = c[q] < 0.04045 ? c[q] * 0.0773993808 : Math.pow(c[q] * 0.9478672986 + 0.0521327014, 2.4);
    const [u, vv] = G.uv ? G.uv(x, y, z) : [0.985, 0.985]; uv[i * 2] = u; uv[i * 2 + 1] = vv;
    if (skin) {
      const ws = (G.bones || skin)(x, y, z);
      ws.sort((a, b) => b[1] - a[1]); let s = 0;
      for (let q = 0; q < 4; q++) { if (ws[q]) { si[i * 4 + q] = ws[q][0]; sw[i * 4 + q] = ws[q][1]; s += ws[q][1]; } }
      for (let q = 0; q < 4; q++) sw[i * 4 + q] /= s || 1;
    }
  }
  // Dreiecksorientierung am Gradienten ausrichten
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], cc = idx[t + 2];
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[cc * 3] - pos[a * 3], vy = pos[cc * 3 + 1] - pos[a * 3 + 1], vz = pos[cc * 3 + 2] - pos[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const dn = fx * (nor[a * 3] + nor[b * 3] + nor[cc * 3]) + fy * (nor[a * 3 + 1] + nor[b * 3 + 1] + nor[cc * 3 + 1]) + fz * (nor[a * 3 + 2] + nor[b * 3 + 2] + nor[cc * 3 + 2]);
    if (dn < 0) { idx[t + 1] = cc; idx[t + 2] = b; }
  }
  const index = pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
  return { pos, nor, col, uv, si: skin ? si : null, sw: skin ? sw : null, index };
}

// Abstand Punkt–Strecke
export function segDist(x, y, z, a, b) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t);
}
