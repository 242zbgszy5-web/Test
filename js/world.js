// Aufbau der Räume (3D) und Erkundungs-Steuerung mit festen Kameras
import * as THREE from 'three';
import { ROOMS } from './rooms.js';
import { TEX, toon, buildHero, buildEnemy, animateRig } from './toon.js';
import { readMove, input } from './input.js';
import { sfx } from './audio.js';

const std = (opts) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05, ...opts });
const MAT = {
  wood: () => std({ map: TEX.wood(), color: 0x8a6a50 }),
  darkwood: () => std({ map: TEX.wood(), color: 0x4a3426 }),
  metal: () => std({ color: 0x8a9096, roughness: 0.5, metalness: 0.6 }),
  rust: () => std({ color: 0x6a4a3a, roughness: 0.7, metalness: 0.4 }),
  cloth: () => std({ color: 0xc8c4b4, roughness: 1 }),
  black: () => std({ color: 0x0c0c0e }),
};
function mesh(geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m; }

function wallPos(room, side, p, inset = 0) {
  const [W, D] = room.size;
  if (side === 'n') return { x: p, z: -D / 2 + inset, rot: 0 };
  if (side === 's') return { x: p, z: D / 2 - inset, rot: Math.PI };
  if (side === 'w') return { x: -W / 2 + inset, z: p, rot: Math.PI / 2 };
  return { x: W / 2 - inset, z: p, rot: -Math.PI / 2 };
}

