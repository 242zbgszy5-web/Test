// Spieldaten: Figuren, Fähigkeiten, Gegner, Gegenstände, Dokumente
export const ELEMENT_NAMES = { phys: 'Physisch', feuer: 'Feuer', heilig: 'Heilig', schatten: 'Schatten' };

export const PARTY_DEFS = {
  rin: {
    name: 'Rin', full: 'Rin Asakura', role: 'Schwertkämpferin',
    color: '#e0566b', hair: 0x1b1b2a, outfit: 0x7a1f2b, skin: 0xffe0cc, eye: '#c2324a',
    base: { hp: 130, mp: 24, atk: 17, def: 9, mag: 6, spd: 12 },
    grow: { hp: 16, mp: 3, atk: 3, def: 1.6, mag: 0.8, spd: 0.6 },
    attackName: 'Katana', learn: { iai: 1, kampfgeist: 1, tsuki: 3, mondschnitt: 5 },
  },
  kaito: {
    name: 'Kaito', full: 'Kaito Mizuhara', role: 'Sanitäter',
    color: '#5aa0e0', hair: 0x6b4a2e, outfit: 0x2c3e57, skin: 0xf6d2b8, eye: '#3d6fb0',
    base: { hp: 110, mp: 30, atk: 11, def: 8, mag: 10, spd: 10 },
    grow: { hp: 13, mp: 4, atk: 1.8, def: 1.4, mag: 1.6, spd: 0.5 },
    attackName: 'Schlagstock', learn: { schuss: 1, erstehilfe: 1, adrenalin: 3, salve: 4 },
  },
  yuki: {
    name: 'Yuki', full: 'Yuki Shirogane', role: 'Onmyōji',
    color: '#c8b6ff', hair: 0xe8ecf5, outfit: 0xf2f2f2, skin: 0xfff0e6, eye: '#8a5cff',
    base: { hp: 95, mp: 48, atk: 8, def: 6, mag: 18, spd: 13 },
    grow: { hp: 11, mp: 6, atk: 1, def: 1.1, mag: 3, spd: 0.7 },
    attackName: 'Fächer', learn: { ofuda: 1, reinigung: 1, bannkreis: 4, seelenlicht: 5 },
  },
};

// target: enemy | allEnemies | ally | allAllies | self | deadAlly
export const SKILLS = {
  iai:         { name: 'Iaijutsu',     mp: 6,  target: 'enemy', power: 1.9, stat: 'atk', element: 'phys', rank: 1.2, desc: 'Blitzschneller Schnitt. Hoher Schaden.' },
  kampfgeist:  { name: 'Kampfgeist',   mp: 5,  target: 'self',  rank: 0.8, effect: 'brave', desc: 'Senkt eigene Furcht um 40 und stärkt den Angriff.' },
  tsuki:       { name: 'Durchstoß',    mp: 8,  target: 'enemy', power: 1.5, stat: 'atk', element: 'phys', rank: 0.7, desc: 'Schneller Stich. Du bist früher wieder dran.' },
  mondschnitt: { name: 'Mondschnitt',  mp: 14, target: 'allEnemies', power: 1.3, stat: 'atk', element: 'phys', rank: 1.3, desc: 'Ein Bogen aus Stahl trifft alle Gegner.' },

  schuss:      { name: 'Pistolenschuss', mp: 0, ammo: 1, target: 'enemy', power: 2.4, stat: 'fixed', fixed: 24, element: 'phys', rank: 1.0, desc: 'Verbraucht 1 Munition. Starker Schaden, trifft immer.' },
  erstehilfe:  { name: 'Erste Hilfe',  mp: 6,  target: 'ally', heal: 1.0, stat: 'mag', rank: 1.0, desc: 'Heilt einen Verbündeten und entgiftet.' },
  adrenalin:   { name: 'Adrenalin',    mp: 14, target: 'deadAlly', revive: 0.4, rank: 1.2, desc: 'Belebt einen gefallenen Verbündeten wieder.' },
  salve:       { name: 'Salve',        mp: 0, ammo: 3, target: 'allEnemies', power: 1.8, stat: 'fixed', fixed: 22, element: 'phys', rank: 1.4, desc: 'Verbraucht 3 Munition. Trifft alle Gegner.' },

  ofuda:       { name: 'Feuer-Ofuda',  mp: 7,  target: 'enemy', power: 1.8, stat: 'mag', element: 'feuer', rank: 1.0, desc: 'Ein brennendes Siegel. Feuerschaden.' },
  reinigung:   { name: 'Reinigung',    mp: 6,  target: 'allAllies', calm: 35, rank: 1.0, desc: 'Senkt die Furcht aller Verbündeten um 35.' },
  bannkreis:   { name: 'Bannkreis',    mp: 12, target: 'allAllies', effect: 'barrier', rank: 1.1, desc: 'Schutzkreis: halbiert Schaden für 3 Züge.' },
  seelenlicht: { name: 'Seelenlicht',  mp: 18, target: 'allEnemies', power: 1.7, stat: 'mag', element: 'heilig', rank: 1.3, desc: 'Heiliges Licht trifft alle Gegner.' },
};

