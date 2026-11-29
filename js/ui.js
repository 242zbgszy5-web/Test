// UI: Dialoge, Menüs, Toasts, Überblendungen, Porträts
import { onPress } from './input.js';
import { sfx } from './audio.js';
import { drawAnimeFace } from './toon.js';
import { PARTY_DEFS } from './data.js';

const $ = id => document.getElementById(id);
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- Menü-Stack ----------
const stack = [];
onPress(k => { const top = stack[stack.length - 1]; if (top) top.key(k); });
export function menuOpen() { return stack.length > 0; }

/**
 * Zeigt eine auswählbare Liste. items: [{label, right, desc, disabled}]
 * Gibt Index zurück oder -1 bei Abbruch.
 */
export function choose(container, items, opts = {}) {
  return new Promise(resolve => {
    const el = document.createElement('div'); el.className = 'menu ' + (opts.cls || '');
    if (opts.title) { const h = document.createElement('div'); h.className = 'menu-title'; h.textContent = opts.title; el.appendChild(h); }
    const list = document.createElement('div'); list.className = 'menu-list'; el.appendChild(list);
    const desc = document.createElement('div'); desc.className = 'menu-desc';
    let sel = Math.max(0, items.findIndex(i => !i.disabled)); if (opts.start != null) sel = opts.start;
    const btns = items.map((it, i) => {
      const b = document.createElement('button'); b.className = 'menu-item' + (it.disabled ? ' disabled' : '');
      b.innerHTML = `<span class="l">${it.label}</span>${it.right != null ? `<span class="r">${it.right}</span>` : ''}`;
      b.addEventListener('click', e => { e.stopPropagation(); if (it.disabled) { sfx.cancel(); return; } sel = i; render(); finish(i); });
      b.addEventListener('mouseenter', () => { sel = i; render(); });
      list.appendChild(b); return b;
    });
    if (items.some(i => i.desc)) el.appendChild(desc);
    if (opts.cancelable !== false && opts.showBack !== false) {
      const back = document.createElement('button'); back.className = 'menu-back'; back.textContent = '✕ Zurück';
      back.addEventListener('click', e => { e.stopPropagation(); finish(-1); }); el.appendChild(back);
    }
    function render() {
      btns.forEach((b, i) => b.classList.toggle('sel', i === sel));
      if (items[sel]) { desc.textContent = items[sel].desc || ''; btns[sel].scrollIntoView({ block: 'nearest' }); }
      opts.onHover && opts.onHover(sel);
    }
    const entry = {
      key(k) {
        if (k === 'up' || k === 'down') { const d = k === 'up' ? -1 : 1; let n = sel; for (let c = 0; c < items.length; c++) { n = (n + d + items.length) % items.length; if (!items[n].disabled) break; } sel = n; sfx.blip(); render(); }
        else if (k === 'a') { if (items[sel] && !items[sel].disabled) finish(sel); else sfx.cancel(); }
        else if (k === 'b' && opts.cancelable !== false) finish(-1);
      }
    };
    let done = false;
    function finish(i) {
      if (done) return; done = true; i < 0 ? sfx.cancel() : sfx.confirm();
      stack.splice(stack.indexOf(entry), 1); el.remove(); resolve(i);
    }
    stack.push(entry); container.appendChild(el); render();
  });
}

// ---------- Dialog ----------
let dialogueResolve = null;
export async function say(speaker, text, opts = {}) {
  const box = $('dialogue'); box.classList.remove('hidden');
  const def = PARTY_DEFS[speaker];
  $('dlg-name').textContent = def ? def.name : (speaker || '');
  $('dlg-name').style.color = def ? def.color : (opts.color || '#ddd');
  const pc = $('dlg-portrait');
  if (def) { pc.classList.remove('hidden'); drawPortrait(pc, speaker, opts.mood); } else pc.classList.add('hidden');
  const t = $('dlg-text'); t.textContent = ''; $('dlg-next').style.opacity = 0;
  let i = 0, skip = false;
  await new Promise(resolve => {
    const entry = { key(k) { if (k === 'a' || k === 'b') advance(); } };
    const advance = () => { if (i < text.length) { skip = true; } else { stack.splice(stack.indexOf(entry), 1); box.removeEventListener('click', advance); resolve(); } };
    box.addEventListener('click', advance); stack.push(entry);
    const tick = () => {
      if (skip) i = text.length; else i++;
      t.textContent = text.slice(0, i);
      if (i < text.length) setTimeout(tick, opts.slow ? 45 : 22); else $('dlg-next').style.opacity = 1;
    };
    tick();
  });
  if (!opts.keep) box.classList.add('hidden');
}
export function hideDialogue() { $('dialogue').classList.add('hidden'); }

