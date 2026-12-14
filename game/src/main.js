// Lanternfall Shrine — input, the frame loop, synthesized sound, and the staged
// screenshot scenes (?shot=1..4). Each shot builds a real mid-game state with the
// real rules — repositioned units, real marks, real previews — and freezes the
// effect timers so the frame is deterministic whenever it is captured.

import { G, newGame, loadMap, advanceMap, selected, byId, unitAt, keepers, moths,
         reachable, doMove, doAttack, doAbility, startEnemyPhase, startPlayerPhase,
         enemyOrder, enemyAct, inRange, log, floater, burst, banner } from './engine.js';
import { draw, W, H, tileAtPixel, inRect, abilityBtn, endBtn, keeperCard } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W; canvas.height = H;
const statusEl = document.getElementById('status');

function fit() {
  const scale = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.width = (W * scale) + 'px';
  canvas.style.height = (H * scale) + 'px';
  canvas.style.left = ((innerWidth - W * scale) / 2) + 'px';
  canvas.style.top = ((innerHeight - H * scale) / 2) + 'px';
  canvas.style.position = 'fixed';
}
addEventListener('resize', fit); fit();

// ---------- synthesized sound (no audio files, no network) ----------
let audio = null;
function tone(freq, dur, type = 'sine', gain = 0.12, slide = 0) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.value = freq;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), audio.currentTime + dur);
  g.gain.setValueAtTime(gain, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
}
G.onSound = name => {
  if (!audio) return;
  const sounds = {
    move: () => tone(320, 0.07, 'triangle', 0.04, 90),
    hit: () => { tone(160, 0.14, 'square', 0.09, -70); tone(720, 0.06, 'triangle', 0.05); },
    shoot: () => tone(880, 0.16, 'sawtooth', 0.045, -520),
    miss: () => tone(520, 0.18, 'sine', 0.06, -260),
    kill: () => { tone(523, 0.12, 'triangle', 0.1); setTimeout(() => tone(784, 0.2, 'triangle', 0.1), 70); },
    down: () => tone(300, 0.5, 'sine', 0.11, -190),
    shove: () => tone(110, 0.22, 'square', 0.1, 60),
    mark: () => tone(1245, 0.22, 'sine', 0.09, 240),
    heal: () => { tone(659, 0.16, 'sine', 0.09); setTimeout(() => tone(988, 0.24, 'sine', 0.09), 90); },
    burst: () => { tone(90, 0.4, 'sawtooth', 0.13, -40); tone(1400, 0.1, 'square', 0.04, -900); },
    slip: () => tone(440, 0.24, 'sine', 0.08, 520),
    win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.32, 'triangle', 0.1), i * 130)),
    lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'sine', 0.1), i * 180)),
  };
  if (sounds[name]) sounds[name]();
};
function wakeAudio() {
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; } }
  if (audio && audio.state === 'suspended') audio.resume();
}

// ---------- turn flow ----------
let enemyQueue = [], enemyTimer = 0;
function endTurn() {
  if (G.phase !== 'player' || G.busy) return;
  startEnemyPhase();
  enemyQueue = enemyOrder().slice();
  enemyTimer = 0.85;
  statusEl.textContent = 'Rust-moth turn. ' + moths().length + ' moths remain.';
}
function selectNextKeeper() {
  const next = keepers().find(u => !u.acted) || keepers()[0];
  if (next) G.selectedId = next.uid;
}
function afterAction(unit) {
  if (G.phase !== 'player') return;
  if (unit.acted && unit.moveLeft <= 0) selectNextKeeper();
  statusEl.textContent = unit.name + ' acted. ' + moths().length + ' moths left.';
}

function tryAbilityAt(tile) {
  const sel = selected();
  if (!sel || !sel.ability) return false;
  const ab = sel.ability, target = unitAt(tile.x, tile.y);
  const d = Math.abs(sel.x - tile.x) + Math.abs(sel.y - tile.y);
  let ok = false;
  if (ab.id === 'shove') ok = target && target.side === 'moth' && d === 1;
  else if (ab.id === 'mark') ok = target && target.side === 'moth' && d <= ab.range;
  else if (ab.id === 'mend') ok = target && target.side === 'keeper' && d <= ab.range;
  else if (ab.id === 'burst') ok = d <= ab.range;
  if (!ok) { log(ab.name + ': not a valid target there.', 'bad'); return false; }
  doAbility(sel, tile.x, tile.y);
  afterAction(sel);
  return true;
}
function useAbilityButton() {
  const sel = selected();
  if (!sel || G.phase !== 'player' || sel.cd > 0) return;
  if (sel.ability.id === 'slip') { doAbility(sel, sel.x, sel.y); return; } // Slipstream works even after acting
  if (sel.acted) return;
  G.abilityMode = G.abilityMode ? null : sel.ability.id;
  statusEl.textContent = G.abilityMode ? sel.ability.name + ': choose a target.' : 'Ability cancelled.';
}