export const ITEMS = {
  heilkraut:   { name: 'Heilkraut',      kind: 'use', target: 'ally', heal: 70, desc: 'Ein bitteres Kraut. Heilt 70 LP.' },
  mischkraut:  { name: 'Kräutermischung', kind: 'use', target: 'ally', heal: 180, cure: true, desc: 'Heilt 180 LP und entgiftet.' },
  beruhigung:  { name: 'Beruhigungsmittel', kind: 'use', target: 'ally', calm: 60, desc: 'Senkt die Furcht um 60.' },
  riechsalz:   { name: 'Riechsalz',      kind: 'use', target: 'deadAlly', revive: 0.3, desc: 'Weckt eine bewusstlose Person auf.' },
  weihwasser:  { name: 'Weihwasser',     kind: 'use', target: 'enemy', damage: 90, element: 'heilig', desc: 'Heiliger Schaden gegen einen Gegner.' },
  aether:      { name: 'Räucherstäbchen', kind: 'use', target: 'ally', mp: 25, desc: 'Stellt 25 MP wieder her.' },
  munition:    { name: 'Munition',       kind: 'ammo', desc: 'Patronen für Kaitos Pistole.' },
  schluessel_station: { name: 'Schlüssel „Station B“', kind: 'key', desc: 'Ein rostiger Schlüssel mit einem Anhänger: Station B.' },
  schluessel_keller:  { name: 'Kellerschlüssel', kind: 'key', desc: 'Schwer, kalt. Jemand hat „NICHT ÖFFNEN“ eingeritzt.' },
  medaillon:   { name: 'Silbermedaillon', kind: 'key', desc: 'Ein Medaillon mit dem Bild eines Mädchens. Es fühlt sich warm an.' },
};

export const ENEMIES = {
  ghul: {
    name: 'Ghul', model: 'ghul', hp: 85, atk: 14, def: 5, mag: 4, spd: 8, exp: 20,
    weak: ['feuer', 'heilig'], resist: [],
    moves: [ { id: 'kratzen', w: 5 }, { id: 'biss', w: 3 }, { id: 'stoehnen', w: 2 } ],
    drop: [['heilkraut', 0.3], ['munition', 0.25]],
  },
  puppe: {
    name: 'Porzellanpuppe', short: 'Puppe', model: 'puppe', hp: 55, atk: 11, def: 4, mag: 12, spd: 15, exp: 16,
    weak: ['feuer'], resist: ['schatten'],
    moves: [ { id: 'nadel', w: 4 }, { id: 'kichern', w: 3 }, { id: 'fluch', w: 2 } ],
    drop: [['beruhigung', 0.3], ['aether', 0.2]],
  },
  hund: {
    name: 'Schattenhund', short: 'Hund', model: 'hund', hp: 70, atk: 16, def: 4, mag: 4, spd: 17, exp: 22,
    weak: ['heilig'], resist: ['schatten'],
    moves: [ { id: 'zerfleischen', w: 5 }, { id: 'knurren', w: 2 } ],
    drop: [['munition', 0.35]],
  },
  schwester: {
    name: 'Gesichtslose Schwester', short: 'Schwester', model: 'schwester', hp: 120, atk: 13, def: 7, mag: 15, spd: 10, exp: 34,
    weak: ['heilig'], resist: ['schatten'],
    moves: [ { id: 'injektion', w: 4 }, { id: 'pflege', w: 2 }, { id: 'wispern', w: 3 } ],
    drop: [['mischkraut', 0.35], ['riechsalz', 0.2]],
  },
  chefarzt: {
    name: 'Direktor Kageyama', short: 'Kageyama', model: 'boss', hp: 1100, atk: 22, def: 10, mag: 20, spd: 11, exp: 300, boss: true,
    weak: ['heilig'], resist: ['schatten'],
    moves: [ { id: 'skalpell', w: 4 }, { id: 'sezieren', w: 3 }, { id: 'wahnsinn', w: 2 }, { id: 'faeden', w: 2 } ],
    drop: [],
  },
};

