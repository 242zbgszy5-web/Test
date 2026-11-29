// SHIROI KAGE – Weißer Schatten · Hauptmodul
import * as THREE from 'three';
import { PARTY_DEFS, ITEMS, ENEMIES, DOCS, SKILLS, expForLevel } from './data.js';
import { World } from './world.js';
import { ROOMS } from './rooms.js';
import { Battle, statsFor, skillsFor } from './battle.js';
import { initInput, input, endFrame, onPress } from './input.js';
import { choose, say, dialogue, toast, fade, prompt, showDocument, sleep, menuOpen, pushBlocker, drawPortrait } from './ui.js';
import { unlockAudio, sfx, startAmbient, stopAmbient, setVolumes, settings as audioSettings } from './audio.js';
import { listSlots, saveSlot, loadSlot, exportSave, importSave, fmtTime } from './save.js';
import { preloadCharacters } from './characters.js';

const $ = id => document.getElementById(id);

class Game {
  constructor() {
    const canvas = $('gl');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.defs = PARTY_DEFS; this.enemyDefs = ENEMIES;
    this.state = this.newState();
    this.world = new World(this); this.battle = new Battle(this);
    this.mode = 'title'; this.busy = false; this.clock = new THREE.Clock();
    initInput(); this.resize(); addEventListener('resize', () => this.resize());
    onPress(k => this.onKey(k));
    this.initGrain();
    this.world.load('foyer', { x: 0, z: 3, rot: Math.PI });
    this.titleCam = 0;
    requestAnimationFrame(() => this.frame());
    this.title();
  }

