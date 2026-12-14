// Lanternfall Shrine — the rules engine. Pure game state and resolution: movement
// (Dijkstra over terrain costs), line of sight past pillars, the damage preview that
// explains every modifier, abilities and combos, and the rust-moth AI. Rendering and
// input live elsewhere; this file only mutates state and queues visual effects.

import { COLS, ROWS, TERRAIN, KEEPERS, MOTHS, MAPS, HEART } from './data.js';

export const G = {
  mapIdx: 0, rows: [], units: [], phase: 'player', turn: 1,
  selectedId: null, abilityMode: null, hover: null, log: [],
  floaters: [], particles: [], projectiles: [], shake: 0,
  banner: null, stats: { kills: 0, shots: 0, hits: 0, combos: 0 },
  seed: 20261214, busy: false, shot: null, onSound: null, message: '',
};

let uidSeq = 1;
export function rng() { // mulberry32, seeded so screenshot scenes are deterministic
  G.seed |= 0; G.seed = (G.seed + 0x6D2B79F5) | 0;
  let t = Math.imul(G.seed ^ (G.seed >>> 15), 1 | G.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const terrainAt = (x, y) => TERRAIN[G.rows[y][x]];
export const glyphAt = (x, y) => G.rows[y][x];
export const unitAt = (x, y) => G.units.find(u => u.hp > 0 && u.x === x && u.y === y) || null;
export const byId = id => G.units.find(u => u.uid === id) || null;
export const keepers = () => G.units.filter(u => u.side === 'keeper' && u.hp > 0);
export const moths = () => G.units.filter(u => u.side === 'moth' && u.hp > 0);
export const heart = () => G.units.find(u => u.side === 'heart');
export const selected = () => byId(G.selectedId);

export function log(text, kind = '') {
  G.log.push({ text, kind });
  if (G.log.length > 60) G.log.shift();
}
function sound(name) { if (G.onSound) G.onSound(name); }
export function floater(x, y, text, color = '#fff', big = false) {
  G.floaters.push({ x, y, text, color, big, t: 0, life: big ? 1.6 : 1.15 });
}
export function burst(x, y, color, n = 14, speed = 2.6) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = (0.4 + rng()) * speed;
    G.particles.push({ x: x + 0.5, y: y + 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.2,
                       t: 0, life: 0.5 + rng() * 0.6, color, r: 2 + rng() * 3.5 });
  }
}
export function banner(text, sub = '', color = '#ffd98a') {
  G.banner = { text, sub, color, t: 0, life: 1.7 };
}

// ---------- setup ----------
function makeUnit(side, def, x, y, kindId) {
  return { uid: uidSeq++, side, kindId, name: def.name, title: def.title || def.blurb || '',
    glyph: def.glyph, color: def.color, dark: def.dark, x, y, px: x, py: y,
    hp: def.hp, max: def.hp, move: def.move || 0, moveLeft: def.move || 0,
    atk: def.atk || 0, range: def.range || 1, speed: def.speed || 0,
    weapon: def.weapon || '', ability: def.ability || null, brain: def.brain || '',
    blurb: def.blurb || '', acted: false, cd: 0, marked: false, soaked: false,
    flash: 0, pathAnim: [], lunge: 0, lungeDx: 0, lungeDy: 0 };
}