export class World {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
    this.roomGroup = new THREE.Group(); this.scene.add(this.roomGroup);
    this.player = buildHero('rin', game.defs.rin); this.scene.add(this.player);
    // Taschenlampe
    this.flash = new THREE.SpotLight(0xfff1d6, 30, 14, 0.5, 0.55, 1.6);
    this.flash.castShadow = true; this.flash.shadow.mapSize.set(512, 512); this.flash.shadow.bias = -0.002; this.flash.shadow.normalBias = 0.008;
    this.flash.position.set(0.25, 1.35, 0.2); this.player.add(this.flash);
    this.flashTarget = new THREE.Object3D(); this.flashTarget.position.set(0, 0.2, 5); this.player.add(this.flashTarget); this.flash.target = this.flashTarget;
    this.player.userData.armPose = -0.9;
    this.t = 0; this.stepT = 0; this.moveBasis = null; this.activeCam = -1;
    this.dust = this.makeDust(); this.scene.add(this.dust);
  }

  makeDust() {
    const n = 220, g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - .5) * 14; pos[i * 3 + 1] = Math.random() * 4; pos[i * 3 + 2] = (Math.random() - .5) * 14; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ color: 0xbbaa99, size: 0.025, transparent: true, opacity: 0.5, depthWrite: false }));
  }

  dispose() {
    this.roomGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && !o.material.map) o.material.dispose?.(); });
    this.scene.remove(this.roomGroup); this.roomGroup = new THREE.Group(); this.scene.add(this.roomGroup);
  }

  load(roomId, spawn) {
    this.dispose();
    const R = ROOMS[roomId]; this.room = R; this.roomId = roomId;
    const [W, D] = R.size, H = R.wallH, G = this.roomGroup, flags = this.game.state.flags;
    this.colliders = []; this.interact = []; this.enemies = []; this.flickers = []; this.sparkles = [];
    this.scene.fog = new THREE.FogExp2(0x040507, R.fog);
    this.scene.background = new THREE.Color(0x020203);
    G.add(new THREE.HemisphereLight(0x6070a0, 0x201510, R.hemi));
    this.flash.intensity = R.dark ? 45 : 22;

    // Boden, Wände, Decke
    const floorTex = TEX[R.floor]().clone(); floorTex.needsUpdate = true; floorTex.repeat.set(W / 2, D / 2);
    const floor = mesh(new THREE.PlaneGeometry(W, D), std({ map: floorTex, roughness: R.floor === 'tiles' ? 0.35 : 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.castShadow = false; G.add(floor);
    const ceil = mesh(new THREE.PlaneGeometry(W, D), std({ color: 0x15130f })); ceil.rotation.x = Math.PI / 2; ceil.position.y = H; G.add(ceil);
    for (const side of ['n', 's', 'w', 'e']) {
      const len = side === 'n' || side === 's' ? W : D;
      const tex = TEX[R.wall]().clone(); tex.needsUpdate = true; tex.repeat.set(len / 2.5, H / 2.5);
      const wp = wallPos(R, side, 0);
      const wall = mesh(new THREE.PlaneGeometry(len, H), std({ map: tex }), wp.x, H / 2, wp.z); wall.rotation.y = wp.rot; wall.castShadow = false; G.add(wall);
      // Sockelleiste
      const base = mesh(new THREE.BoxGeometry(len, 0.9, 0.06), std({ map: TEX.wood(), color: 0x5a4030 }), wp.x, 0.45, wp.z); base.rotation.y = wp.rot; base.translateZ(0.03); G.add(base);
    }
    // Wandgrenzen
    const m = 0.35;
    this.bounds = { x0: -W / 2 + m, x1: W / 2 - m, z0: -D / 2 + m, z1: D / 2 - m };

    // Licht
    for (const L of R.lights || []) {
      if (L.type === 'moon') {
        const d = new THREE.DirectionalLight(0x7a90c8, 1.3); d.position.set(...L.from); d.target.position.set(0, 0, 0);
        d.castShadow = true; d.shadow.mapSize.set(1024, 1024); const s = Math.max(W, D) / 1.6;
        Object.assign(d.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.5, far: 30 }); d.shadow.bias = -0.001; d.shadow.normalBias = 0.008;
        G.add(d, d.target); continue;
      }
      const p = new THREE.PointLight(L.color, L.power, 12, 1.6); p.position.set(L.x, L.y, L.z); G.add(p);
      this.flickers.push({ light: p, base: L.power, f: L.flicker, phase: Math.random() * 10 });
      const bulbMat = new THREE.MeshBasicMaterial({ color: L.color });
      if (L.type === 'chandelier') {
        const ring = mesh(new THREE.TorusGeometry(0.8, 0.04, 6, 24), MAT.metal(), L.x, L.y, L.z); ring.rotation.x = Math.PI / 2; G.add(ring);
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; G.add(mesh(new THREE.SphereGeometry(0.06, 6, 6), bulbMat, L.x + Math.cos(a) * 0.8, L.y + 0.08, L.z + Math.sin(a) * 0.8)); }
        G.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, H - L.y), MAT.black(), L.x, (H + L.y) / 2, L.z));
      } else if (L.type === 'oplamp') {
        const lamp = mesh(new THREE.CylinderGeometry(0.2, 0.6, 0.3, 16), MAT.metal(), L.x, L.y, L.z); G.add(lamp);
        const disc = mesh(new THREE.CircleGeometry(0.55, 16), bulbMat, L.x, L.y - 0.16, L.z); disc.rotation.x = Math.PI / 2; G.add(disc);
        const sp = new THREE.SpotLight(L.color, 40, 10, 0.6, 0.4, 1.5); sp.position.set(L.x, L.y - 0.2, L.z); sp.target.position.set(L.x, 0, L.z); sp.castShadow = true; sp.shadow.mapSize.set(1024, 1024); sp.shadow.normalBias = 0.008; G.add(sp, sp.target);
        this.flickers.push({ light: sp, base: 40, f: L.flicker, phase: 1 });
      } else {
        G.add(mesh(new THREE.SphereGeometry(0.07, 8, 8), bulbMat, L.x, L.y, L.z));
        G.add(mesh(new THREE.ConeGeometry(0.25, 0.15, 12, 1, true), MAT.metal(), L.x, L.y + 0.08, L.z));
        G.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, H - L.y), MAT.black(), L.x, (H + L.y) / 2, L.z));
      }
    }
    // Fenster
    for (const w of R.windows || []) {
      const wp = wallPos(R, w.side, w.p, 0.02);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(w.w, w.h), new THREE.MeshBasicMaterial({ color: w.stained ? 0x6a3050 : 0x2a3a5a }));
      glass.position.set(wp.x, 2.2, wp.z); glass.rotation.y = wp.rot; G.add(glass);
      if (w.stained) { const inner = new THREE.Mesh(new THREE.CircleGeometry(w.w * 0.3, 12), new THREE.MeshBasicMaterial({ color: 0xeeeeff })); inner.position.copy(glass.position); inner.rotation.y = wp.rot; inner.translateZ(0.005); G.add(inner); }
      for (const dx of [-1, 0, 1]) { const bar = mesh(new THREE.BoxGeometry(0.05, w.h, 0.05), MAT.black(), wp.x, 2.2, wp.z); bar.rotation.y = wp.rot; bar.translateX(dx * w.w / 2); G.add(bar); }
      const hbar = mesh(new THREE.BoxGeometry(w.w, 0.05, 0.05), MAT.black(), wp.x, 2.2, wp.z); hbar.rotation.y = wp.rot; G.add(hbar);
      const sill = mesh(new THREE.BoxGeometry(w.w + 0.2, 0.08, 0.2), MAT.wood(), wp.x, 2.2 - w.h / 2, wp.z); sill.rotation.y = wp.rot; G.add(sill);
    }

    for (const p of R.props || []) this.buildProp(p);

    // Türen
    for (const d of R.doors) {
      const wp = wallPos(R, d.side, d.p, 0.03), w = d.big ? 2.4 : 1.3, h = d.big ? 3.2 : 2.4;
      const grp = new THREE.Group(); grp.position.set(wp.x, 0, wp.z); grp.rotation.y = wp.rot; G.add(grp);
      const frameMat = MAT.darkwood();
      grp.add(mesh(new THREE.BoxGeometry(w + 0.25, 0.18, 0.12), frameMat, 0, h + 0.09, 0));
      for (const s of [-1, 1]) grp.add(mesh(new THREE.BoxGeometry(0.14, h, 0.12), frameMat, s * (w / 2 + 0.06), h / 2, 0));
      const metalDoor = R.floor === 'concrete' || d.id === 'n' && this.roomId === 'korridor';
      const panel = mesh(new THREE.BoxGeometry(w, h, 0.06), metalDoor ? MAT.rust() : MAT.wood(), 0, h / 2, 0); grp.add(panel);
      if (d.big) grp.add(mesh(new THREE.BoxGeometry(0.03, h, 0.08), MAT.black(), 0, h / 2, 0.01));
      for (const yy of [0.25, 0.7]) grp.add(mesh(new THREE.BoxGeometry(w * 0.7, h * 0.3, 0.02), metalDoor ? MAT.metal() : MAT.darkwood(), 0, h * yy, 0.04));
      grp.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), std({ color: 0xc9a227, metalness: 0.8, roughness: 0.3 }), w * 0.38, h * 0.45, 0.08));
      if (d.big) { const chain = mesh(new THREE.TorusGeometry(0.4, 0.03, 6, 12), MAT.metal(), 0, 1.3, 0.1); grp.add(chain); }
      const ip = wallPos(R, d.side, d.p, 0.7);
      this.interact.push({ kind: 'door', door: d, x: ip.x, z: ip.z, r: 1.0, label: d.label });
    }
    // Speicherpunkt
    if (R.save) this.buildAltar(R.save.x, R.save.z);
    // Gegenstände
    for (const it of R.items || []) {
      if (flags[it.flag]) continue;
      const s = this.makeSparkle(it.x, it.y ?? 0.5, it.z, it.hidden); this.interact.push({ kind: 'item', item: it, x: it.x, z: it.z, r: 1.1, obj: s, label: 'Untersuchen' });
    }
    for (const dc of R.docs || []) {
      const paper = mesh(new THREE.PlaneGeometry(0.28, 0.36), std({ color: 0xe8e0c8 }), dc.x, (dc.y ?? 0.02) + 0.01, dc.z); paper.rotation.x = -Math.PI / 2; paper.rotation.z = Math.random(); G.add(paper);
      const s = flags[dc.flag] ? null : this.makeSparkle(dc.x, (dc.y ?? 0) + 0.15, dc.z, false, 0x9ac8ff);
      this.interact.push({ kind: 'doc', doc: dc, x: dc.x, z: dc.z, r: 1.1, obj: s, label: 'Lesen' });
    }
    for (const ex of R.examine || []) { if (ex.unless && flags[ex.unless]) continue; this.interact.push({ kind: 'examine', ex, x: ex.x, z: ex.z, r: 1.3, label: 'Untersuchen' }); }

    // Gegner
    for (const e of R.enemies || []) {
      if (flags['def_' + e.id]) continue; if (e.requires && !flags[e.requires]) continue;
      const model = buildEnemy(this.game.enemyDefs[e.group[0]].model);
      if (e.group[0] === 'chefarzt') model.scale.setScalar(0.9);
      model.position.set(e.x, 0, e.z); G.add(model);
      this.enemies.push({ def: e, obj: model, wp: 0, stun: 0, alert: false });
    }

    // Spieler platzieren
    if (spawn) { this.player.position.set(spawn.x, 0, spawn.z); this.player.rotation.y = spawn.rot ?? 0; }
    this.dust.position.set(0, 0, 0);
    this.activeCam = -1; this.moveBasis = null; this.updateCamera(true);
  }

  spawnAtDoor(doorId) {
    const d = this.room.doors.find(d => d.id === doorId); const ip = wallPos(this.room, d.side, d.p, 1.0);
    const dir = { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 }[d.side];
    return { x: ip.x, z: ip.z, rot: dir };
  }

  addCollider(x, z, w, d, rot = 0) {
    const r = Math.round((rot % Math.PI) / (Math.PI / 2)) % 2 !== 0; if (r) [w, d] = [d, w];
    this.colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  }

  buildProp(p) {
    const G = this.roomGroup, R = this.room; const g = new THREE.Group(); g.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0); g.rotation.y = p.rot || 0;
    switch (p.t) {
      case 'pillar': {
        const geo = p.sq ? new THREE.BoxGeometry(0.7, R.wallH, 0.7) : new THREE.CylinderGeometry(0.35, 0.4, R.wallH, 14);
        g.add(mesh(geo, std({ map: p.sq ? TEX.concrete() : TEX.plaster(), color: 0xbbb6a8 }), 0, R.wallH / 2, 0));
        g.add(mesh(new THREE.BoxGeometry(0.95, 0.3, 0.95), std({ color: 0x77736a }), 0, 0.15, 0));
        this.addCollider(p.x, p.z, 0.85, 0.85); break;
      }
      case 'desk': {
        g.add(mesh(new THREE.BoxGeometry(p.w, 0.08, p.d), MAT.wood(), 0, 0.8, 0));
        g.add(mesh(new THREE.BoxGeometry(p.w - 0.1, 0.72, p.d - 0.1), MAT.darkwood(), 0, 0.38, 0));
        this.addCollider(p.x, p.z, p.w, p.d, p.rot); break;
      }
      case 'chair': {
        const w = MAT.darkwood(); g.add(mesh(new THREE.BoxGeometry(0.45, 0.05, 0.45), w, 0, 0.45, 0)); g.add(mesh(new THREE.BoxGeometry(0.45, 0.55, 0.05), w, 0, 0.72, -0.2));
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mesh(new THREE.BoxGeometry(0.04, 0.45, 0.04), w, a * 0.2, 0.22, b * 0.2));
        this.addCollider(p.x, p.z, 0.5, 0.5); break;
      }
      case 'bench': {
        const w = MAT.wood(); g.add(mesh(new THREE.BoxGeometry(1.8, 0.06, 0.45), w, 0, 0.45, 0)); g.add(mesh(new THREE.BoxGeometry(1.8, 0.45, 0.05), w, 0, 0.72, -0.22));
        for (const a of [-0.8, 0.8]) g.add(mesh(new THREE.BoxGeometry(0.06, 0.45, 0.4), MAT.darkwood(), a, 0.22, 0));
        this.addCollider(p.x, p.z, 1.8, 0.55, p.rot); break;
      }
      case 'wheelchair': {
        const met = MAT.metal(); for (const s of [-1, 1]) { const wh = mesh(new THREE.TorusGeometry(0.3, 0.025, 6, 16), met, s * 0.28, 0.32, 0); wh.rotation.y = Math.PI / 2; g.add(wh); }
        g.add(mesh(new THREE.BoxGeometry(0.5, 0.06, 0.45), std({ color: 0x3a2020 }), 0, 0.5, 0)); g.add(mesh(new THREE.BoxGeometry(0.5, 0.5, 0.05), std({ color: 0x3a2020 }), 0, 0.78, -0.22));
        this.addCollider(p.x, p.z, 0.75, 0.75); break;
      }
      case 'gurney': {
        g.add(mesh(new THREE.BoxGeometry(0.7, 0.08, 1.9), MAT.metal(), 0, 0.75, 0)); g.add(mesh(new THREE.BoxGeometry(0.65, 0.06, 1.8), MAT.cloth(), 0, 0.81, 0));
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.75), MAT.metal(), a * 0.3, 0.37, b * 0.85));
        const st = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.6), new THREE.MeshBasicMaterial({ map: TEX.blood(), transparent: true })); st.rotation.x = -Math.PI / 2; st.position.y = 0.85; g.add(st);
        this.addCollider(p.x, p.z, 0.75, 1.95, p.rot); break;
      }
      case 'bed': {
        g.add(mesh(new THREE.BoxGeometry(0.95, 0.1, 2.0), MAT.metal(), 0, 0.5, 0)); g.add(mesh(new THREE.BoxGeometry(0.9, 0.18, 1.95), MAT.cloth(), 0, 0.64, 0));
        g.add(mesh(new THREE.BoxGeometry(0.5, 0.1, 0.3), std({ color: 0xe0dccc }), 0, 0.78, -0.75));
        g.add(mesh(new THREE.BoxGeometry(0.95, 0.7, 0.05), MAT.metal(), 0, 0.75, -1.0));
        if (Math.random() < 0.6) { const st = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.7), new THREE.MeshBasicMaterial({ map: TEX.blood(), transparent: true })); st.rotation.x = -Math.PI / 2; st.position.set(0, 0.74, 0.2); g.add(st); }
        this.addCollider(p.x, p.z, 1.0, 2.05, p.rot); break;
      }
      case 'curtain': {
        const c = mesh(new THREE.PlaneGeometry(1.8, 2.0, 12, 1), std({ color: 0x8ea89a, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), 0, 1.2, 0);
        const pos = c.geometry.attributes.position; for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 8) * 0.06); c.geometry.computeVertexNormals();
        g.add(c); const rod = mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.9), MAT.metal(), 0, 2.25, 0); rod.rotation.z = Math.PI / 2; g.add(rod);
        this.addCollider(p.x, p.z, 1.8, 0.1, p.rot); break;
      }
      case 'shelf': {
        g.add(mesh(new THREE.BoxGeometry(p.w, 2.8, 0.5), MAT.darkwood(), 0, 1.4, 0));
        const books = new THREE.Mesh(new THREE.PlaneGeometry(p.w - 0.1, 2.6), std({ map: TEX.books(), roughness: 1 })); books.position.set(0, 1.4, 0.26); g.add(books);
        const back = books.clone(); back.rotation.y = Math.PI; back.position.z = -0.26; g.add(back);
        this.addCollider(p.x, p.z, p.w, 0.55, p.rot); break;
      }
      case 'cabinet': {
        g.add(mesh(new THREE.BoxGeometry(0.9, 1.9, 0.5), std({ color: 0x7c8a86, metalness: 0.4, roughness: 0.6 }), 0, 0.95, 0));
        g.add(mesh(new THREE.BoxGeometry(0.02, 1.7, 0.02), MAT.black(), 0, 0.95, 0.26));
        this.addCollider(p.x, p.z, 0.9, 0.55, p.rot); break;
      }
      case 'crates': {
        g.add(mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), MAT.wood(), 0, 0.4, 0)); const c2 = mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), MAT.wood(), 0.1, 1.1, 0.05); c2.rotation.y = 0.4; g.add(c2);
        this.addCollider(p.x, p.z, 0.85, 0.85); break;
      }
      case 'plant': {
        g.add(mesh(new THREE.CylinderGeometry(0.25, 0.18, 0.45, 10), std({ color: 0x5a3a2a }), 0, 0.22, 0));
        for (let i = 0; i < 5; i++) { const l = mesh(new THREE.ConeGeometry(0.06, 0.8, 4), std({ color: 0x2a2a18 }), 0, 0.7, 0); l.rotation.set(Math.random() - .5, 0, (Math.random() - .5) * 1.5); g.add(l); }
        this.addCollider(p.x, p.z, 0.5, 0.5); break;
      }
      case 'blood': {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(p.s * (p.trail ? 0.6 : 1), p.s * (p.trail ? 2.5 : 1)), new THREE.MeshStandardMaterial({ map: TEX.blood(), transparent: true, roughness: 0.2, depthWrite: false }));
        b.rotation.x = -Math.PI / 2; b.rotation.z = Math.random() * 6; b.position.y = 0.012; b.receiveShadow = true; g.add(b); break;
      }
      case 'papers': {
        for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3), std({ color: 0xd8d0b8 })); s.rotation.x = -Math.PI / 2; s.rotation.z = Math.random() * 6; s.position.set((Math.random() - .5) * 0.8, 0.015 + i * 0.001, (Math.random() - .5) * 0.8); s.receiveShadow = true; g.add(s); } break;
      }
      case 'books': {
        for (let i = 0; i < 4; i++) { const b = mesh(new THREE.BoxGeometry(0.2, 0.05, 0.28), std({ color: [0x5a1a1a, 0x1a3a2a, 0x3a2a1a, 0x1a1a3a][i] }), (Math.random() - .5) * .6, 0.03 + (i % 2) * 0.05, (Math.random() - .5) * .6); b.rotation.y = Math.random() * 3; g.add(b); } break;
      }
      case 'candles': {
        for (let i = 0; i < 5; i++) { const h = 0.1 + Math.random() * 0.2; const x = (Math.random() - .5) * 0.4, z = (Math.random() - .5) * 0.4; g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, h, 8), std({ color: 0xeee6d0 }), x, h / 2, z)); const fl = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffb040 })); fl.position.set(x, h + 0.03, z); g.add(fl); }
        const l = new THREE.PointLight(0xff9040, 1.6, 4, 2); l.position.set(0, 0.5, 0); g.add(l); this.flickers.push({ light: l, base: 1.6, f: 0.3, phase: Math.random() * 9 }); break;
      }
      case 'painting': {
        const wp = wallPos(R, p.side, p.p, 0.04); g.position.set(wp.x, p.y, wp.z); g.rotation.y = wp.rot;
        g.add(mesh(new THREE.BoxGeometry(1.3, 1.6, 0.06), std({ color: 0x6a5020, metalness: 0.5 }), 0, 0, 0));
        const c = document.createElement('canvas'); c.width = 128; c.height = 160; const x = c.getContext('2d');
        x.fillStyle = '#2a2018'; x.fillRect(0, 0, 128, 160); x.fillStyle = '#c8b090'; x.beginPath(); x.ellipse(64, 65, 30, 38, 0, 0, 7); x.fill();
        x.fillStyle = '#1a1410'; x.fillRect(30, 105, 68, 60); x.fillStyle = '#000'; x.fillRect(46, 55, 14, 8); x.fillRect(68, 55, 14, 8);
        x.strokeStyle = '#300'; x.lineWidth = 3; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(40 + Math.random() * 50, 50); x.lineTo(40 + Math.random() * 50, 70); x.stroke(); }
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
        const pic = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.4), std({ map: t })); pic.position.z = 0.035; g.add(pic); break;
      }
      case 'cage': {
        const met = MAT.rust(); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.2), met, -0.5 + i * 0.2, 0.6, s * 0.4));
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.2), met, s * 0.5, 0.6, -0.3 + i * 0.2));
        g.add(mesh(new THREE.BoxGeometry(1.05, 0.04, 0.85), met, 0, 1.2, 0)); this.addCollider(p.x, p.z, 1.1, 0.9); break;
      }
      case 'optable': {
        g.add(mesh(new THREE.BoxGeometry(0.8, 0.12, 2.1), MAT.metal(), 0, 0.9, 0)); g.add(mesh(new THREE.CylinderGeometry(0.15, 0.3, 0.85, 10), MAT.metal(), 0, 0.42, 0));
        const st = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.4), new THREE.MeshBasicMaterial({ map: TEX.blood(), transparent: true })); st.rotation.x = -Math.PI / 2; st.position.y = 0.97; g.add(st);
        for (const s of [-1, 1]) g.add(mesh(new THREE.TorusGeometry(0.08, 0.02, 4, 8), std({ color: 0x3a2a1a }), s * 0.38, 0.97, 0.5));
        this.addCollider(p.x, p.z, 0.85, 2.15, p.rot); break;
      }
      case 'threads': {
        const wp = wallPos(R, p.side, p.p, 0.1); g.position.set(wp.x, 0, wp.z); g.rotation.y = wp.rot;
        const mat = new THREE.MeshBasicMaterial({ color: 0xb01020 }); const n = p.wide ? 26 : 14, span = p.wide ? 5 : 2.2;
        for (let i = 0; i < n; i++) {
          const a = new THREE.Vector3((Math.random() - .5) * span, Math.random() * 3, 0), b = new THREE.Vector3((Math.random() - .5) * span, Math.random() * 3, 0.05);
          const curve = new THREE.QuadraticBezierCurve3(a, new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2 - 0.4, 0.15), b);
          g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.012, 4), mat));
        }
        g.userData.threads = true; if (this.game.state.flags.threads_open && !p.wide && this.roomId === 'keller') g.visible = false;
        this.threadsObj = g; break;
      }
    }
    G.add(g);
  }

  buildAltar(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    g.add(mesh(new THREE.BoxGeometry(1.4, 0.9, 0.7), std({ map: TEX.wood(), color: 0x6a4a3a }), 0, 0.45, 0));
    g.add(mesh(new THREE.BoxGeometry(1.5, 0.05, 0.8), std({ color: 0x7a1a20 }), 0, 0.92, 0));
    const lantern = mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.35, 8), std({ color: 0xffeecc, emissive: 0xff8844, emissiveIntensity: 1.5, transparent: true, opacity: 0.9 }), 0, 1.15, 0); g.add(lantern);
    g.add(mesh(new THREE.ConeGeometry(0.18, 0.12, 8), MAT.black(), 0, 1.38, 0));
    for (const s of [-1, 1]) { g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.25, 8), std({ color: 0xeee6d0 }), s * 0.5, 1.07, 0)); const f = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffb040 })); f.position.set(s * 0.5, 1.23, 0); g.add(f); }
    const l = new THREE.PointLight(0xff9a50, 4, 6, 1.8); l.position.set(0, 1.4, 0.3); g.add(l); this.flickers.push({ light: l, base: 4, f: 0.12, phase: 3 });
    this.roomGroup.add(g); this.addCollider(x, z, 1.5, 0.8);
    this.interact.push({ kind: 'save', x, z: z + 0.5, r: 1.2, label: 'Seelenlaterne' });
    this.lantern = lantern;
  }

  makeSparkle(x, y, z, faint, color = 0xfff0a0) {
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: faint ? 0.35 : 0.9 }));
    s.position.set(x, y, z); this.roomGroup.add(s); this.sparkles.push(s); return s;
  }

  removeInteract(it) { this.interact = this.interact.filter(i => i !== it); if (it.obj) { it.obj.visible = false; this.sparkles = this.sparkles.filter(s => s !== it.obj); } }

  collide(x, z) {
    const r = 0.3, b = this.bounds;
    x = Math.min(b.x1, Math.max(b.x0, x)); z = Math.min(b.z1, Math.max(b.z0, z));
    for (const c of this.colliders) {
      if (x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r) {
        const dl = x - (c.x0 - r), dr = (c.x1 + r) - x, du = z - (c.z0 - r), dd = (c.z1 + r) - z;
        const m = Math.min(dl, dr, du, dd);
        if (m === dl) x = c.x0 - r; else if (m === dr) x = c.x1 + r; else if (m === du) z = c.z0 - r; else z = c.z1 + r;
      }
    }
    return [x, z];
  }

  updateCamera(force) {
    const p = this.player.position; const cams = this.room.cameras;
    let idx = cams.findIndex(c => !c.zone || (p.x >= c.zone[0] && p.x <= c.zone[2] && p.z >= c.zone[1] && p.z <= c.zone[3]));
    if (idx < 0) idx = this.activeCam >= 0 ? this.activeCam : 0;
    if (idx !== this.activeCam || force) {
      this.activeCam = idx; const c = cams[idx];
      this.camera.position.set(...c.pos); this.camLook = new THREE.Vector3(...c.look); this.camera.lookAt(this.camLook);
    }
    // leichtes "Atmen" der Kamera und dezentes Mitschwenken
    const c = cams[this.activeCam];
    const look = new THREE.Vector3(...c.look).lerp(new THREE.Vector3(p.x, 0.8, p.z), 0.25);
    this.camLook.lerp(look, 0.05);
    this.camera.position.set(c.pos[0] + Math.sin(this.t * 0.4) * 0.03, c.pos[1] + Math.sin(this.t * 0.6) * 0.02, c.pos[2]);
    this.camera.lookAt(this.camLook);
  }

  nearestInteract() {
    const p = this.player.position, f = new THREE.Vector3(Math.sin(this.player.rotation.y), 0, Math.cos(this.player.rotation.y));
    let best = null, bd = 1e9;
    for (const it of this.interact) {
      const dx = it.x - p.x, dz = it.z - p.z, d = Math.hypot(dx, dz);
      if (d > it.r + 0.4) continue;
      const facing = (dx * f.x + dz * f.z) / (d || 1);
      const score = d - facing * 0.6; if (facing < -0.2 && d > 0.6) continue;
      if (score < bd) { bd = score; best = it; }
    }
    return best;
  }

  // Rückgabe: Ereignis-Objekt oder null
  update(dt, controllable) {
    this.t += dt;
    for (const fl of this.flickers) {
      const n = Math.sin(this.t * 13 + fl.phase) * Math.sin(this.t * 7.3 + fl.phase * 2);
      const off = fl.f > 0.4 && Math.sin(this.t * 1.7 + fl.phase) > 0.85 && Math.random() < 0.5;
      fl.light.intensity = off ? fl.base * 0.05 : fl.base * (1 - fl.f * 0.5 + n * fl.f * 0.5);
    }
    for (const s of this.sparkles) { s.rotation.y += dt * 2; s.scale.setScalar(1 + Math.sin(this.t * 4) * 0.25); }
    if (this.lantern) this.lantern.material.emissiveIntensity = 1.3 + Math.sin(this.t * 3) * 0.3;
    this.dust.rotation.y += dt * 0.01; this.dust.position.y = Math.sin(this.t * 0.2) * 0.1;

    let moving = false, running = false;
    const P = this.player;
    if (controllable) {
      const mv = readMove(); const mag = Math.hypot(mv.x, mv.y);
      if (mag > 0.15) {
        if (!this.moveBasis) {
          const f = new THREE.Vector3(); this.camera.getWorldDirection(f); f.y = 0; f.normalize();
          this.moveBasis = { f, r: new THREE.Vector3(-f.z, 0, f.x) };
        }
        const { f, r } = this.moveBasis;
        const dx = r.x * mv.x - f.x * mv.y, dz = r.z * mv.x - f.z * mv.y;
        running = input.run; const sp = (running ? 4.0 : 2.1) * Math.min(1, mag);
        const target = Math.atan2(dx, dz); let d = target - P.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
        P.rotation.y += d * Math.min(1, dt * 12);
        const [nx, nz] = this.collide(P.position.x + dx / (Math.hypot(dx, dz) || 1) * sp * dt * Math.min(1, mag * 1.3), P.position.z + dz / (Math.hypot(dx, dz) || 1) * sp * dt * Math.min(1, mag * 1.3));
        P.position.x = nx; P.position.z = nz; moving = true;
        this.stepT += dt * (running ? 1.9 : 1.1); if (this.stepT > 0.5) { this.stepT = 0; sfx.step(this.room.dark); }
      } else this.moveBasis = null;
    }
    animateRig(P, this.t, moving, running ? 1.4 : 0.8);
    this.updateCamera(false);

    // Gegner-KI
    let encounter = null;
    for (const e of this.enemies) {
      const o = e.obj, def = e.def; const kind = def.group[0];
      const speed = { ghul: 1.3, puppe: 1.9, hund: 3.1, schwester: 1.2 }[kind] || 1.2;
      const dx = P.position.x - o.position.x, dz = P.position.z - o.position.z, dist = Math.hypot(dx, dz);
      let tx, tz, sp;
      if (e.stun > 0) { e.stun -= dt; animateRig(o, this.t, false); continue; }
      if (dist < (kind === 'hund' ? 7 : 5) && controllable) { e.alert = true; }
      if (e.alert && controllable) { tx = P.position.x; tz = P.position.z; sp = speed; if (dist > 9) e.alert = false; }
      else { const w = def.patrol[e.wp]; tx = w[0]; tz = w[1]; sp = 0.8; if (Math.hypot(tx - o.position.x, tz - o.position.z) < 0.2) e.wp = (e.wp + 1) % def.patrol.length; }
      const ex = tx - o.position.x, ez = tz - o.position.z, el = Math.hypot(ex, ez);
      let mv = false;
      if (el > 0.05 && controllable) {
        const [nx, nz] = this.collide(o.position.x + ex / el * sp * dt, o.position.z + ez / el * sp * dt);
        o.position.x = nx; o.position.z = nz; mv = true;
        const rot = Math.atan2(ex, ez); let d = rot - o.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); o.rotation.y += d * Math.min(1, dt * 6);
      }
      animateRig(o, this.t, mv);
      if (dist < 0.95 && controllable && !encounter) encounter = { type: 'battle', enemy: e };
    }
    if (encounter) return encounter;

    // Raum-Ereignisse
    if (controllable) for (const ev of this.room.events || []) {
      if (this.game.state.flags[ev.flag]) continue;
      const p = P.position; const z = ev.zone;
      if (p.x >= z[0] && p.x <= z[2] && p.z >= z[1] && p.z <= z[3]) return { type: 'event', ev };
    }
    return null;
  }
}