  newState() {
    const mk = (id, lv) => { const s = statsFor(id, lv); return { id, lv, exp: 0, hp: s.hp, mp: s.mp, fear: 0 }; };
    return { party: [mk('rin', 1), mk('kaito', 1)], inv: { heilkraut: 2, munition: 6 }, flags: {}, docs: [], room: 'foyer', pos: { x: 0, z: 3, rot: Math.PI }, time: 0 };
  }

  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false);
    const a = w / h; this.world.camera.aspect = a; this.world.camera.fov = a < 1 ? Math.min(85, 50 / a * 0.85) : 50; this.world.camera.updateProjectionMatrix();
    this.battle.resize(a);
  }

  initGrain() {
    const c = $('fx-grain'); c.width = c.height = 128; const g = c.getContext('2d'); const img = g.createImageData(128, 128);
    let f = 0; const draw = () => { if (f++ % 3 === 0) { for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; } g.putImageData(img, 0, 0); } requestAnimationFrame(draw); }; draw();
  }

  frame() {
    requestAnimationFrame(() => this.frame());
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.mode === 'battle') { this.battle.update(dt); this.renderer.render(this.battle.scene, this.battle.camera); }
    else {
      const ctl = this.mode === 'explore' && !this.busy && !menuOpen();
      if (this.mode === 'title') this.titleOrbit(dt);
      const ev = this.world.update(dt, ctl);
      if (ctl) { this.state.time += dt; this.updatePrompt(); this.updateFearFx(dt); if (ev) this.handleEvent(ev); }
      else if (this.mode !== 'explore') prompt(null);
      this.renderer.render(this.world.scene, this.world.camera);
    }
    endFrame();
  }

  titleOrbit(dt) {
    this.titleCam += dt * 0.05; const c = this.world.camera;
    this.world.updateCamera = () => { }; // Titel: freie Kamerafahrt
    c.position.set(Math.sin(this.titleCam) * 5, 2.2, Math.cos(this.titleCam) * 4.5); c.lookAt(0, 1.4, 0);
  }

  updatePrompt() {
    const it = this.world.nearestInteract(); this.near = it;
    prompt(it ? (document.body.classList.contains('touch') ? 'Ⓐ ' : '[E] ') + it.label : null);
  }

  updateFearFx(dt) {
    const lead = this.state.party[0]; const s = statsFor(lead.id, lead.lv);
    const danger = Math.max(lead.fear / 100, 1 - lead.hp / s.hp);
    $('fx-vignette').style.setProperty('--danger', danger.toFixed(2));
    this.hb = (this.hb || 0) + dt; if (danger > 0.65 && this.hb > 1.1) { this.hb = 0; sfx.heartbeat(); }
  }

  onKey(k) {
    unlockAudio();
    if (this.mode !== 'explore' || this.busy || menuOpen()) return;
    if (k === 'a' && this.near) this.interact(this.near);
    else if (k === 'menu' || k === 'b') this.pauseMenu();
  }

  // ---------- Titel ----------
  async title() {
    this.mode = 'title'; $('title').classList.remove('hidden'); $('hud').classList.add('hidden');
    this.world.player.visible = false;
    fade(false, 900);
    const slots = listSlots();
    const hasSave = slots.some(Boolean);
    const i = await choose($('title-menu'), [
      { label: 'Neues Spiel' }, { label: 'Fortsetzen', disabled: !hasSave }, { label: 'Spielstand importieren' }, { label: 'Steuerung' },
    ], { cancelable: false, cls: 'title-m' });
    unlockAudio();
    if (i === 0) return this.startNew();
    if (i === 1) { const s = await this.pickSlot('Fortsetzen', false); if (s == null) return this.title(); return this.loadState(loadSlot(s)); }
    if (i === 2) { const d = await importSave(); if (!d) { toast('Datei konnte nicht gelesen werden.'); return this.title(); } toast('Spielstand importiert.'); return this.loadState(d.state); }
    if (i === 3) { await this.showControls(); return this.title(); }
  }

  async showControls() {
    const el = document.createElement('div'); el.className = 'doc-view';
    el.innerHTML = `<div class="paper"><h2>Steuerung</h2><pre>PC / Tastatur
  Bewegen:      WASD / Pfeiltasten
  Rennen:       Shift halten
  Untersuchen:  E / Enter / Leertaste
  Menü:         Tab / M / Esc
  Zurück:       Esc / Q / Rücktaste

iPhone / Touch
  Bewegen:      Joystick links (weit ziehen = rennen)
  Ⓐ             Untersuchen / Bestätigen
  Ⓑ             Zurück
  ☰             Menü
  In Menüs und im Kampf einfach antippen.

Tipps
  • Furcht steigt durch Schrecken. Bei 100 droht Panik.
  • An Seelenlaternen speichern und Furcht abbauen.
  • Munition ist knapp – Kaitos Pistole ist stark.
  • Für das Vollbild auf dem iPhone: Teilen → Zum Home-Bildschirm.</pre><div class="hint">Tippen oder Taste drücken</div></div>`;
    document.body.appendChild(el); const pop = pushBlocker();
    await new Promise(r => { const f = () => { el.remove(); removeEventListener('keydown', f); r(); }; el.addEventListener('click', f); setTimeout(() => addEventListener('keydown', f), 200); });
    pop();
  }

  async pickSlot(title, saving) {
    const slots = listSlots();
    const items = slots.map((s, i) => ({
      label: `Platz ${i + 1}`,
      right: s ? `${ROOMS[s.meta.room]?.name || ''} · ${fmtTime(s.meta.time)}` : '— leer —',
      disabled: !saving && !s,
      desc: s ? `Gespeichert: ${new Date(s.savedAt).toLocaleString('de-DE')} · Stufe ${s.meta.lv}` : '',
    }));
    const i = await choose(saving ? $('menu-layer') : $('title-menu'), items, { title, cls: saving ? 'panel' : 'title-m' });
    return i < 0 ? null : i;
  }

  async startNew() {
    $('title').classList.add('hidden'); this.state = this.newState(); this.mode = 'busy';
    await fade(true, 600);
    delete this.world.updateCamera; this.world.player.visible = true;
    this.world.load('foyer', { x: 0, z: 4.6, rot: Math.PI });
    $('hud').classList.remove('hidden');
    startAmbient('house');
    await this.story.intro.call(this);
    this.mode = 'explore';
  }

  async loadState(st) {
    $('title').classList.add('hidden'); this.mode = 'busy';
    await fade(true, 500);
    this.state = JSON.parse(JSON.stringify(st));
    delete this.world.updateCamera; this.world.player.visible = true;
    this.world.load(st.room, st.pos);
    $('hud').classList.remove('hidden');
    startAmbient(ROOMS[st.room].ambient === 'cellar' ? 'cellar' : 'house');
    await fade(false, 700); toast(ROOMS[st.room].name);
    this.mode = 'explore';
  }

  snapshot() {
    const p = this.world.player.position; this.state.room = this.world.roomId;
    this.state.pos = { x: +p.x.toFixed(2), z: +p.z.toFixed(2), rot: +this.world.player.rotation.y.toFixed(2) };
    return JSON.parse(JSON.stringify(this.state));
  }

  // ---------- Interaktion ----------
  async interact(it) {
    this.busy = true; prompt(null); const st = this.state;
    try {
      if (it.kind === 'item') {
        const I = it.item, def = ITEMS[I.id];
        if (I.text) await say(null, I.text);
        st.inv[I.id] = (st.inv[I.id] || 0) + I.n; st.flags[I.flag] = true; sfx.item();
        this.world.removeInteract(it);
        if (I.id === 'schluessel_station') this.world.interact = this.world.interact.filter(x => !(x.kind === 'examine' && x.ex.unless === 'got_station_key'));
        await say(null, `Erhalten: ${def.name}${I.n > 1 ? ' ×' + I.n : ''}`);
        if (I.id === 'medaillon' && st.party.some(m => m.id === 'yuki')) await dialogue([['yuki', 'Das … das gehört Hana. Meiner kleinen Schwester. Sie hat es nie abgelegt.'], ['rin', 'Dann ist sie hier irgendwo. Wir finden sie, Yuki.']]);
        if (I.id === 'schluessel_keller') await dialogue([['kaito', '„NICHT ÖFFNEN“ … Natürlich. Was sonst.']]);
      } else if (it.kind === 'doc') {
        const D = DOCS[it.doc.doc]; if (!st.docs.includes(it.doc.doc)) st.docs.push(it.doc.doc);
        st.flags[it.doc.flag] = true; if (it.obj) { it.obj.visible = false; }
        sfx.confirm(); await showDocument(D);
      } else if (it.kind === 'examine') {
        await say(null, it.ex.text);
      } else if (it.kind === 'save') {
        await this.altar();
      } else if (it.kind === 'door') {
        await this.useDoor(it.door);
      }
    } finally { this.busy = false; }
  }

  async useDoor(d) {
    const st = this.state;
    const openFlag = `open_${this.world.roomId}_${d.id}`;
    if (d.lock && !st.flags[openFlag]) {
      if (d.lock === 'never') { sfx.cancel(); return say(null, d.lockText); }
      if (d.lock.startsWith('flag:')) {
        const f = d.lock.slice(5);
        if (!st.flags[f]) {
          if (d.useItem && st.inv[d.useItem]) { await this.story[d.unlockRun].call(this); if (!st.flags[f]) return; }
          else { sfx.cancel(); return say(null, d.lockText); }
        }
      } else {
        if (!st.inv[d.lock]) { sfx.cancel(); return say(null, d.lockText); }
        sfx.item(); await say(null, `Du benutzt: ${ITEMS[d.lock].name}. Die Tür ist jetzt offen.`);
        st.flags[openFlag] = true; delete st.inv[d.lock];
      }
    }
    await this.goRoom(d.to, d.toDoor);
  }

  async goRoom(to, doorId) {
    this.busy = true; sfx.door(); await fade(true, 500);
    const prevAmb = ROOMS[this.world.roomId].ambient;
    this.world.load(to, null);
    const sp = this.world.spawnAtDoor(doorId); this.world.player.position.set(sp.x, 0, sp.z); this.world.player.rotation.y = sp.rot; this.world.updateCamera(true);
    this.state.room = to;
    const amb = ROOMS[to].ambient; if (amb !== prevAmb) startAmbient(amb === 'cellar' ? 'cellar' : 'house');
    await sleep(350); await fade(false, 500); toast(ROOMS[to].name);
    this.busy = false;
  }

  async altar() {
    const st = this.state;
    for (const m of st.party) m.fear = 0;
    sfx.holy();
    await say(null, 'Eine Seelenlaterne. Ihr warmes Licht vertreibt die Furcht.');
    const i = await choose($('menu-layer'), [{ label: 'Speichern' }, { label: 'Als Datei exportieren' }, { label: 'Nichts tun' }], { title: 'Seelenlaterne', cls: 'panel' });
    if (i === 0) {
      const s = await this.pickSlot('Speicherplatz wählen', true); if (s == null) return;
      const snap = this.snapshot(); const lv = snap.party[0].lv;
      if (saveSlot(s, snap, { room: snap.room, time: snap.time, lv })) { sfx.item(); toast(`Gespeichert auf Platz ${s + 1}.`); }
      else toast('Speichern fehlgeschlagen (privater Modus?). Nutze den Export.');
    } else if (i === 1) {
      const snap = this.snapshot(); exportSave({ v: 1, savedAt: Date.now(), meta: { room: snap.room, time: snap.time, lv: snap.party[0].lv }, state: snap }); toast('Spielstand exportiert.');
    }
  }

  // ---------- Ereignisse ----------
  async handleEvent(ev) {
    if (ev.type === 'battle') {
      this.busy = true; prompt(null);
      const e = ev.enemy; const res = await this.fight(e.def.group);
      if (res === 'win') { this.state.flags['def_' + e.def.id] = true; this.world.roomGroup.remove(e.obj); this.world.enemies = this.world.enemies.filter(x => x !== e); }
      else if (res === 'flee') {
        e.stun = 4; e.alert = false; const P = this.world.player.position; const dx = P.x - e.obj.position.x, dz = P.z - e.obj.position.z, l = Math.hypot(dx, dz) || 1;
        const [nx, nz] = this.world.collide(P.x + dx / l * 1.2, P.z + dz / l * 1.2); P.x = nx; P.z = nz;
      }
      if (res !== 'lose') this.busy = false;
    } else if (ev.type === 'event') {
      this.busy = true; prompt(null);
      this.state.flags[ev.ev.flag] = true;
      await this.story[ev.ev.run].call(this);
      this.busy = false;
    }
  }

  async fight(group) {
    const prev = this.mode; this.mode = 'busy';
    sfx.stinger(); $('gl').classList.add('warp'); await sleep(500); await fade(true, 250); $('gl').classList.remove('warp');
    stopAmbient(); this.mode = 'battle'; $('hud').classList.add('hidden');
    const runP = this.battle.run(group, { floor: ROOMS[this.world.roomId].floor });
    await fade(false, 300);
    const res = await runP;
    await fade(true, 400);
    for (const m of this.state.party) if (m.hp <= 0 && res !== 'lose') m.hp = 1;
    this.mode = prev === 'busy' ? 'explore' : prev; if (this.mode !== 'explore') this.mode = 'explore';
    this.battle.scene.clear();
    if (res === 'lose') { await this.gameOver(); return 'lose'; }
    $('hud').classList.remove('hidden');
    startAmbient(ROOMS[this.world.roomId].ambient === 'cellar' ? 'cellar' : 'house');
    await fade(false, 500);
    return res;
  }

  async gameOver() {
    this.mode = 'busy'; stopAmbient(); sfx.death();
    const el = $('gameover'); el.classList.remove('hidden'); await fade(false, 800);
    const hasSave = listSlots().some(Boolean);
    const i = await choose($('gameover-menu'), [{ label: 'Spielstand laden', disabled: !hasSave }, { label: 'Zum Titelbildschirm' }], { cancelable: false, cls: 'title-m' });
    el.classList.add('hidden');
    if (i === 0) { const s = await this.pickSlotGO(); if (s != null) return this.loadState(loadSlot(s)); }
    await fade(true, 400); this.busy = false; this.world.load('foyer', { x: 0, z: 3, rot: Math.PI }); await fade(false, 400); this.title();
  }
  async pickSlotGO() {
    const slots = listSlots(); const i = await choose($('menu-layer'), slots.map((s, i) => ({ label: `Platz ${i + 1}`, right: s ? `${ROOMS[s.meta.room]?.name} · ${fmtTime(s.meta.time)}` : '— leer —', disabled: !s })), { title: 'Laden', cls: 'panel' });
    return i < 0 ? null : i;
  }

  // ---------- Pausenmenü ----------
  async pauseMenu() {
    this.busy = true; prompt(null); sfx.confirm();
    $('pause-info').innerHTML = this.partyCards(); $('pause-info').classList.remove('hidden'); this.drawCards();
    while (true) {
      const i = await choose($('menu-layer'), [{ label: 'Gegenstände' }, { label: 'Status' }, { label: 'Dokumente', disabled: !this.state.docs.length }, { label: 'Optionen' }, { label: 'Zum Titel' }, { label: 'Weiter' }],
        { title: `${ROOMS[this.world.roomId].name} · ${fmtTime(this.state.time)}`, cls: 'panel' });
      if (i === 0) await this.itemMenu();
      else if (i === 1) await this.statusMenu();
      else if (i === 2) { const ids = this.state.docs; const j = await choose($('menu-layer'), ids.map(d => ({ label: DOCS[d].title })), { title: 'Dokumente', cls: 'panel' }); if (j >= 0) await showDocument(DOCS[ids[j]]); }
      else if (i === 3) await this.options();
      else if (i === 4) {
        const c = await choose($('menu-layer'), [{ label: 'Ja, ohne Speichern beenden' }, { label: 'Abbrechen' }], { title: 'Wirklich zum Titel?', cls: 'panel' });
        if (c === 0) { $('pause-info').classList.add('hidden'); stopAmbient(); await fade(true, 400); this.world.load('foyer', { x: 0, z: 3, rot: Math.PI }); await fade(false, 400); this.busy = false; return this.title(); }
      }
      else break;
      $('pause-info').innerHTML = this.partyCards(); this.drawCards();
    }
    $('pause-info').classList.add('hidden'); this.busy = false;
  }

  partyCards() {
    return this.state.party.map(m => {
      const s = statsFor(m.id, m.lv), d = PARTY_DEFS[m.id];
      const cond = m.hp / s.hp > 0.6 ? ['Gut', '#5c5'] : m.hp / s.hp > 0.3 ? ['Vorsicht', '#ec4'] : ['Gefahr', '#e44'];
      return `<div class="pcard"><canvas data-p="${m.id}"></canvas><div><b style="color:${d.color}">${d.full}</b><small>${d.role} · Stufe ${m.lv}</small>
      <div class="bar hp"><i style="width:${m.hp / s.hp * 100}%"></i><b>LP ${m.hp}/${s.hp}</b></div><div class="bar mp"><i style="width:${m.mp / s.mp * 100}%"></i><b>MP ${m.mp}/${s.mp}</b></div>
      <div class="bar fear"><i style="width:${m.fear}%"></i><b>Furcht ${m.fear}</b></div><small style="color:${cond[1]}">Zustand: ${cond[0]}</small></div></div>`;
    }).join('') + `<div class="pcard inv"><small>Munition: ${this.state.inv.munition || 0}</small></div>`;
  }

  async itemMenu() {
    const st = this.state;
    while (true) {
      const keys = Object.keys(st.inv).filter(k => st.inv[k] > 0 && k !== 'munition');
      if (!keys.length) { toast('Keine Gegenstände.'); return; }
      const i = await choose($('menu-layer'), keys.map(k => ({ label: ITEMS[k].name, right: ITEMS[k].kind === 'key' ? '★' : '×' + st.inv[k], desc: ITEMS[k].desc, disabled: false })), { title: 'Gegenstände', cls: 'panel' });
      if (i < 0) return; const k = keys[i], it = ITEMS[k];
      if (it.kind !== 'use' || it.target === 'enemy') { await say(null, it.desc); continue; }
      const pool = st.party.filter(m => it.target === 'deadAlly' ? m.hp <= 0 : m.hp > 0);
      const j = await choose($('menu-layer'), pool.map(m => { const s = statsFor(m.id, m.lv); return { label: PARTY_DEFS[m.id].name, right: `LP ${m.hp}/${s.hp} · F ${m.fear}` }; }), { title: it.name + ' für …', cls: 'panel' });
      if (j < 0) continue; const m = pool[j], s = statsFor(m.id, m.lv);
      if (it.heal) m.hp = Math.min(s.hp, m.hp + it.heal); if (it.calm) m.fear = Math.max(0, m.fear - it.calm); if (it.mp) m.mp = Math.min(s.mp, m.mp + it.mp); if (it.revive) m.hp = Math.round(s.hp * it.revive);
      st.inv[k]--; if (!st.inv[k]) delete st.inv[k]; sfx.heal(); toast(`${it.name} → ${PARTY_DEFS[m.id].name}`);
      $('pause-info').innerHTML = this.partyCards(); this.drawCards();
    }
  }

  async statusMenu() {
    const st = this.state;
    const i = await choose($('menu-layer'), st.party.map(m => ({ label: PARTY_DEFS[m.id].full, right: 'Stufe ' + m.lv })), { title: 'Status', cls: 'panel' });
    if (i < 0) return; const m = st.party[i], s = statsFor(m.id, m.lv);
    const text = `${PARTY_DEFS[m.id].role}\nStufe ${m.lv}   EP bis nächste Stufe: ${expForLevel(m.lv) - m.exp}\n\nLP ${m.hp}/${s.hp}   MP ${m.mp}/${s.mp}   Furcht ${m.fear}\nAngriff ${s.atk}   Abwehr ${s.def}   Magie ${s.mag}   Tempo ${s.spd}\n\nTechniken:\n` + skillsFor(m.id, m.lv).map(k => `• ${SKILLS[k].name} – ${SKILLS[k].desc}`).join('\n');
    await showDocument({ title: PARTY_DEFS[m.id].full, text });
  }

  async options() {
    while (true) {
      const pct = v => Math.round(v * 100) + '%';
      const i = await choose($('menu-layer'), [{ label: 'Musik', right: pct(audioSettings.music) }, { label: 'Effekte', right: pct(audioSettings.sfx) }, { label: 'Steuerung anzeigen' }], { title: 'Optionen (Antippen ändert Wert)', cls: 'panel' });
      if (i < 0) return;
      if (i === 0) setVolumes((Math.round(audioSettings.music * 5) + 1) % 6 / 5, audioSettings.sfx);
      if (i === 1) setVolumes(audioSettings.music, (Math.round(audioSettings.sfx * 5) + 1) % 6 / 5);
      if (i === 2) await this.showControls();
      try { localStorage.setItem('shiroi_kage_audio', JSON.stringify(audioSettings)); } catch (e) { }
    }
  }
  drawCards() { document.querySelectorAll('.pcard canvas[data-p]').forEach(c => drawPortrait(c, c.dataset.p)); }
}