function onClick(px, py) {
  wakeAudio();
  if (G.shot) return;
  if (G.phase === 'mapclear') { advanceMap(); return; }
  if (G.phase === 'won' || G.phase === 'lost') { newGame(); return; }
  if (G.phase !== 'player') return;
  const ks = G.units.filter(u => u.side === 'keeper');
  for (let i = 0; i < ks.length; i++) {
    const r = keeperCard(i);
    if (inRect(px, py, { x: r.x, y: r.y + 22, w: r.w, h: r.h - 22 }) && ks[i].hp > 0) {
      G.selectedId = ks[i].uid; G.abilityMode = null; return;
    }
  }
  if (inRect(px, py, abilityBtn)) { useAbilityButton(); return; }
  if (inRect(px, py, endBtn)) { endTurn(); return; }
  const tile = tileAtPixel(px, py);
  if (!tile) return;
  G.hover = tile;
  const sel = selected();
  const clicked = unitAt(tile.x, tile.y);
  if (G.abilityMode) { tryAbilityAt(tile); return; }
  if (clicked && clicked.side === 'keeper') { G.selectedId = clicked.uid; return; }
  if (clicked && clicked.side === 'moth' && sel && !sel.acted) {
    if (inRange(sel, clicked, sel.range)) { doAttack(sel, clicked); afterAction(sel); }
    else log(clicked.name + ' is out of ' + sel.name + "'s range (" + sel.range + ') — move closer or check for a pillar blocking the shot.', 'bad');
    return;
  }
  if (sel && sel.moveLeft > 0) {
    const node = reachable(sel).get(tile.x + ',' + tile.y);
    if (node) { doMove(sel, node); afterAction(sel); }
  }
}

function toGame(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
canvas.addEventListener('pointermove', e => {
  const p = toGame(e);
  G.hover = tileAtPixel(p.x, p.y);
});
canvas.addEventListener('pointerdown', e => {
  const p = toGame(e);
  if (e.button === 2) { G.abilityMode = null; return; }
  onClick(p.x, p.y);
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  wakeAudio();
  if (e.key === 'Tab') {
    e.preventDefault();
    const alive = keepers(); if (!alive.length) return;
    const idx = alive.findIndex(u => u.uid === G.selectedId);
    G.selectedId = alive[(idx + 1) % alive.length].uid; G.abilityMode = null;
  } else if (e.key === ' ') { e.preventDefault(); endTurn(); }
  else if (e.key === 'Escape') G.abilityMode = null;
  else if (e.key === 'q' || e.key === 'Q') useAbilityButton();
  else if (e.key === 'r' || e.key === 'R') { if (!G.shot) newGame(); }
  else if (e.key === 'Enter' && G.phase === 'mapclear') advanceMap();
});

// ---------- frame loop ----------
let last = performance.now(), clock = 0;
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!G.shot) {
    clock += dt;
    for (const u of G.units) {
      if (u.pathAnim.length) {
        const goal = u.pathAnim[0];
        const dx = goal.x - u.px, dy = goal.y - u.py, d = Math.hypot(dx, dy), step = dt * 7.5;
        if (d <= step) { u.px = goal.x; u.py = goal.y; u.pathAnim.shift(); }
        else { u.px += dx / d * step; u.py += dy / d * step; }
      }
      u.flash = Math.max(0, u.flash - dt * 3.2);
      u.lunge = Math.max(0, u.lunge - dt * 4.5);
    }
    for (const f of G.floaters) f.t += dt;
    G.floaters = G.floaters.filter(f => f.t < f.life);
    for (const p of G.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 3.4 * dt; }
    G.particles = G.particles.filter(p => p.t < p.life);
    for (const p of G.projectiles) {
      p.t += dt * 3.4;
      p.x += (p.tx - p.x) * Math.min(1, dt * 11); p.y += (p.ty - p.y) * Math.min(1, dt * 11);
    }
    G.projectiles = G.projectiles.filter(p => p.t < 1);
    G.shake = Math.max(0, G.shake - dt * 26);
    if (G.banner) { G.banner.t += dt; if (G.banner.t >= G.banner.life) G.banner = null; }
    if (G.phase === 'enemy') {
      enemyTimer -= dt;
      if (enemyTimer <= 0) {
        const next = enemyQueue.find(u => u.hp > 0 && !u.acted);
        if (next) { enemyAct(next); enemyTimer = 0.72; }
        else if (G.phase === 'enemy') startPlayerPhase();
      }
    }
  }
  draw(ctx, G.shot ? 1.25 : clock);
  requestAnimationFrame(tick);
}

