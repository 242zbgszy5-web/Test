// Prozeduraler Sound mit WebAudio (keine Audiodateien nötig)
let ctx = null, master = null, musicGain = null, sfxGain = null;
let ambient = null, battleMusic = null;
export const settings = { music: 0.6, sfx: 0.8 };

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.gain.value = settings.music; musicGain.connect(master);
  sfxGain = ctx.createGain(); sfxGain.gain.value = settings.sfx; sfxGain.connect(master);
  // iOS: stummen Puffer abspielen, um Audio freizuschalten
  const b = ctx.createBuffer(1, 1, 22050); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
}
export function setVolumes(m, s) { settings.music = m; settings.sfx = s; if (musicGain) { musicGain.gain.value = m; sfxGain.gain.value = s; } }

let noiseBuf = null;
function noiseBuffer() {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }

function tone(freq, dur, type = 'sine', vol = 0.3, dest = sfxGain, when = 0, slide = 0) {
  if (!ctx) return; const t = ctx.currentTime + when;
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  env(g, t, 0.01, vol, dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
}
function noiseHit(dur, freq, q = 1, vol = 0.4, type = 'bandpass', when = 0, dest = sfxGain) {
  if (!ctx) return; const t = ctx.currentTime + when;
  const s = ctx.createBufferSource(); s.buffer = noiseBuffer();
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); env(g, t, 0.005, vol, dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}

export const sfx = {
  step: (dark) => noiseHit(0.08, dark ? 300 : 600, 2, 0.12, 'bandpass'),
  blip: () => tone(880, 0.06, 'square', 0.05),
  confirm: () => { tone(660, 0.07, 'square', 0.06); tone(990, 0.1, 'square', 0.05, sfxGain, 0.06); },
  cancel: () => tone(330, 0.12, 'square', 0.05, sfxGain, 0, 0.6),
  door: () => { noiseHit(0.9, 220, 6, 0.25, 'bandpass'); tone(90, 0.8, 'sawtooth', 0.06, sfxGain, 0.1, 0.7); noiseHit(0.25, 120, 1, 0.5, 'lowpass', 0.9); },
  item: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'triangle', 0.12, sfxGain, i * 0.08)); },
  slash: () => { noiseHit(0.18, 3000, 0.8, 0.4, 'highpass'); tone(1200, 0.12, 'sawtooth', 0.05, sfxGain, 0, 0.3); },
  hit: () => { noiseHit(0.15, 400, 1, 0.5, 'lowpass'); tone(120, 0.15, 'sine', 0.4, sfxGain, 0, 0.5); },
  shot: () => { noiseHit(0.35, 1500, 0.5, 0.9, 'lowpass'); tone(80, 0.3, 'sine', 0.5, sfxGain, 0, 0.4); },
  magic: () => { for (let i = 0; i < 6; i++) tone(400 + i * 180, 0.3, 'sine', 0.07, sfxGain, i * 0.04, 1.5); },
  fire: () => { noiseHit(0.6, 800, 0.6, 0.5, 'bandpass'); tone(200, 0.5, 'sawtooth', 0.06, sfxGain, 0, 2); },
  holy: () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.8, 'sine', 0.08, sfxGain, i * 0.05)); },
  heal: () => { [523, 784, 1046].forEach((f, i) => tone(f, 0.5, 'sine', 0.1, sfxGain, i * 0.1)); },
  scream: () => { for (let i = 0; i < 3; i++) tone(500 + Math.random() * 300, 0.7, 'sawtooth', 0.05, sfxGain, i * 0.03, 0.5); noiseHit(0.8, 1800, 3, 0.2); },
  giggle: () => { for (let i = 0; i < 5; i++) tone(1100 + Math.random() * 200, 0.08, 'triangle', 0.06, sfxGain, i * 0.12, 0.8); },
  stinger: () => { [55, 58.3, 82.4, 116.5].forEach(f => tone(f, 2.5, 'sawtooth', 0.12, sfxGain, 0, 0.9)); noiseHit(1.5, 2500, 0.3, 0.3, 'highpass'); },
  levelup: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.3, 'square', 0.06, sfxGain, i * 0.09)); },
  death: () => tone(220, 1.5, 'sawtooth', 0.1, sfxGain, 0, 0.25),
  heartbeat: () => { tone(55, 0.15, 'sine', 0.5); tone(50, 0.18, 'sine', 0.4, sfxGain, 0.22); },
};