// ---------- Geschichte / Zwischensequenzen ----------
Game.prototype.story = {
  async intro() {
    await fade(false, 1500);
    sfx.door();
    await sleep(600);
    await dialogue([
      ['kaito', 'Die Tür … sie ist hinter uns ins Schloss gefallen. Einfach so.', 'worried'],
      ['rin', 'Kein Wind heute Nacht. Irgendetwas will, dass wir bleiben.'],
      ['kaito', 'Yukis letzte Nachricht kam von hier. „Ich habe Hana gefunden. Komm nicht nach.“'],
      ['rin', 'Seit wann hören wir auf Warnungen? Wir suchen sie und verschwinden.'],
      ['kaito', 'Ich hab nur ein paar Patronen. Wir sollten jedem Kampf ausweichen, den wir nicht brauchen.'],
    ]);
    toast('Eingangshalle', 2500);
  },
  async yuki() {
    sfx.giggle(); await sleep(500);
    await dialogue([
      ['yuki', 'Bleibt weg von mir! Weg!'],
      ['rin', 'Das ist Yuki! Kaito – hinter den Regalen!'],
    ]);
    const res = await this.fight(['puppe', 'puppe']);
    if (res === 'lose') return;
    const s = statsFor('yuki', 2); this.state.party.push({ id: 'yuki', lv: 2, exp: 0, hp: Math.round(s.hp * 0.6), mp: s.mp, fear: 40 });
    this.state.docs.push('yuki');
    await dialogue([
      ['yuki', 'Rin … Kaito? Ihr hättet nicht kommen dürfen.'],
      ['kaito', 'Du bist verletzt. Halt still. Was ist hier passiert?'],
      ['yuki', 'Hana war hier Patientin. Vor zwanzig Jahren. Ich höre sie seit Wochen in meinen Träumen. Sie ruft aus dem Keller.'],
      ['rin', 'Dann gehen wir in den Keller. Zusammen.'],
      ['yuki', 'Meine Ofuda wirken gegen das, was hier haust. Feuer und heiliges Licht – das fürchten sie.'],
    ]);
    toast('Yuki schließt sich an!', 2600); sfx.levelup();
  },
  async threads() {
    if (!this.state.party.some(m => m.id === 'yuki')) { await say(null, 'Rote Fäden versperren die Tür. Das Medaillon in deiner Tasche wird warm.'); return; }
    await dialogue([
      ['yuki', 'Diese Fäden … sie sind aus Schmerz gewoben. Das Medaillon – gib es mir.'],
      ['yuki', 'Hana. Ich bin hier. Lass uns durch.'],
    ]);
    sfx.holy(); this.world.threadsObj && (this.world.threadsObj.visible = false);
    this.state.flags.threads_open = true;
    await say(null, 'Die Fäden glühen weiß auf und zerfallen zu Asche.');
  },
  async keller() {
    sfx.stinger();
    await dialogue([
      ['kaito', 'Hört ihr das? Jemand … singt.'],
      ['yuki', 'Das ist Hanas Lied. Es kommt von hinter der Tür im Norden.'],
      ['rin', 'Taschenlampe an. Bleibt dicht bei mir.'],
    ]);
  },
  async boss() {
    stopAmbient(); sfx.stinger(); await sleep(400);
    await dialogue([
      ['', 'Willkommen, willkommen. Neue Patienten – wie schön.'],
      ['kaito', 'Das ist … Direktor Kageyama? Der ist seit zwanzig Jahren tot!'],
      ['', 'Tot? Nein. Ich habe den Schmerz überwunden. Ich BIN der Schmerz. Und das Mädchen – sie ist mein Herz.'],
      ['yuki', 'Hana ist nicht dein Herz. Lass sie gehen!'],
      ['rin', 'Genug geredet.'],
    ]);
    const res = await this.fight(['chefarzt']);
    if (res === 'lose') { this.state.flags.boss_done = false; return; }
    this.state.flags.boss_open = true;
    await this.story.ending.call(this);
  },
  async ending() {
    this.busy = true;
    await dialogue([
      ['', '… …'],
      ['yuki', 'Hana? Hana, bist du das?'],
      ['', 'Ein weißer Schatten löst sich aus den Fäden. Ein Fuchs, so hell wie Mondlicht – und in ihm ein kleines Mädchen.'],
      ['', '„Schwester. Du bist gekommen. Jetzt kann ich schlafen.“'],
      ['yuki', 'Ich … ich lass dich nicht noch einmal allein.'],
      ['', '„Du warst nie allein. Ich war dein weißer Schatten. Immer.“'],
      ['rin', 'Das Licht … das Hauptportal oben ist aufgegangen. Ich kann es hören.'],
      ['kaito', 'Lass uns nach Hause gehen. Alle zusammen.'],
    ]);
    await fade(true, 2000); stopAmbient();
    const c = $('credits'); c.classList.remove('hidden');
    c.innerHTML = `<div class="roll"><h1>白い影</h1><h2>SHIROI KAGE – Weißer Schatten</h2><p>Danke fürs Spielen.</p><p>Spielzeit: ${fmtTime(this.state.time)}</p>
    <p>Rin Asakura · Kaito Mizuhara · Yuki Shirogane</p><p>Ein Original-Prototyp</p><p class="hint">Tippen oder Taste drücken</p></div>`;
    await sleep(1500);
    await new Promise(r => { const f = () => { c.removeEventListener('click', f); removeEventListener('keydown', f); r(); }; c.addEventListener('click', f); addEventListener('keydown', f); });
    c.classList.add('hidden'); this.busy = false;
    this.world.load('foyer', { x: 0, z: 3, rot: Math.PI }); await fade(false, 600); this.title();
  },
};

try { const a = JSON.parse(localStorage.getItem('shiroi_kage_audio')); if (a) setVolumes(a.music, a.sfx); } catch (e) { }
const loadEl = document.getElementById('loading');
preloadCharacters((d, t) => { loadEl.querySelector('b').style.width = (d / t * 100) + '%'; loadEl.querySelector('span').textContent = `Figuren werden modelliert … ${d}/${t}`; })
  .catch(e => console.error(e))
  .then(() => { loadEl.classList.add('done'); setTimeout(() => loadEl.remove(), 600); window.game = new Game(); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });
