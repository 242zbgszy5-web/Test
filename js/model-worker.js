// Web Worker: berechnet die Figurengeometrie im Hintergrund
import { computeGeometry } from './char-design.js';
import { PARTY_DEFS } from './data.js';
self.onmessage = e => {
  const { id } = e.data;
  const r = computeGeometry(id, PARTY_DEFS[id]);
  const transfer = [];
  for (const part of [r.body, r.hair]) if (part) for (const k in part) if (part[k] && part[k].buffer) transfer.push(part[k].buffer);
  self.postMessage(r, transfer);
};