export function loadMap(idx, carryHp = null) {
  const map = MAPS[idx];
  G.mapIdx = idx; G.rows = map.rows; G.units = []; G.turn = 1;
  G.phase = 'player'; G.abilityMode = null; G.busy = false;
  G.floaters = []; G.particles = []; G.projectiles = [];
  KEEPERS.forEach((def, i) => {
    const [x, y] = map.keepers[i];
    const u = makeUnit('keeper', def, x, y, def.id);
    if (carryHp && carryHp[def.id] != null) u.hp = Math.min(u.max, carryHp[def.id] + 9); // shrine rest
    G.units.push(u);
  });
  const heartUnit = makeUnit('heart',
    { name: HEART.name, glyph: '♥', color: '#ffd166', dark: '#8a5a00', hp: HEART.hp, move: 0, atk: 0, range: 0, speed: 0 },
    map.heart[0], map.heart[1], 'heart');
  heartUnit.title = 'If the heart goes dark, the shrine falls.';
  G.units.push(heartUnit);
  for (const [kind, x, y] of map.moths) G.units.push(makeUnit('moth', MOTHS[kind], x, y, kind));
  G.selectedId = keepers()[0].uid;
  log(map.name + ' — ' + map.objective, 'sys');
  return map;
}

export function newGame() {
  G.stats = { kills: 0, shots: 0, hits: 0, combos: 0 };
  G.log = []; G.seed = 20261214;
  loadMap(0);
  banner('MAP 1 · THE SUNKEN COURT', 'Defeat every rust-moth — keep the heart lit');
}

// ---------- movement & sight ----------
export function reachable(unit) {
  const best = new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, path: [[unit.x, unit.y]] }]]);
  const queue = [best.get(key(unit.x, unit.y))];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const t = terrainAt(nx, ny);
      if (t.blocks) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ.uid !== unit.uid) continue;
      const cost = cur.cost + t.cost;
      if (cost > unit.moveLeft) continue;
      const prev = best.get(key(nx, ny));
      if (!prev || cost < prev.cost) {
        const node = { x: nx, y: ny, cost, path: [...cur.path, [nx, ny]] };
        best.set(key(nx, ny), node); queue.push(node);
      }
    }
  }
  best.delete(key(unit.x, unit.y));
  return best;
}

export function hasLine(a, b) { // pillars block shots; sample the segment tile by tile
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 4;
  for (let i = 1; i < steps; i++) {
    const x = Math.round(a.x + (b.x - a.x) * i / steps);
    const y = Math.round(a.y + (b.y - a.y) * i / steps);
    if ((x !== a.x || y !== a.y) && (x !== b.x || y !== b.y) && terrainAt(x, y).blocks) return false;
  }
  return true;
}
export const inRange = (a, b, range) => dist(a, b) <= range && (range <= 1 || hasLine(a, b));

// ---------- the damage preview: every modifier, named ----------
// This is the heart of the tactics feel: the player always sees WHY a shot is good
// or bad before committing — high ground, reed cover, a flank, a lantern mark.
export function preview(attacker, defender) {
  const mods = [];
  let hit = 85; mods.push(['Base accuracy', '85%']);
  let dmg = attacker.atk; mods.push([attacker.weapon || 'Attack', dmg + ' dmg']);
  if (terrainAt(attacker.x, attacker.y).high) { hit += 15; dmg += 2; mods.push(['Lantern steps (high ground)', '+15% hit, +2 dmg']); }
  if (terrainAt(defender.x, defender.y).cover && attacker.range > 1) {
    hit -= 25; mods.push(['Reed cover vs ranged', '-25% hit']);
  }
  const flanker = G.units.find(u => u.hp > 0 && u.side === attacker.side && u.uid !== attacker.uid
    && u.side !== 'heart' && dist(u, defender) === 1);
  if (flanker) { hit += 10; dmg += 2; mods.push(['Flanked by ' + flanker.name, '+10% hit, +2 dmg']); }
  if (defender.marked) { dmg += 4; mods.push(['Lantern Mark (combo)', '+4 dmg']); }
  if (defender.soaked) { dmg += 3; mods.push(['Soaked lantern', '+3 dmg']); }
  if (terrainAt(defender.x, defender.y).hazard) mods.push(['Standing in floodwater', '4 dmg / turn']);
  hit = Math.max(5, Math.min(100, hit));
  return { hit, dmg, critDmg: Math.ceil(dmg * 1.5), crit: 10, mods,
           lethal: dmg >= defender.hp, flanker: flanker ? flanker.name : null };
}