// ---------- Ambient: tiefes Dröhnen + Wind + gelegentliche Geräusche ----------
export function startAmbient(kind = 'house') {
  if (!ctx) return; stopAmbient();
  const nodes = []; const g = ctx.createGain(); g.gain.value = 0; g.connect(musicGain);
  g.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 2);
  const base = kind === 'cellar' ? 41.2 : 49;
  for (const [mult, type, vol] of [[1, 'sine', 0.25], [1.5, 'triangle', 0.06], [2.01, 'sine', 0.05], [2.83, 'sine', 0.03]]) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = base * mult;
    const og = ctx.createGain(); og.gain.value = vol;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05 + Math.random() * 0.1; const lg = ctx.createGain(); lg.gain.value = vol * 0.6;
    lfo.connect(lg); lg.connect(og.gain); o.connect(og); og.connect(g); o.start(); lfo.start(); nodes.push(o, lfo);
  }
  const n = ctx.createBufferSource(); n.buffer = noiseBuffer(); n.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 400; f.Q.value = 0.8;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 250; lfo.connect(lg); lg.connect(f.frequency);
  const ng = ctx.createGain(); ng.gain.value = 0.05; n.connect(f); f.connect(ng); ng.connect(g); n.start(); lfo.start(); nodes.push(n, lfo);
  const timer = setInterval(() => {
    if (Math.random() < 0.35) {
      const r = Math.random();
      if (r < 0.3) noiseHit(0.3, 150, 2, 0.15, 'bandpass', 0, g);
      else if (r < 0.55) { tone(1600 + Math.random() * 800, 1.2, 'sine', 0.015, g, 0, 0.98); }
      else if (r < 0.75) { for (let i = 0; i < 3; i++) noiseHit(0.06, 500, 3, 0.08, 'bandpass', i * 0.5, g); }
      else tone(130 + Math.random() * 40, 2, 'triangle', 0.03, g, 0, 1.05);
    }
  }, 3500);
  ambient = { g, nodes, timer };
}
export function stopAmbient() {
  if (!ambient || !ctx) return; const a = ambient; ambient = null; clearInterval(a.timer);
  a.g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8);
  setTimeout(() => { a.nodes.forEach(n => { try { n.stop(); } catch (e) { } }); a.g.disconnect(); }, 1000);
}

// ---------- Kampfmusik: kleiner Sequenzer in d-Moll ----------
export function startBattleMusic(boss = false) {
  if (!ctx) return; stopBattleMusic();
  const g = ctx.createGain(); g.gain.value = 0.0001; g.connect(musicGain); g.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 0.5);
  const bpm = boss ? 150 : 138, step = 60 / bpm / 2;
  const bass = boss ? [38, 38, 41, 38, 44, 38, 43, 41] : [38, 38, 45, 38, 41, 38, 43, 40];
  const lead = boss ? [74, 0, 77, 76, 74, 0, 70, 69, 74, 0, 81, 80, 77, 76, 74, 73] : [62, 65, 69, 65, 70, 69, 65, 64, 62, 65, 69, 72, 70, 69, 67, 64];
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  let i = 0, next = ctx.currentTime + 0.1;
  const timer = setInterval(() => {
    while (next < ctx.currentTime + 0.2) {
      const t = next - ctx.currentTime;
      const b = bass[Math.floor(i / 2) % bass.length]; tone(mtof(b), step * 0.9, 'sawtooth', 0.09, g, t);
      if (i % 2 === 0) tone(mtof(b - 12), step * 1.8, 'sine', 0.18, g, t);
      const l = lead[i % lead.length]; if (l && i % 32 >= 16) tone(mtof(l), step * 0.8, 'square', 0.035, g, t);
      if (i % 4 === 0) { noiseHit(0.12, 120, 1, 0.5, 'lowpass', t, g); tone(60, 0.12, 'sine', 0.4, g, t, 0.4); }
      if (i % 4 === 2) noiseHit(0.12, 2000, 0.7, 0.18, 'bandpass', t, g);
      if (i % 2 === 1) noiseHit(0.03, 8000, 1, 0.06, 'highpass', t, g);
      i++; next += step;
    }
  }, 50);
  battleMusic = { g, timer };
}
export function stopBattleMusic() {
  if (!battleMusic || !ctx) return; const b = battleMusic; battleMusic = null; clearInterval(b.timer);
  b.g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.5); setTimeout(() => b.g.disconnect(), 800);
}
export function victoryJingle() {
  // Eigene, kurze Moll-nach-Dur-Melodie
  const notes = [[62, 0, 0.18], [65, 0.18, 0.18], [69, 0.36, 0.18], [74, 0.54, 0.5], [72, 1.1, 0.2], [74, 1.3, 0.2], [78, 1.5, 0.9]];
  notes.forEach(([m, t, d]) => tone(440 * Math.pow(2, (m - 69) / 12), d, 'triangle', 0.09, sfxGain, t));
  notes.forEach(([m, t, d]) => tone(440 * Math.pow(2, (m - 81) / 12), d, 'sine', 0.08, sfxGain, t));
}