export async function dialogue(lines) {
  for (let i = 0; i < lines.length; i++) { const [s, t, mood] = lines[i]; await say(s, t, { keep: i < lines.length - 1, mood }); }
  hideDialogue();
}

// ---------- Porträt ----------
export function drawPortrait(canvas, id, mood) {
  const def = PARTY_DEFS[id]; const g = canvas.getContext('2d'); const W = canvas.width = 220, H = canvas.height = 220;
  g.clearRect(0, 0, W, H);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#1a1622'); bg.addColorStop(1, def.color + '55'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const hair = '#' + def.hair.toString(16).padStart(6, '0'), skin = '#' + def.skin.toString(16).padStart(6, '0'), outfit = '#' + def.outfit.toString(16).padStart(6, '0');
  // Hinterhaare
  g.fillStyle = hair; g.beginPath();
  if (id === 'yuki') { g.moveTo(40, 80); g.quadraticCurveTo(30, 200, 50, 220); g.lineTo(170, 220); g.quadraticCurveTo(190, 200, 180, 80); }
  else { g.ellipse(110, 105, 78, 82, 0, 0, 7); }
  g.fill();
  // Hals/Körper
  g.fillStyle = skin; g.fillRect(95, 160, 30, 30);
  g.fillStyle = outfit; g.beginPath(); g.moveTo(30, 220); g.quadraticCurveTo(110, 165, 190, 220); g.fill();
  if (id === 'rin') { g.fillStyle = def.color; g.beginPath(); g.moveTo(80, 190); g.lineTo(110, 215); g.lineTo(140, 190); g.lineTo(110, 200); g.fill(); }
  if (id === 'kaito') { g.fillStyle = '#fff'; g.fillRect(150, 195, 20, 20); g.fillStyle = '#c22'; g.fillRect(157, 197, 6, 16); g.fillRect(152, 202, 16, 6); }
  // Gesicht
  g.fillStyle = skin; g.beginPath(); g.moveTo(52, 90); g.quadraticCurveTo(52, 150, 110, 172); g.quadraticCurveTo(168, 150, 168, 90); g.quadraticCurveTo(110, 40, 52, 90); g.fill();
  g.strokeStyle = '#0a0a12'; g.lineWidth = 2.5; g.stroke();
  drawAnimeFace(g, 110, 118, 62, def.eye, { worried: mood !== 'calm' });
  // Pony
  g.fillStyle = hair;
  const bangs = id === 'kaito' ? 6 : 7;
  g.beginPath(); g.moveTo(42, 100); g.quadraticCurveTo(50, 25, 110, 25); g.quadraticCurveTo(170, 25, 178, 100);
  for (let i = bangs; i >= 0; i--) { const x = 42 + (136 / bangs) * i; const y = i % 2 ? 108 + (i === 3 ? 10 : 0) : 78; g.lineTo(x, y); }
  g.closePath(); g.fill(); g.stroke();
  // Glanz
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 4; g.beginPath(); g.arc(110, 70, 48, Math.PI * 1.15, Math.PI * 1.45); g.stroke();
  if (id === 'rin') { g.fillStyle = def.color; g.beginPath(); g.ellipse(160, 50, 14, 7, 0.6, 0, 7); g.fill(); }
  if (id === 'yuki') { g.fillStyle = '#a0222e'; g.beginPath(); g.ellipse(168, 58, 16, 7, -0.6, 0, 7); g.fill(); g.beginPath(); g.ellipse(160, 70, 14, 6, 0.6, 0, 7); g.fill(); }
}

// ---------- Sonstiges ----------
let toastTimer = null;
export function toast(text, ms = 2200) {
  const t = $('toast'); t.textContent = text; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
export async function fade(out, ms = 450) {
  const f = $('fade'); f.style.transition = `opacity ${ms}ms`; f.style.opacity = out ? 1 : 0; await sleep(ms);
}
export function prompt(text) { const p = $('prompt'); if (text) { p.textContent = text; p.classList.add('show'); } else p.classList.remove('show'); }

export async function showDocument(doc) {
  const el = document.createElement('div'); el.className = 'doc-view';
  el.innerHTML = `<div class="paper"><h2></h2><pre></pre><div class="hint">Tippen oder Taste drücken</div></div>`;
  el.querySelector('h2').textContent = doc.title; el.querySelector('pre').textContent = doc.text;
  document.body.appendChild(el);
  await new Promise(r => {
    const entry = { key(k) { if (k === 'a' || k === 'b') close(); } };
    const close = () => { stack.splice(stack.indexOf(entry), 1); el.remove(); sfx.cancel(); r(); };
    el.addEventListener('click', close); stack.push(entry);
  });
}
export function pushBlocker() { const e = { key() { } }; stack.push(e); return () => stack.splice(stack.indexOf(e), 1); }