// ---------- damage & death ----------
export function applyDamage(target, amount, source, why = '') {
  if (target.hp <= 0) return;
  target.hp = Math.max(0, target.hp - amount);
  target.flash = 1;
  floater(target.x, target.y - 0.35, '-' + amount, target.side === 'keeper' ? '#ff8a7a' : '#ffd166', amount >= 12);
  burst(target.x, target.y, target.color, amount >= 12 ? 22 : 12);
  if (amount >= 12) G.shake = Math.max(G.shake, 7);
  log(source + ' hits ' + target.name + ' for ' + amount + (why ? ' (' + why + ')' : '') + '.', target.side === 'keeper' ? 'bad' : 'good');
  if (target.hp <= 0) {
    burst(target.x, target.y, '#ffffff', 26, 3.6);
    if (target.side === 'moth') { G.stats.kills++; log(target.name + ' bursts into rust and feathers!', 'good'); sound('kill'); }
    else if (target.side === 'keeper') { log(target.name + "'s lantern goes out…", 'bad'); sound('down'); }
    else log('THE SHRINE HEART GOES DARK.', 'bad');
  }
  checkEnd();
}

export function checkEnd() {
  if (G.phase === 'won' || G.phase === 'lost') return;
  if (heart().hp <= 0 || keepers().length === 0) {
    G.phase = 'lost'; banner('THE SHRINE GOES DARK', 'Press R to relight and try again', '#ff8a7a'); sound('lose');
  } else if (moths().length === 0) {
    if (G.mapIdx >= MAPS.length - 1) {
      G.phase = 'won'; banner('THE SHRINE BURNS BRIGHT', 'All three maps cleared — the flood recedes', '#a7f3a1'); sound('win');
    } else {
      G.phase = 'mapclear';
      banner('MAP CLEARED!', 'Keepers rest by the heart (+9 HP). Click to sail to ' + MAPS[G.mapIdx + 1].name, '#a7f3a1');
      sound('win');
    }
  }
}

export function advanceMap() {
  const carry = {};
  for (const u of G.units) if (u.side === 'keeper') carry[u.kindId] = u.hp;
  const map = loadMap(G.mapIdx + 1, carry);
  banner(map.name.toUpperCase(), map.objective);
}

// ---------- player actions ----------
export function doMove(unit, node) {
  unit.moveLeft -= node.cost;
  unit.pathAnim = node.path.slice(1).map(([x, y]) => ({ x, y }));
  unit.x = node.x; unit.y = node.y;
  sound('move');
  const t = terrainAt(unit.x, unit.y);
  log(unit.name + ' moves to ' + t.name.toLowerCase() + (t.high ? ' — high ground!' : t.cover ? ' — in cover.' : '.'), '');
}

export function doAttack(attacker, defender) {
  const p = preview(attacker, defender);
  attacker.acted = true; attacker.lunge = 1;
  attacker.lungeDx = Math.sign(defender.x - attacker.x); attacker.lungeDy = Math.sign(defender.y - attacker.y);
  if (attacker.side === 'keeper') G.stats.shots++;
  if (attacker.range > 1) {
    G.projectiles.push({ x: attacker.x + 0.5, y: attacker.y + 0.5, tx: defender.x + 0.5, ty: defender.y + 0.5, t: 0, color: attacker.color });
    sound('shoot');
  } else sound('hit');
  const roll = Math.floor(rng() * 100) + 1;
  if (roll > p.hit) {
    const why = terrainAt(defender.x, defender.y).cover && attacker.range > 1
      ? 'reed cover (-25%) swallowed the shot'
      : 'rolled ' + roll + ' vs ' + p.hit + '%';
    floater(defender.x, defender.y - 0.35, 'MISS', '#bfe9ff', true);
    log(attacker.name + ' misses ' + defender.name + ' — ' + why + '.', attacker.side === 'keeper' ? 'bad' : 'good');
    sound('miss');
    return { hit: false };
  }
  if (attacker.side === 'keeper') G.stats.hits++;
  const crit = rng() * 100 < p.crit;
  const combo = defender.marked || defender.soaked || !!p.flanker;
  if (combo && attacker.side === 'keeper') G.stats.combos++;
  applyDamage(defender, crit ? p.critDmg : p.dmg, attacker.name,
    [crit ? 'CRITICAL' : '', defender.marked ? 'mark combo' : '', p.flanker ? 'flank' : ''].filter(Boolean).join(', '));
  if (defender.soaked) defender.soaked = false;
  return { hit: true, crit };
}

