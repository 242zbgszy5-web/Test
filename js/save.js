// Speichersystem: 3 Speicherplätze im Browser (localStorage) + Export/Import als Datei
const KEY = 'shiroi_kage_slot_';
const VERSION = 1;

function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }

export function listSlots() {
  return [0, 1, 2].map(i => { const raw = safeGet(KEY + i); if (!raw) return null; try { return JSON.parse(raw); } catch (e) { return null; } });
}
export function saveSlot(i, state, meta) {
  const data = { v: VERSION, savedAt: Date.now(), meta, state };
  return safeSet(KEY + i, JSON.stringify(data));
}
export function loadSlot(i) { const s = listSlots()[i]; return s ? s.state : null; }
export function deleteSlot(i) { try { localStorage.removeItem(KEY + i); } catch (e) { } }

export function exportSave(data) {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  const d = new Date(data.savedAt || Date.now());
  a.download = `shiroi-kage-${d.toISOString().slice(0, 10)}.json`; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
export function importSave() {
  return new Promise(resolve => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = () => {
      const f = inp.files[0]; if (!f) return resolve(null);
      const r = new FileReader(); r.onload = () => {
        try { const d = JSON.parse(r.result); if (!d.state || !d.state.party) throw new Error('ungültig'); resolve(d); } catch (e) { resolve(null); }
      }; r.readAsText(f);
    };
    inp.click();
  });
}
export function fmtTime(sec) { const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = Math.floor(sec) % 60; return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; }
