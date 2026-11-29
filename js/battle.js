// Rundenbasiertes Kampfsystem mit Zugreihenfolge nach Tempo (ähnlich "Conditional Turn Based") + Furcht
import * as THREE from 'three';
import { PARTY_DEFS, SKILLS, ITEMS, ENEMIES, ENEMY_MOVES, ELEMENT_NAMES, expForLevel } from './data.js';
import { buildHero, buildEnemy, animateRig, TEX } from './toon.js';
import { choose, sleep, say } from './ui.js';
import { sfx, startBattleMusic, stopBattleMusic, victoryJingle } from './audio.js';

const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function statsFor(id, lv) {
  const d = PARTY_DEFS[id], s = {};
  for (const k in d.base) s[k] = Math.round(d.base[k] + d.grow[k] * (lv - 1));
  return s;
}
export function skillsFor(id, lv) { const l = PARTY_DEFS[id].learn; return Object.keys(l).filter(k => l[k] <= lv); }

let glowTex = null;
function glow() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); glowTex = new THREE.CanvasTexture(c); return glowTex;
}

export class Battle {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 60);
    this.tweens = []; this.particles = []; this.t = 0;
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.25, 4), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
    this.marker.rotation.x = Math.PI; this.marker.visible = false;
  }

  tween(dur, fn) { return new Promise(r => this.tweens.push({ t: 0, dur, fn, r })); }

  buildStage(floorKind) {
    const S = this.scene; while (S.children.length) S.remove(S.children[0]);
    S.background = new THREE.Color(0x050407); S.fog = new THREE.FogExp2(0x050407, 0.08);
    S.add(new THREE.HemisphereLight(0x8080b0, 0x201010, 0.5));
    const key = new THREE.SpotLight(0xffe8d0, 60, 25, 0.7, 0.5, 1.5); key.position.set(2, 8, 4); key.target.position.set(0, 0, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.008; S.add(key, key.target);
    const rim = new THREE.PointLight(0xff2030, 18, 12, 1.5); rim.position.set(-5, 2.5, -3); S.add(rim); this.rim = rim;
    const fill = new THREE.PointLight(0x6080ff, 6, 12, 1.5); fill.position.set(5, 2, 4); S.add(fill);
    const tex = (TEX[floorKind] || TEX.tiles)().clone(); tex.needsUpdate = true; tex.repeat.set(8, 8);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 48), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);
    const bl = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshStandardMaterial({ map: TEX.blood(), transparent: true, depthWrite: false }));
    bl.rotation.x = -Math.PI / 2; bl.position.set(-0.5, 0.01, 0.3); S.add(bl);
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.9 + i * 0.2); const r = 7 + Math.random() * 2;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 6, 12), new THREE.MeshStandardMaterial({ map: TEX.plaster(), color: 0x777068 }));
      p.position.set(Math.cos(a) * r, 3, Math.sin(a) * r - 1); p.castShadow = p.receiveShadow = true; S.add(p);
    }
    // Asche-Partikel
    const n = 160, g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = rand(-8, 8); pos[i * 3 + 1] = rand(0, 5); pos[i * 3 + 2] = rand(-6, 6); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.ash = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xaa9988, size: 0.04, transparent: true, opacity: 0.6, depthWrite: false })); S.add(this.ash);
    S.add(this.marker);
  }

  makeCombatants(enemyIds) {
    const st = this.game.state; this.units = [];
    st.party.forEach((m, i) => {
      const s = statsFor(m.id, m.lv);
      const obj = buildHero(m.id, PARTY_DEFS[m.id]);
      const home = new THREE.Vector3(...[[1.75, 0, -0.55], [2.65, 0, 0.45], [3.45, 0, -0.35]][i]);
      obj.position.copy(home); obj.rotation.y = -Math.PI / 2 + 0.45; this.scene.add(obj);
      obj.userData.armPose = -0.3;
      this.units.push({ side: 'party', id: m.id, name: PARTY_DEFS[m.id].name, ref: m, lv: m.lv, ...s, maxhp: s.hp, maxmp: s.mp, hp: m.hp, mp: m.mp, fear: m.fear || 0, status: {}, obj, home, alive: m.hp > 0 });
    });
    const count = {};
    enemyIds.forEach((eid, i) => {
      const d = ENEMIES[eid]; count[eid] = (count[eid] || 0) + 1;
      const obj = buildEnemy(d.model);
      const n = enemyIds.length; const home = d.boss ? new THREE.Vector3(-2.6, 0, -0.3) : new THREE.Vector3(-1.9 - i * 0.85 + (n - 1) * 0.4, 0, ((i % 2) ? 0.55 : -0.45) + (n > 2 && i === 2 ? 0.3 : 0));
      obj.position.copy(home); obj.rotation.y = Math.PI / 2 - 0.45; this.scene.add(obj);
      const suffix = enemyIds.filter(x => x === eid).length > 1 ? ' ' + 'ABCD'[count[eid] - 1] : '';
      this.units.push({ side: 'enemy', id: eid, d, name: d.name + suffix, lv: 1, hp: d.hp, maxhp: d.hp, mp: 0, maxmp: 0, atk: d.atk, def: d.def, mag: d.mag, spd: d.spd, weak: d.weak, resist: d.resist, fear: 0, status: {}, obj, home, alive: true });
    });
    for (const u of this.units) {
      u.ct = Math.round(this.delay(u, 1) * rand(0.4, 1));
      if (u.side === 'party' && !u.alive) { u.obj.rotation.z = Math.PI / 2; u.obj.position.y = 0.25; }
    }
  }

  delay(u, rank) { return Math.round((1200 / (u.spd + 6)) * rank); }

  get party() { return this.units.filter(u => u.side === 'party'); }
  get enemies() { return this.units.filter(u => u.side === 'enemy'); }
  alive(side) { return this.units.filter(u => u.side === side && u.alive); }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? clamp(45 / aspect, 45, 85) : 45;
    this.camera.updateProjectionMatrix();
  }

  // ---------- UI ----------
  renderStatus() {
    const el = $('party-status'); el.innerHTML = '';
    for (const u of this.party) {
      const row = document.createElement('div'); row.className = 'pstat' + (u.alive ? '' : ' ko') + (this.active === u ? ' active' : '') + (u.fear >= 100 ? ' panic' : '');
      row.innerHTML = `<div class="pn" style="color:${PARTY_DEFS[u.id].color}">${u.name}<span class="st">${u.status.poison ? '☠' : ''}${u.status.barrier ? '◈' : ''}${u.status.brave ? '⚔' : ''}${u.fear >= 100 ? '!' : ''}</span></div>
        <div class="bars"><div class="bar hp"><i style="width:${u.hp / u.maxhp * 100}%"></i><b>${u.hp}/${u.maxhp}</b></div>
        <div class="bar mp"><i style="width:${u.maxmp ? u.mp / u.maxmp * 100 : 0}%"></i><b>${u.mp}</b></div>
        <div class="bar fear"><i style="width:${u.fear}%"></i></div></div>`;
      el.appendChild(row);
    }
    const ord = $('turn-order'); ord.innerHTML = '';
    for (const u of this.predictOrder(8)) {
      const c = document.createElement('div'); c.className = 'chip ' + u.side + (u === this.active ? ' now' : '');
      c.textContent = u.side === 'party' ? u.name : (u.d.short || u.d.name) + ((u.name.match(/ [A-D]$/) || [''])[0]);
      if (u.side === 'party') c.style.borderColor = PARTY_DEFS[u.id].color;
      ord.appendChild(c);
    }
  }
  predictOrder(n) {
    const sim = this.units.filter(u => u.alive).map(u => ({ u, ct: u === this.active ? this.delay(u, 1) : u.ct }));
    const out = []; if (this.active) out.push(this.active);
    while (out.length < n && sim.length) {
      sim.sort((a, b) => a.ct - b.ct); const s = sim[0]; const m = s.ct;
      sim.forEach(x => x.ct -= m); out.push(s.u); s.ct = this.delay(s.u, 1);
    }
    return out;
  }
  async banner(text, cls = '') { const b = $('battle-msg'); b.textContent = text; b.className = 'show ' + cls; await sleep(750); }
  hideBanner() { $('battle-msg').className = ''; }

  popup(u, text, cls) {
    const v = new THREE.Vector3(); u.obj.getWorldPosition(v); v.y += u.d && u.d.boss ? 3.2 : 1.9; v.project(this.camera);
    const el = document.createElement('div'); el.className = 'dmg ' + cls; el.textContent = text;
    el.style.left = ((v.x + 1) / 2 * innerWidth + rand(-15, 15)) + 'px'; el.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
    document.body.appendChild(el); setTimeout(() => el.remove(), 1300);
  }

  burst(pos, color, n = 24, spread = 1.2, up = 1) {
    const mat = new THREE.SpriteMaterial({ map: glow(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(mat.clone()); s.position.copy(pos); s.scale.setScalar(rand(0.15, 0.4));
      s.userData.v = new THREE.Vector3(rand(-1, 1) * spread, rand(0, 2) * up, rand(-1, 1) * spread); s.userData.life = rand(0.5, 0.9); s.userData.max = s.userData.life;
      this.scene.add(s); this.particles.push(s);
    }
    const l = new THREE.PointLight(color, 25, 6, 2); l.position.copy(pos); this.scene.add(l);
    this.tween(0.4, t => { l.intensity = 25 * (1 - t); if (t >= 1) this.scene.remove(l); });
  }

  // ---------- Animation ----------
  async lunge(actor, target) {
    const from = actor.obj.position.clone(), to = target.obj.position.clone().lerp(from, 0.38); to.y = 0;
    const rig = actor.obj.userData.rig;
    await this.tween(0.22, t => { actor.obj.position.lerpVectors(from, to, t * t); actor.moving = true; });
    actor.moving = false;
    if (rig && rig.arms[1]) await this.tween(0.12, t => { rig.arms[1].rotation.x = -2.4 + t * 3.2; });
  }
  async goHome(actor) {
    const from = actor.obj.position.clone();
    actor.moving = true; await this.tween(0.25, t => actor.obj.position.lerpVectors(from, actor.home, t)); actor.moving = false;
  }
  shake(u) {
    const base = u.home.clone(); const flash = [];
    u.obj.traverse(o => { if (o.isMesh && o.material.emissive) flash.push(o.material); });
    flash.forEach(m => m.emissive.setHex(0xff2020));
    this.tween(0.3, t => { u.obj.position.x = base.x + Math.sin(t * 40) * 0.08 * (1 - t); if (t > 0.4) flash.forEach(m => m.emissive.setHex(0)); });
  }
  async cast(actor, color) {
    const p = actor.obj.position.clone(); p.y = 1.2; this.burst(p, color, 14, 0.4, 0.6); await sleep(350);
  }

  // ---------- Effekte ----------
  calc(att, tgt, power, stat, element, fixed) {
    let base = stat === 'fixed' ? fixed * power * 2 : att[stat] * power * 2;
    if (att.status.brave) base *= 1.3;
    if (att.fear >= 100) base *= 0.8;
    if (att.phase2) base *= 1.2;
    let dmg = base - tgt.def * (stat === 'mag' ? 0.5 : 1);
    dmg *= rand(0.9, 1.1);
    let mult = 1; if (tgt.weak && tgt.weak.includes(element)) mult = 1.5; if (tgt.resist && tgt.resist.includes(element)) mult = 0.5;
    dmg *= mult;
    const crit = stat === 'atk' && Math.random() < 0.08; if (crit) dmg *= 1.6;
    if (tgt.defending) dmg *= 0.5; if (tgt.status.barrier) dmg *= 0.5;
    return { dmg: Math.max(1, Math.round(dmg)), crit, mult };
  }
  async damage(tgt, r) {
    tgt.hp = Math.max(0, tgt.hp - r.dmg); this.shake(tgt);
    this.popup(tgt, r.dmg + (r.crit ? '!' : ''), (r.crit ? 'crit ' : '') + (r.mult > 1 ? 'weak' : r.mult < 1 ? 'resist' : ''));
    if (r.mult > 1) setTimeout(() => this.popup(tgt, 'SCHWÄCHE', 'tag'), 150);
    sfx.hit(); this.renderStatus();
    if (tgt.hp <= 0) await this.kill(tgt);
  }
  async kill(u) {
    u.alive = false; u.status = {};
    if (u.side === 'enemy') {
      sfx.death(); const o = u.obj; const y0 = o.position.y;
      this.burst(o.position.clone().add(new THREE.Vector3(0, 1, 0)), 0x400010, 30, 0.8, 1.5);
      this.tween(0.9, t => { o.position.y = y0 - t * 1.5; o.rotation.z = t * 0.6; o.scale.setScalar((u.d.boss ? 1 : 1) * (1 - t * 0.6)); if (t >= 1) o.visible = false; });
      for (const p of this.alive('party')) this.addFear(p, -8, true);
    } else {
      sfx.death(); const o = u.obj; this.tween(0.5, t => { o.rotation.z = t * Math.PI / 2; o.position.y = t * 0.25; });
      this.popup(u, 'K.O.', 'tag');
      for (const p of this.alive('party')) this.addFear(p, 12);
    }
    this.renderStatus();
  }
  addFear(u, amt, quiet) {
    if (u.side !== 'party' || !u.alive) return;
    if (amt > 0) { if (u.status.barrier) amt *= 0.5; if (u.status.brave) amt *= 0.5; }
    const before = u.fear; u.fear = clamp(Math.round(u.fear + amt), 0, 100);
    if (!quiet && amt > 0) this.popup(u, '+' + Math.round(u.fear - before) + ' Furcht', 'fear');
    if (before < 100 && u.fear >= 100) { this.popup(u, 'PANIK!', 'tag'); sfx.heartbeat(); }
    this.renderStatus();
  }
  heal(u, amt) { if (!u.alive) return; const h = Math.min(u.maxhp - u.hp, Math.round(amt)); u.hp += h; this.popup(u, '+' + h, 'heal'); this.renderStatus(); }

  // ---------- Hauptschleife ----------
  async run(enemyIds, opts = {}) {
    this.buildStage(opts.floor); this.makeCombatants(enemyIds);
    const boss = enemyIds.some(e => ENEMIES[e].boss);
    $('battle-ui').classList.remove('hidden'); this.active = null; this.renderStatus();
    startBattleMusic(boss); this.intro = 0;
    // Kamerafahrt
    await this.tween(1.2, t => { this.camAngle = 1.0 - t * 0.85; this.camDist = 10 - t * 4.3; });
    await this.banner(boss ? this.enemies[0].name : (enemyIds.length > 1 ? 'Gegner tauchen auf!' : this.enemies[0].name + ' greift an!'), boss ? 'boss' : '');
    this.hideBanner();
    let result = null;
    while (!result) {
      if (!this.alive('enemy').length) { result = 'win'; break; }
      if (!this.alive('party').length) { result = 'lose'; break; }
      const live = this.units.filter(u => u.alive);
      live.sort((a, b) => a.ct - b.ct); const actor = live[0]; const m = actor.ct;
      live.forEach(u => u.ct -= m);
      this.active = actor; actor.defending = false; let rank = 1;
      // Rundenbeginn-Effekte
      for (const k of ['barrier', 'brave']) if (actor.status[k]) { actor.status[k]--; if (!actor.status[k]) delete actor.status[k]; }
      if (actor.status.poison && actor.alive) {
        const r = { dmg: Math.max(1, Math.round(actor.maxhp * 0.07)), mult: 1 }; this.popup(actor, 'Gift', 'tag'); await sleep(250); await this.damage(actor, r);
        if (!actor.alive) { this.active = null; continue; }
      }
      if (actor.side === 'party') actor.fear = clamp(actor.fear - 3, 0, 100);
      this.renderStatus();
      if (actor.side === 'party') {
        if (actor.fear >= 100 && Math.random() < 0.45) {
          sfx.heartbeat(); await this.banner(actor.name + ' zittert vor Angst …', 'fear'); this.hideBanner(); actor.fear = clamp(actor.fear - 15, 0, 100);
        } else {
          const r = await this.playerTurn(actor); if (r === 'flee') { result = 'flee'; break; } rank = r || 1;
        }
      } else rank = await this.enemyTurn(actor);
      actor.ct = this.delay(actor, rank);
      this.active = null; this.renderStatus();
      await sleep(200);
    }
    this.marker.visible = false;
    $('cmd').innerHTML = '';
    const out = await this.finish(result, enemyIds);
    stopBattleMusic();
    $('battle-ui').classList.add('hidden');
    return out;
  }

  async playerTurn(u) {
    const cmdEl = $('cmd'); this.renderStatus();
    const st = this.game.state;
    while (true) {
      const ammo = st.inv.munition || 0;
      const c = await choose(cmdEl, [
        { label: PARTY_DEFS[u.id].attackName, desc: 'Normaler Angriff.' },
        { label: 'Techniken', desc: 'Besondere Fähigkeiten (MP).' },
        { label: 'Gegenstand', desc: 'Einen Gegenstand benutzen.', disabled: !Object.keys(st.inv).some(k => ITEMS[k].kind === 'use' && st.inv[k] > 0) },
        { label: 'Verteidigen', desc: 'Halbiert Schaden und senkt Furcht. Schneller wieder dran.' },
        { label: 'Fliehen', desc: 'Versuchen zu entkommen.', disabled: this.enemies.some(e => e.d.boss) },
      ], { cancelable: false, title: u.name + (u.id === 'kaito' ? ` · Munition ${ammo}` : ''), cls: 'cmd' });
      if (c === 0) {
        const t = await this.pickTarget('enemy'); if (!t) continue;
        await this.doAttack(u, t); return 1;
      }
      if (c === 1) {
        const list = skillsFor(u.id, u.lv);
        const items = list.map(k => { const s = SKILLS[k]; const ok = u.mp >= s.mp && (!s.ammo || (st.inv.munition || 0) >= s.ammo); return { label: s.name, right: s.ammo ? `${s.ammo} Mun.` : `${s.mp} MP`, desc: s.desc + (s.element && s.element !== 'phys' ? ` [${ELEMENT_NAMES[s.element]}]` : ''), disabled: !ok }; });
        const i = await choose(cmdEl, items, { title: 'Techniken', cls: 'cmd sub' }); if (i < 0) continue;
        const sk = SKILLS[list[i]]; const tg = await this.pickTarget(sk.target, u); if (!tg) continue;
        await this.doSkill(u, sk, tg); return sk.rank;
      }
      if (c === 2) {
        const keys = Object.keys(st.inv).filter(k => ITEMS[k].kind === 'use' && st.inv[k] > 0);
        const i = await choose(cmdEl, keys.map(k => ({ label: ITEMS[k].name, right: '×' + st.inv[k], desc: ITEMS[k].desc })), { title: 'Gegenstände', cls: 'cmd sub' }); if (i < 0) continue;
        const it = ITEMS[keys[i]]; const tg = await this.pickTarget(it.target, u); if (!tg) continue;
        st.inv[keys[i]]--; if (!st.inv[keys[i]]) delete st.inv[keys[i]];
        await this.useItem(u, it, tg); return 0.9;
      }
      if (c === 3) { u.defending = true; u.fear = clamp(u.fear - 10, 0, 100); this.popup(u, 'Verteidigung', 'tag'); sfx.confirm(); await sleep(300); return 0.6; }
      if (c === 4) {
        const ps = this.alive('party').reduce((a, b) => a + b.spd, 0) / this.alive('party').length, es = this.alive('enemy').reduce((a, b) => a + b.spd, 0) / this.alive('enemy').length;
        if (Math.random() < clamp(0.55 + (ps - es) * 0.04, 0.2, 0.9)) { await this.banner('Flucht gelungen!'); this.hideBanner(); return 'flee'; }
        await this.banner('Flucht gescheitert!', 'fear'); this.hideBanner(); return 1;
      }
    }
  }

  async pickTarget(type, user) {
    if (type === 'self') return [user];
    if (type === 'allEnemies') return this.alive('enemy');
    if (type === 'allAllies') return this.alive('party');
    let pool;
    if (type === 'enemy') pool = this.alive('enemy');
    else if (type === 'ally') pool = this.alive('party');
    else if (type === 'deadAlly') pool = this.party.filter(u => !u.alive);
    if (!pool.length) { sfx.cancel(); return null; }
    const hover = i => { const u = pool[i]; if (!u) return; this.marker.visible = true; this.markTarget = u; };
    const i = await choose($('cmd'), pool.map(u => ({ label: u.name, right: u.side === 'party' ? `${u.hp}/${u.maxhp}` : hpWord(u) })), { title: 'Ziel wählen', cls: 'cmd sub', onHover: hover });
    this.marker.visible = false; this.markTarget = null;
    return i < 0 ? null : [pool[i]];
  }

  async doAttack(u, [t]) {
    await this.banner(PARTY_DEFS[u.id].attackName); this.hideBanner();
    await this.lunge(u, t); u.id === 'rin' ? sfx.slash() : sfx.hit();
    if (Math.random() < 0.05) { this.popup(t, 'Verfehlt', 'tag'); }
    else { const r = this.calc(u, t, 1.0, 'atk', 'phys'); this.burst(t.obj.position.clone().add(new THREE.Vector3(0, 1.1, 0)), 0xffffff, 8, 0.6); await this.damage(t, r); }
    await this.goHome(u);
  }

  async doSkill(u, sk, targets) {
    u.mp -= sk.mp; if (sk.ammo) { const st = this.game.state; st.inv.munition -= sk.ammo; if (st.inv.munition <= 0) delete st.inv.munition; }
    this.renderStatus(); await this.banner(sk.name); this.hideBanner();
    const col = { phys: 0xffffff, feuer: 0xff6a20, heilig: 0xfff6c0, schatten: 0x8a20ff }[sk.element] || 0x60ffb0;
    if (sk.power) {
      const melee = sk.stat === 'atk';
      if (melee && targets.length === 1) await this.lunge(u, targets[0]);
      else if (melee) await this.lunge(u, { obj: { position: new THREE.Vector3(-1.5, 0, 0) } });
      else if (sk.stat === 'fixed') { sfx.shot(); this.burst(u.obj.position.clone().add(new THREE.Vector3(-0.5, 1.1, 0)), 0xffd080, 8, 0.2); await sleep(150); }
      else await this.cast(u, col);
      if (melee) sfx.slash(); if (sk.element === 'feuer') sfx.fire(); if (sk.element === 'heilig') sfx.holy();
      for (const t of targets) {
        if (!t.alive) continue;
        if (sk.stat === 'fixed' && targets.length > 1) { sfx.shot(); await sleep(120); }
        this.burst(t.obj.position.clone().add(new THREE.Vector3(0, 1.1, 0)), col, sk.element === 'phys' ? 10 : 28, 0.9);
        await this.damage(t, this.calc(u, t, sk.power, sk.stat, sk.element, sk.fixed));
      }
      if (melee) await this.goHome(u);
      return;
    }
    await this.cast(u, col);
    for (const t of targets) {
      if (sk.heal) { sfx.heal(); this.burst(t.obj.position.clone().add(new THREE.Vector3(0, 1, 0)), 0x60ffb0, 16, 0.5, 1.5); this.heal(t, u.mag * 3.2 + 30); delete t.status.poison; }
      if (sk.revive) { sfx.heal(); t.alive = true; t.hp = Math.round(t.maxhp * sk.revive); t.obj.rotation.z = 0; t.obj.position.y = 0; this.popup(t, 'Wiederbelebt', 'heal'); t.ct = this.delay(t, 0.5); }
      if (sk.calm) { sfx.holy(); this.burst(t.obj.position.clone().add(new THREE.Vector3(0, 1, 0)), 0xc8b6ff, 14, 0.5, 1.2); t.fear = clamp(t.fear - sk.calm, 0, 100); this.popup(t, '-' + sk.calm + ' Furcht', 'calm'); }
      if (sk.effect === 'barrier') { sfx.magic(); t.status.barrier = 3; this.popup(t, 'Bannkreis', 'calm'); }
      if (sk.effect === 'brave') { sfx.confirm(); t.status.brave = 3; t.fear = clamp(t.fear - 40, 0, 100); this.popup(t, 'Kampfgeist!', 'tag'); }
    }
    this.renderStatus(); await sleep(400);
  }

  async useItem(u, it, [t]) {
    await this.banner(it.name); this.hideBanner();
    if (it.damage) { sfx.holy(); this.burst(t.obj.position.clone().add(new THREE.Vector3(0, 1.1, 0)), 0xbfe6ff, 30, 1); await this.damage(t, { dmg: Math.round(it.damage * (t.weak?.includes('heilig') ? 1.5 : 1) * rand(0.95, 1.05)), mult: t.weak?.includes('heilig') ? 1.5 : 1 }); return; }
    if (it.revive) { sfx.heal(); t.alive = true; t.hp = Math.round(t.maxhp * it.revive); t.obj.rotation.z = 0; t.obj.position.y = 0; this.popup(t, 'Wiederbelebt', 'heal'); t.ct = this.delay(t, 0.5); }
    if (it.heal) { sfx.heal(); this.heal(t, it.heal); }
    if (it.cure) delete t.status.poison;
    if (it.calm) { sfx.holy(); t.fear = clamp(t.fear - it.calm, 0, 100); this.popup(t, '-' + it.calm + ' Furcht', 'calm'); }
    if (it.mp) { sfx.magic(); const m = Math.min(t.maxmp - t.mp, it.mp); t.mp += m; this.popup(t, '+' + m + ' MP', 'calm'); }
    this.renderStatus(); await sleep(400);
  }

  async enemyTurn(e) {
    // Boss: zweite Phase
    if (e.d.boss && !e.phase2 && e.hp < e.maxhp * 0.5) {
      e.phase2 = true; e.spd += 4; sfx.stinger(); this.rim.intensity = 40;
      await this.banner('Kageyama verschmilzt mit den roten Fäden!', 'boss');
      for (const p of this.alive('party')) this.addFear(p, 20);
      this.hideBanner(); return 0.8;
    }
    let moves = e.d.moves.slice();
    const hurtAlly = this.alive('enemy').filter(x => x.hp < x.maxhp * 0.7);
    if (!hurtAlly.length) moves = moves.filter(m => ENEMY_MOVES[m.id].target !== 'allyEnemy');
    const total = moves.reduce((a, b) => a + b.w, 0); let r = Math.random() * total, pick = moves[0];
    for (const m of moves) { r -= m.w; if (r <= 0) { pick = m; break; } }
    const mv = ENEMY_MOVES[pick.id];
    await this.banner(mv.name, 'enemy'); this.hideBanner();
    const party = this.alive('party');
    if (mv.target === 'allyEnemy') {
      const t = hurtAlly.sort((a, b) => a.hp / a.maxhp - b.hp / b.maxhp)[0]; sfx.heal(); this.burst(t.obj.position.clone().add(new THREE.Vector3(0, 1, 0)), 0x40ff60, 14, 0.5); this.heal(t, mv.heal); return 1;
    }
    const targets = mv.target === 'all' ? party : [party[Math.floor(Math.random() * party.length)]];
    if (mv.power) {
      if (mv.stat === 'atk' && targets.length === 1) await this.lunge(e, targets[0]);
      else { e.obj.scale.multiplyScalar(1.08); await sleep(200); e.obj.scale.multiplyScalar(1 / 1.08); }
      if (mv.element === 'schatten') sfx.magic(); else sfx.slash();
      for (const t of targets) {
        this.burst(t.obj.position.clone().add(new THREE.Vector3(0, 1, 0)), mv.element === 'schatten' ? 0x8a20ff : 0xff2030, 10, 0.6);
        await this.damage(t, this.calc(e, t, mv.power, mv.stat, mv.element));
        if (t.alive && mv.poison && Math.random() < mv.poison) { t.status.poison = 1; this.popup(t, 'Vergiftet', 'tag'); }
        if (t.alive && mv.fear) this.addFear(t, mv.fear);
      }
      if (mv.stat === 'atk' && targets.length === 1) await this.goHome(e);
    } else if (mv.fear) {
      if (pick.id === 'kichern') sfx.giggle(); else sfx.scream();
      this.rim.intensity = 50; setTimeout(() => this.rim.intensity = e.phase2 ? 40 : 18, 500);
      for (const t of targets) this.addFear(t, mv.fear);
      await sleep(500);
    }
    this.renderStatus();
    return 1;
  }

  async finish(result, enemyIds) {
    const st = this.game.state;
    // Werte zurückschreiben
    for (const u of this.party) { u.ref.hp = u.alive ? u.hp : 0; u.ref.mp = u.mp; u.ref.fear = u.fear; }
    if (result === 'win') {
      victoryJingle();
      const exp = enemyIds.reduce((a, id) => a + ENEMIES[id].exp, 0);
      const drops = [];
      for (const id of enemyIds) for (const [it, ch] of ENEMIES[id].drop) if (Math.random() < ch) { const n = it === 'munition' ? 2 + Math.floor(Math.random() * 3) : 1; st.inv[it] = (st.inv[it] || 0) + n; drops.push(ITEMS[it].name + (n > 1 ? ' ×' + n : '')); }
      const lines = [];
      for (const u of this.party) {
        if (!u.alive) { u.ref.hp = 1; continue; }
        const m = u.ref; m.exp += exp; let up = false;
        while (m.exp >= expForLevel(m.lv)) {
          m.exp -= expForLevel(m.lv); const before = skillsFor(m.id, m.lv); m.lv++; up = true;
          const s = statsFor(m.id, m.lv); m.hp = Math.min(s.hp, m.hp + Math.round(s.hp * 0.3)); m.mp = Math.min(s.mp, m.mp + 6);
          const learned = skillsFor(m.id, m.lv).filter(k => !before.includes(k));
          lines.push(`${u.name} erreicht Stufe ${m.lv}!` + (learned.length ? ` Neu: ${learned.map(k => SKILLS[k].name).join(', ')}` : ''));
        }
        if (up) sfx.levelup();
      }
      const box = $('result'); box.innerHTML = `<h3>Sieg</h3><p>Erfahrung: +${exp}</p>${drops.length ? `<p>Gefunden: ${drops.join(', ')}</p>` : ''}${lines.map(l => `<p class="lv">${l}</p>`).join('')}<div class="hint">Weiter ▶</div>`;
      box.classList.add('show');
      await new Promise(r => { const f = () => { box.removeEventListener('click', f); removeEventListener('keydown', f); r(); }; setTimeout(() => { box.addEventListener('click', f); addEventListener('keydown', f); }, 500); });
      box.classList.remove('show');
    }
    if (result === 'lose') { await this.banner('Alles wird schwarz …', 'fear'); await sleep(800); this.hideBanner(); }
    // Szene leeren
    for (const p of this.particles) this.scene.remove(p); this.particles = [];
    return result;
  }

  update(dt) {
    this.t += dt;
    for (const tw of this.tweens.slice()) { tw.t += dt; const k = Math.min(1, tw.t / tw.dur); tw.fn(k); if (k >= 1) { this.tweens.splice(this.tweens.indexOf(tw), 1); tw.r(); } }
    for (const p of this.particles.slice()) {
      p.userData.life -= dt; p.position.addScaledVector(p.userData.v, dt); p.userData.v.y -= dt * 1.5;
      p.material.opacity = p.userData.life / p.userData.max;
      if (p.userData.life <= 0) { this.scene.remove(p); p.material.dispose(); this.particles.splice(this.particles.indexOf(p), 1); }
    }
    if (this.units) for (const u of this.units) if (u.alive) animateRig(u.obj, this.t + u.home.z, !!u.moving);
    if (this.ash) { this.ash.rotation.y += dt * 0.02; this.ash.position.y = Math.sin(this.t * 0.3) * 0.2; }
    // Kamera: langsames Schwenken (cinematisch)
    const a = (this.camAngle ?? 0.15) + Math.sin(this.t * 0.15) * 0.12, d = (this.camDist ?? 5.7) * (this.camera.aspect < 1 ? 1.15 : 1);
    const focus = this.active ? this.active.obj.position : new THREE.Vector3(0, 0, 0);
    this.camFocus = (this.camFocus || new THREE.Vector3()).lerp(new THREE.Vector3(focus.x * 0.25, 1.0, focus.z * 0.2), 0.04);
    this.camera.position.set(Math.sin(a) * d + 0.3, 2.6 + Math.sin(this.t * 0.2) * 0.15, Math.cos(a) * d);
    this.camera.lookAt(this.camFocus);
    if (this.marker.visible && this.markTarget) { const p = this.markTarget.obj.position; this.marker.position.set(p.x, (this.markTarget.d?.boss ? 3.6 : 2.2) + Math.sin(this.t * 6) * 0.08, p.z); this.marker.rotation.y += dt * 3; }
  }
}

function hpWord(u) { const r = u.hp / u.maxhp; return r > 0.75 ? 'unverletzt' : r > 0.4 ? 'verletzt' : r > 0.15 ? 'schwer verletzt' : 'am Ende'; }