export function doAbility(unit, tx, ty) {
  const ab = unit.ability;
  const target = unitAt(tx, ty);
  unit.cd = ab.cd; unit.acted = true; G.abilityMode = null;
  if (ab.id === 'shove' && target) {
    const dx = Math.sign(target.x - unit.x), dy = Math.sign(target.y - unit.y);
    let nx = target.x, ny = target.y, steps = 0;
    for (let i = 0; i < 2; i++) {
      const cx = nx + dx, cy = ny + dy;
      if (!inBounds(cx, cy) || terrainAt(cx, cy).blocks || unitAt(cx, cy)) break;
      nx = cx; ny = cy; steps++;
    }
    target.pathAnim = [{ x: nx, y: ny }]; target.x = nx; target.y = ny;
    sound('shove'); G.shake = Math.max(G.shake, 4);
    if (terrainAt(nx, ny).hazard) {
      target.soaked = true; G.stats.combos++;
      floater(nx, ny - 0.4, 'INTO THE FLOOD!', '#7ad7ff', true);
      applyDamage(target, 6, unit.name + "'s shove", 'floodwater + soaked');
    } else if (steps === 0) applyDamage(target, 4, unit.name + "'s shove", 'slammed into the pillar');
    else { floater(nx, ny - 0.4, 'SHOVED', '#ffd98a'); log(unit.name + ' shoves ' + target.name + ' back ' + steps + '.', 'good'); }
  } else if (ab.id === 'mark' && target) {
    target.marked = true; sound('mark');
    floater(target.x, target.y - 0.4, '◎ MARKED +4', '#7ad7ff', true);
    burst(target.x, target.y, '#7ad7ff', 16);
    log('Sora marks ' + target.name + ' — every keeper now deals +4 to it.', 'good');
  } else if (ab.id === 'mend' && target) {
    const healed = Math.min(13, target.max - target.hp);
    target.hp += healed; target.soaked = false; sound('heal');
    floater(target.x, target.y - 0.4, '+' + healed + ' HP', '#a7f3a1', true);
    burst(target.x, target.y, '#a7f3a1', 16, 1.8);
    log('Moss mends ' + target.name + ' for ' + healed + ' HP.', 'good');
  } else if (ab.id === 'burst') {
    sound('burst'); G.shake = Math.max(G.shake, 8);
    floater(tx, ty - 0.6, '✸ CENSER BURST', '#ffb347', true);
    for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) {
      if (!inBounds(x, y)) continue;
      burst(x, y, '#ff7a59', 10, 3.2);
      const victim = unitAt(x, y);
      if (victim && victim.side === 'moth') applyDamage(victim, victim.marked ? 12 : 8, 'Ember', victim.marked ? 'burst + mark combo' : 'censer burst');
    }
  } else if (ab.id === 'slip') {
    unit.moveLeft = unit.move; unit.acted = false; sound('slip');
    floater(unit.x, unit.y - 0.4, '≋ SLIPSTREAM', '#d9a7ff', true);
    burst(unit.x, unit.y, '#d9a7ff', 18, 2);
    log('Wren rides the slipstream — full movement, act again.', 'good');
  }
  checkEnd();
}