// ---------- screenshot staging (?shot=1..4) ----------
// Real states, real rules: units are placed mid-battle with real HP, marks, soak,
// cooldowns and logs, then the effect timers freeze (see tick) for a stable frame.
function place(unit, x, y, hp) {
  unit.x = x; unit.y = y; unit.px = x; unit.py = y; unit.pathAnim = [];
  if (hp != null) unit.hp = hp;
}
function stageShot(n) {
  G.shot = n; G.banner = null;
  if (n === 1) {
    // COVER — Map 2 mid-battle: Sora selected, move range lit, damage preview open
    // on a marked, flanked Hull Brute; the whole swarm and squad on screen.
    loadMap(1); G.turn = 4; G.stats = { kills: 5, shots: 11, hits: 9, combos: 4 };
    const [pip, sora, moss, ember, wren] = keepers();
    place(pip, 9, 5, 27); place(sora, 8, 2, 24); place(moss, 4, 3, 21);
    place(ember, 4, 6, 18); place(wren, 5, 6, 15);
    const ms = moths();
    place(ms[0], 9, 4, 19); ms[0].marked = true;               // Hull Brute, marked + flanked by Pip
    place(ms[1], 9, 2, 9); place(ms[2], 10, 6, 13);
    place(ms[3], 11, 2, 12); place(ms[4], 11, 6, 8);
    place(ms[5], 7, 5, 6); ms[5].soaked = true;                // shoved into the flood earlier
    place(ms[6], 10, 3, 11); place(ms[7], 9, 1, 12);
    ember.acted = true; ember.cd = 2; wren.cd = 1; moss.cd = 0;
    G.selectedId = sora.uid; G.hover = { x: 9, y: 4 };
    log('Pip shoves Skitter into the floodwater (6 + soaked).', 'good');
    log('Sora marks Hull Brute — every keeper now deals +4 to it.', 'good');
    log('Ember hits Rust Moth for 12 (burst + mark combo).', 'good');
    log('Spitter misses Moss — reed cover (-25%) swallowed the shot.', 'good');
    floater(9, 3.4, '◎ MARKED +4', '#7ad7ff', true);
    floater(7, 4.4, 'INTO THE FLOOD!', '#7ad7ff', true);
    burst(9, 4, '#7ad7ff', 14); burst(4, 6, '#ff7a59', 10);
  } else if (n === 2) {
    // ABILITY / COMBO — Map 3: Ember's Censer Burst targeting a marked cluster.
    loadMap(2); G.turn = 6; G.stats = { kills: 13, shots: 24, hits: 19, combos: 8 };
    const [pip, sora, moss, ember, wren] = keepers();
    place(pip, 7, 4, 22); place(sora, 3, 2, 17); place(moss, 3, 5, 24);
    place(ember, 6, 3, 20); place(wren, 7, 5, 13);
    const ms = moths();
    place(ms[0], 9, 3, 38); ms[0].marked = true;               // Drowned Idol
    place(ms[1], 9, 5, 26); place(ms[2], 11, 1, 12); place(ms[3], 11, 6, 9);
    place(ms[4], 7, 2, 10); place(ms[5], 8, 4, 13); ms[5].soaked = true;
    place(ms[6], 9, 1, 11); place(ms[7], 10, 6, 6); place(ms[8], 8, 3, 7);
    sora.acted = true; pip.cd = 1; wren.acted = true;
    G.selectedId = ember.uid; G.abilityMode = 'burst'; G.hover = { x: 8, y: 3 };
    log('Sora marks Drowned Idol — every keeper now deals +4 to it.', 'good');
    log('Wren hits Rust Moth for 12 (CRITICAL, flank).', 'good');
    log('Pip shoves Rust Moth into the floodwater (6 + soaked).', 'good');
    log('Ember lines up Censer Burst on the marked cluster…', 'sys');
    floater(9, 2.4, '◎ MARKED +4', '#7ad7ff', true);
    burst(8, 3, '#ff7a59', 16, 3);
  } else if (n === 3) {
    // ENEMY TURN — the swarm answers: damage numbers, a named miss, heart under threat.
    loadMap(1); G.turn = 5; G.phase = 'enemy';
    G.stats = { kills: 7, shots: 15, hits: 12, combos: 5 };
    const [pip, sora, moss, ember, wren] = keepers();
    place(pip, 8, 3, 14); place(sora, 4, 2, 19); place(moss, 4, 5, 11);
    place(ember, 5, 6, 9); place(wren, 4, 7, 16);
    const ms = moths();
    place(ms[0], 9, 3, 24); ms[0].acted = true;                // brute beside Pip
    place(ms[1], 7, 2, 12); ms[1].acted = true;
    place(ms[2], 10, 6, 13); place(ms[3], 10, 3, 12); ms[3].acted = true;
    place(ms[4], 11, 6, 11); place(ms[5], 8, 5, 8); place(ms[6], 9, 1, 11); place(ms[7], 10, 5, 5);
    for (const k of keepers()) k.acted = true;
    G.selectedId = pip.uid; G.hover = { x: 9, y: 3 };
    banner('RUST-MOTH TURN', 'The swarm answers…', '#ff9d7a'); G.banner.t = 0.4;
    log('Hull Brute hits Pip for 10.', 'bad');
    log('Spitter misses Moss — reed cover (-25%) swallowed the shot.', 'good');
    log('Rust Moth hits Ember for 6. Ember is at 9 HP!', 'bad');
    log('Skitter scuttles closer…', '');
    floater(8, 2.4, '-10', '#ff8a7a', true);
    floater(4, 4.4, 'MISS', '#bfe9ff', true);
    floater(5, 5.4, '-6', '#ff8a7a', true);
    G.projectiles.push({ x: 10.2, y: 3.5, tx: 8.5, ty: 3.5, t: 0.4, color: '#7fd069' });
    burst(8, 3, '#ffb347', 16); burst(5, 6, '#ff7a59', 12);
    G.shake = 3;
  } else {
    // VICTORY — Map 3 cleared, squad gathered round the heart, final stats.
    loadMap(2); G.turn = 9; G.phase = 'won';
    G.stats = { kills: 23, shots: 41, hits: 34, combos: 14 };
    const [pip, sora, moss, ember, wren] = keepers();
    place(pip, 2, 2, 19); place(sora, 2, 3, 14); place(moss, 2, 4, 22);
    place(ember, 3, 5, 11); place(wren, 6, 3, 16);
    for (const m of moths()) m.hp = 0;
    G.selectedId = pip.uid; G.hover = { x: 3, y: 3 };
    log('Ember hits Drowned Idol for 12 (burst + mark combo).', 'good');
    log('Drowned Idol bursts into rust and feathers!', 'good');
    log('The flood recedes. Every lantern still burns.', 'sys');
    floater(3, 2.2, '♥ SHRINE SAVED', '#ffd166', true);
    floater(5, 2.4, '+COMBO ×14', '#7ad7ff', true);
    burst(3, 3, '#ffd166', 26, 3.4); burst(5, 3, '#a7f3a1', 18); burst(6, 4, '#ffb347', 18);
  }
  for (const f of G.floaters) f.t = 0.25;
  statusEl.textContent = 'Lanternfall Shrine screenshot scene ' + n;
}

const params = new URLSearchParams(location.search);
const shotParam = params.get('shot');
if (shotParam && ['1', '2', '3', '4'].includes(shotParam)) stageShot(Number(shotParam));
else {
  newGame();
  statusEl.textContent = 'Lanternfall Shrine. Map 1: defeat every rust-moth and keep the shrine heart lit.';
}
requestAnimationFrame(tick);
