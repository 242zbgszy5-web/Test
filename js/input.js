// Eingabe: Tastatur + Touch (virtueller Joystick und Buttons)
export const input = {
  move: { x: 0, y: 0 }, run: false,
  pressed: new Set(), // Ereignisse pro Frame: 'a', 'b', 'menu', 'up', 'down', 'left', 'right'
  keys: new Set(), touchActive: false,
};
const keyMap = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'a', Space: 'a', KeyE: 'a', Escape: 'b', Backspace: 'b', KeyQ: 'b', Tab: 'menu', KeyM: 'menu', KeyI: 'menu',
};
let listeners = [];
export function onPress(fn) { listeners.push(fn); return () => { listeners = listeners.filter(f => f !== fn); }; }
function emit(k) { input.pressed.add(k); for (const l of [...listeners]) l(k); }

export function initInput() {
  window.addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'INPUT') return;
    const k = keyMap[e.code];
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.run = true;
    if (k) { e.preventDefault(); if (!input.keys.has(e.code)) emit(k); input.keys.add(e.code); }
  });
  window.addEventListener('keyup', e => {
    input.keys.delete(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.run = false;
  });
  window.addEventListener('blur', () => { input.keys.clear(); input.run = false; });

  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (isTouch) document.body.classList.add('touch');
  const pad = document.getElementById('joy'), knob = document.getElementById('joy-knob');
  let jid = null, cx = 0, cy = 0;
  const R = 55;
  pad.addEventListener('touchstart', e => {
    e.preventDefault(); const t = e.changedTouches[0]; jid = t.identifier;
    const r = pad.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; moveJoy(t);
  }, { passive: false });
  pad.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === jid) moveJoy(t); }, { passive: false });
  const end = e => { for (const t of e.changedTouches) if (t.identifier === jid) { jid = null; input.move.x = input.move.y = 0; input.run = false; input.touchActive = false; knob.style.transform = ''; } };
  pad.addEventListener('touchend', end); pad.addEventListener('touchcancel', end);
  function moveJoy(t) {
    let dx = t.clientX - cx, dy = t.clientY - cy; const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    input.move.x = dx / R; input.move.y = dy / R; input.touchActive = true;
    input.run = d > R * 0.92;
  }
  const bindBtn = (id, k) => {
    const el = document.getElementById(id);
    el.addEventListener('touchstart', e => { e.preventDefault(); el.classList.add('down'); emit(k); }, { passive: false });
    el.addEventListener('touchend', () => el.classList.remove('down'));
    el.addEventListener('mousedown', () => emit(k));
  };
  bindBtn('btn-a', 'a'); bindBtn('btn-b', 'b'); bindBtn('btn-menu', 'menu');
}

export function readMove() {
  if (input.touchActive) return { x: input.move.x, y: input.move.y };
  let x = 0, y = 0; const k = input.keys;
  if (k.has('ArrowUp') || k.has('KeyW')) y -= 1;
  if (k.has('ArrowDown') || k.has('KeyS')) y += 1;
  if (k.has('ArrowLeft') || k.has('KeyA')) x -= 1;
  if (k.has('ArrowRight') || k.has('KeyD')) x += 1;
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  return { x, y };
}
export function endFrame() { input.pressed.clear(); }