// ---------- phases ----------
function hazardTick(units, label) {
  for (const u of units) {
    if (u.hp > 0 && terrainAt(u.x, u.y).hazard) {
      log(u.name + ' is standing in floodwater (' + label + ').', 'bad');
      applyDamage(u, terrainAt(u.x, u.y).hazard, 'Floodwater');
    }
  }
}

export function startPlayerPhase() {
  G.phase = 'player'; G.turn++;
  for (const u of keepers()) {
    u.moveLeft = u.move; u.acted = false;
    if (u.cd > 0) u.cd--;
  }
  hazardTick(keepers(), 'turn start');
  banner('KEEPER TURN ' + G.turn, 'Move, mark, flank — then Space to end turn');
  const first = keepers().find(u => !u.acted);
  if (first) G.selectedId = first.uid;
  checkEnd();
}

export function enemyOrder() {
  return moths().slice().sort((a, b) => b.speed - a.speed);
}
export function turnOrder() { // initiative bar: keepers then moths, each by speed
  const ks = keepers().slice().sort((a, b) => b.speed - a.speed);
  return [...ks, ...enemyOrder()];
}

export function startEnemyPhase() {
  G.phase = 'enemy'; G.abilityMode = null;
  for (const u of moths()) { u.acted = false; u.moveLeft = u.move; }
  banner('RUST-MOTH TURN', 'The swarm answers…', '#ff9d7a');
  hazardTick(moths(), 'turn start');
  checkEnd();
}

// ---------- enemy AI ----------
// Each moth scores every tile it can reach: can it hit its target from there, how
// close does it get, and is the tile safe (cover/high ground, not floodwater)?
export function enemyAct(unit) {
  if (unit.hp <= 0 || G.phase !== 'enemy') return;
  const targets = unit.brain === 'heart' ? [heart(), ...keepers()] : keepers();
  let target = null, bestScore = -Infinity;
  for (const t of targets) {
    if (t.hp <= 0) continue;
    let s = -dist(unit, t) * 3 - t.hp * 0.25;
    if (unit.brain === 'heart' && t.side === 'heart') s += 60;
    if (inRange(unit, t, unit.range)) s += 40;
    if (t.hp <= unit.atk + 2) s += 25; // finish the wounded
    if (s > bestScore) { bestScore = s; target = t; }
  }
  if (!target) return;
  unit.moveLeft = unit.move;
  const tiles = [...reachable(unit).values(), { x: unit.x, y: unit.y, cost: 0, path: [[unit.x, unit.y]] }];
  let bestTile = tiles[0], bestTileScore = -Infinity;
  for (const tile of tiles) {
    const probe = { x: tile.x, y: tile.y };
    const d = dist(probe, target);
    let s = -d * 4;
    if (d <= unit.range && (unit.range <= 1 || hasLine(probe, target))) s += 100;
    if (unit.brain === 'kite') s += d === 2 || d === 3 ? 18 : d === 1 ? -30 : 0;
    const t = terrainAt(tile.x, tile.y);
    if (t.cover) s += 8;
    if (t.high) s += 8;
    if (t.hazard) s -= 22;
    s -= tile.cost * 0.4;
    if (s > bestTileScore) { bestTileScore = s; bestTile = tile; }
  }
  if (bestTile.x !== unit.x || bestTile.y !== unit.y) {
    unit.pathAnim = bestTile.path.slice(1).map(([x, y]) => ({ x, y }));
    unit.x = bestTile.x; unit.y = bestTile.y;
    sound('move');
  }
  unit.acted = true;
  // Attack the chosen target if possible; otherwise any keeper in reach.
  let victim = inRange(unit, target, unit.range) ? target : null;
  if (!victim) victim = keepers().filter(k => inRange(unit, k, unit.range))
    .sort((a, b) => a.hp - b.hp)[0] || null;
  if (victim) doAttack(unit, victim);
  else log(unit.name + ' scuttles closer…', '');
}