// Gegnerangriffe
export const ENEMY_MOVES = {
  kratzen:    { name: 'Kratzen', target: 'one', power: 1.0, stat: 'atk', element: 'phys' },
  biss:       { name: 'Fauliger Biss', target: 'one', power: 1.25, stat: 'atk', element: 'phys', poison: 0.35 },
  stoehnen:   { name: 'Klagendes Stöhnen', target: 'all', fear: 14 },
  nadel:      { name: 'Nadelstich', target: 'one', power: 1.0, stat: 'atk', element: 'phys' },
  kichern:    { name: 'Kichern im Dunkeln', target: 'all', fear: 18 },
  fluch:      { name: 'Puppenfluch', target: 'one', power: 1.2, stat: 'mag', element: 'schatten', fear: 8 },
  zerfleischen:{ name: 'Zerfleischen', target: 'one', power: 1.3, stat: 'atk', element: 'phys' },
  knurren:    { name: 'Knurren', target: 'one', fear: 20 },
  injektion:  { name: 'Verseuchte Injektion', target: 'one', power: 0.9, stat: 'atk', element: 'phys', poison: 0.7 },
  pflege:     { name: 'Grausame Pflege', target: 'allyEnemy', heal: 45 },
  wispern:    { name: 'Wispern', target: 'one', fear: 28, power: 0.6, stat: 'mag', element: 'schatten' },
  skalpell:   { name: 'Skalpell', target: 'one', power: 1.35, stat: 'atk', element: 'phys' },
  sezieren:   { name: 'Sezieren', target: 'all', power: 0.85, stat: 'atk', element: 'phys' },
  wahnsinn:   { name: 'Visionen des Wahnsinns', target: 'all', power: 0.7, stat: 'mag', element: 'schatten', fear: 22 },
  faeden:     { name: 'Rote Fäden', target: 'one', power: 1.0, stat: 'mag', element: 'schatten', poison: 0.6, fear: 10 },
};

export const DOCS = {
  pfleger: { title: 'Notizbuch eines Pflegers', text: '14. Oktober\nDer Direktor hat wieder die Kinder aus Station B in den Keller bringen lassen. Er nennt es „Therapie“.\n\n17. Oktober\nNachts hört man sie singen. Immer dasselbe Lied. Ich habe die Tür zur Station abgeschlossen und den Schlüssel in der Bibliothek versteckt – hinter den Büchern über Vögel.\n\n19. Oktober\nIch höre es jetzt auch tagsüber.' },
  patient: { title: 'Krankenakte Nr. 113', text: 'Patientin: Shirogane, Hana (9 Jahre)\nDiagnose: „Spirituelle Unruhe“\n\nBehandlung durch Dir. Kageyama persönlich. Die Patientin spricht von einem „weißen Schatten“, der sie beschützt. Medaillon wurde konfisziert und im Schwesternzimmer verwahrt.\n\nNachtrag (andere Handschrift): SIE IST NOCH DA UNTEN.' },
  direktor: { title: 'Brief des Direktors', text: 'An den Vorstand,\n\nmeine Forschung steht kurz vor dem Durchbruch. Der Schmerz ist der Schlüssel – die Seele löst sich vom Körper, wenn das Leid groß genug ist. Was zurückbleibt, ist formbar.\n\nIch selbst werde der Erste sein, der beides vereint.\n\n– Dr. R. Kageyama' },
  yuki: { title: 'Yukis Notiz', text: 'Hana, wenn du das liest: Ich bin gekommen, um dich zu holen. Egal, was sie mit dir gemacht haben.\n\nDie Ofuda halten die Geister fern – solange meine Kraft reicht.' },
};

export function expForLevel(lv) { return Math.floor(28 * Math.pow(lv, 1.65)); }
