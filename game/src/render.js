// Lanternfall Shrine — the painter. One 1280x800 canvas, everything drawn in code:
// a flooded shrine grid with animated water and reed beds, glowing lantern keepers,
// winged rust-moths, move/attack highlights, the initiative bar, the damage-preview
// panel that names every modifier, and the labelled ability hotbar.

import { COLS, ROWS, MAPS } from './data.js';
import { G, terrainAt, glyphAt, unitAt, keepers, moths, heart, selected,
         reachable, preview, inRange, turnOrder, dist } from './engine.js';

export const W = 1280, H = 800;
export const BOARD = { x: 24, y: 122, tile: 64 };
export const PANEL = { x: 808, y: 122, w: 448, h: 512 };
export const abilityBtn = { x: 824, y: 330, w: 200, h: 54 };
export const endBtn = { x: 1040, y: 330, w: 200, h: 54 };
export const keeperCard = i => ({ x: 24 + i * 156, y: 650, w: 148, h: 122 });
export const tileCenter = (x, y) => ({ x: BOARD.x + (x + 0.5) * BOARD.tile, y: BOARD.y + (y + 0.5) * BOARD.tile });
export function tileAtPixel(px, py) {
  const x = Math.floor((px - BOARD.x) / BOARD.tile), y = Math.floor((py - BOARD.y) / BOARD.tile);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}
const inRect = (px, py, r) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
export { inRect };

function hash(x, y, n = 0) { let h = (x * 374761393 + y * 668265263 + n * 974634) | 0; h = Math.imul(h ^ (h >> 13), 1274126177); return ((h ^ (h >> 16)) >>> 0) / 4294967296; }
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function text(c, s, x, y, size = 15, color = '#eaf6ff', align = 'left', weight = 700) {
  c.font = weight + ' ' + size + 'px system-ui, "Segoe UI", sans-serif';
  c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = color;
  c.fillText(s, x, y);
}
function wrap(c, s, x, y, maxW, size = 14, color = '#cfe8f5', lh = 19, weight = 600) {
  c.font = weight + ' ' + size + 'px system-ui, sans-serif';
  const words = s.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (c.measureText(line + w).width > maxW && line) { text(c, line.trim(), x, yy, size, color, 'left', weight); line = ''; yy += lh; }
    line += w + ' ';
  }
  if (line.trim()) text(c, line.trim(), x, yy, size, color, 'left', weight);
  return yy + lh;
}

// ---------- terrain ----------
function drawTile(c, x, y, t) {
  const px = BOARD.x + x * BOARD.tile, py = BOARD.y + y * BOARD.tile, s = BOARD.tile;
  const g = glyphAt(x, y), alt = (x + y) % 2 === 0;
  const grad = c.createLinearGradient(px, py, px, py + s);
  if (g === '~' || g === '=') { grad.addColorStop(0, '#0e4d6e'); grad.addColorStop(1, '#083049'); }
  else if (g === 'F') { grad.addColorStop(0, alt ? '#1d5c3a' : '#18502f'); grad.addColorStop(1, '#123d24'); }
  else if (g === '^') { grad.addColorStop(0, '#8a6a35'); grad.addColorStop(1, '#5e471f'); }
  else if (g === '#') { grad.addColorStop(0, '#4a4a63'); grad.addColorStop(1, '#2c2c3e'); }
  else { grad.addColorStop(0, alt ? '#2e5a66' : '#27505c'); grad.addColorStop(1, alt ? '#1f424c' : '#1a3942'); }
  c.fillStyle = grad; c.fillRect(px, py, s, s);
  c.strokeStyle = 'rgba(180,230,255,0.13)'; c.lineWidth = 1; c.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);

  if (g === '~' || g === '=') { // animated floodwater
    c.strokeStyle = 'rgba(140,220,255,0.55)'; c.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 18 + Math.sin(t * 2 + x * 1.3 + i * 2) * 2.5;
      c.beginPath();
      for (let wx = 4; wx <= s - 4; wx += 8) c.lineTo(px + wx, wy + Math.sin(wx * 0.35 + t * 3 + y) * 2.2);
      c.stroke();
    }
    if (g === '~') text(c, '≈', px + s - 11, py + 11, 15, 'rgba(160,230,255,0.8)', 'center');
  }
  if (g === '=') { // plank bridge
    c.fillStyle = '#9a6b3f';
    for (let i = 0; i < 4; i++) c.fillRect(px + 3, py + 5 + i * 15, s - 6, 11);
    c.fillStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i < 4; i++) c.fillRect(px + 3, py + 14 + i * 15, s - 6, 2);
  }
  if (g === 'F') { // reed beds
    c.lineWidth = 3;
    for (let i = 0; i < 9; i++) {
      const rx = px + 7 + hash(x, y, i) * (s - 14), rh = 26 + hash(x, y, i + 20) * 26;
      const sway = Math.sin(t * 1.6 + i + x) * 3;
      c.strokeStyle = i % 3 ? '#57c46a' : '#8fe388';
      c.beginPath(); c.moveTo(rx, py + s - 4); c.quadraticCurveTo(rx + sway, py + s - rh * 0.6, rx + sway * 1.6, py + s - rh); c.stroke();
      c.fillStyle = '#d9b36a'; c.beginPath(); c.ellipse(rx + sway * 1.6, py + s - rh, 3, 6, 0.3, 0, 7); c.fill();
    }
    text(c, 'COVER', px + s / 2, py + 9, 9, 'rgba(200,255,200,0.75)', 'center', 800);
  }
  if (g === '^') { // lantern steps
    c.fillStyle = 'rgba(255,220,150,0.35)';
    c.fillRect(px + 6, py + s - 16, s - 12, 8); c.fillRect(px + 12, py + s - 28, s - 24, 8); c.fillRect(px + 18, py + s - 40, s - 36, 8);
    text(c, '▲ HIGH', px + s / 2, py + 10, 10, '#ffe1a1', 'center', 800);
  }
  if (g === '#') { // carved pillar
    const pg = c.createLinearGradient(px + 12, py, px + s - 12, py);
    pg.addColorStop(0, '#6a6a8c'); pg.addColorStop(0.5, '#9a9ab8'); pg.addColorStop(1, '#4a4a63');
    c.fillStyle = pg; rr(c, px + 13, py + 4, s - 26, s - 8, 6); c.fill();
    c.fillStyle = '#ffd166'; c.beginPath(); c.arc(px + s / 2, py + 18, 5, 0, 7); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(px + 18, py + 30); c.lineTo(px + s - 18, py + 30);
    c.moveTo(px + 18, py + 42); c.lineTo(px + s - 18, py + 42); c.stroke();
  }
  if (g === '.') { // flagstone cracks + moss
    c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(px + 8 + hash(x, y) * 20, py + s - 8); c.lineTo(px + 26 + hash(x, y, 3) * 24, py + 12); c.stroke();
    if (hash(x, y, 7) > 0.55) { c.fillStyle = 'rgba(110,220,140,0.35)'; c.beginPath(); c.arc(px + 12 + hash(x, y, 8) * 40, py + 12 + hash(x, y, 9) * 40, 5, 0, 7); c.fill(); }
  }
}

// ---------- units ----------
function drawUnit(c, u, t) {
  if (u.hp <= 0) return;
  const cx = BOARD.x + (u.px + 0.5) * BOARD.tile + (u.lunge > 0 ? u.lungeDx * u.lunge * 12 : 0);
  const cy = BOARD.y + (u.py + 0.5) * BOARD.tile + (u.lunge > 0 ? u.lungeDy * u.lunge * 12 : 0) + Math.sin(t * 2.4 + u.uid * 1.7) * 1.6;
  const sel = selected();
  // shadow + selection ring
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(cx, cy + 24, 20, 6, 0, 0, 7); c.fill();
  if (sel && u.uid === sel.uid && G.phase === 'player') {
    c.strokeStyle = '#ffe27a'; c.lineWidth = 3.5;
    c.beginPath(); c.arc(cx, cy + 2, 27 + Math.sin(t * 5) * 2.5, 0, 7); c.stroke();
  }
  if (u.side === 'heart') { // the shrine heart: a great lantern on a stone plinth
    const glow = c.createRadialGradient(cx, cy - 4, 4, cx, cy - 4, 58 + Math.sin(t * 3) * 7);
    glow.addColorStop(0, 'rgba(255,209,102,0.85)'); glow.addColorStop(1, 'rgba(255,160,60,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(cx, cy - 4, 60, 0, 7); c.fill();
    c.fillStyle = '#5a4a6e'; rr(c, cx - 17, cy + 10, 34, 16, 4); c.fill();
    c.fillStyle = '#8a2f2f'; rr(c, cx - 15, cy - 26, 30, 9, 4); c.fill(); // shrine roof
    c.beginPath(); c.moveTo(cx - 19, cy - 24); c.lineTo(cx, cy - 38); c.lineTo(cx + 19, cy - 24); c.closePath(); c.fill();
    const lamp = c.createRadialGradient(cx, cy - 6, 2, cx, cy - 6, 17);
    lamp.addColorStop(0, '#fff6d8'); lamp.addColorStop(1, '#ffb347');
    c.fillStyle = lamp; rr(c, cx - 12, cy - 19, 24, 27, 7); c.fill();
    c.strokeStyle = '#6e3410'; c.lineWidth = 2.5; rr(c, cx - 12, cy - 19, 24, 27, 7); c.stroke();
    text(c, '♥', cx, cy - 5, 19, '#c0392b', 'center', 900);
  } else if (u.side === 'keeper') { // hooded sprite with a glowing lantern
    const glow = c.createRadialGradient(cx + 15, cy + 4, 2, cx + 15, cy + 4, 30);
    glow.addColorStop(0, 'rgba(255,220,140,0.75)'); glow.addColorStop(1, 'rgba(255,180,80,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(cx + 15, cy + 4, 30, 0, 7); c.fill();
    const body = c.createLinearGradient(cx, cy - 24, cx, cy + 24);
    body.addColorStop(0, u.color); body.addColorStop(1, u.dark);
    c.fillStyle = body;
    c.beginPath(); c.moveTo(cx, cy - 26); c.quadraticCurveTo(cx + 19, cy - 8, cx + 15, cy + 22);
    c.quadraticCurveTo(cx, cy + 27, cx - 15, cy + 22); c.quadraticCurveTo(cx - 19, cy - 8, cx, cy - 26); c.fill();
    c.fillStyle = '#ffe8c9'; c.beginPath(); c.arc(cx, cy - 11, 9.5, 0, 7); c.fill(); // face
    c.fillStyle = u.dark;
    c.beginPath(); c.arc(cx - 3.5, cy - 11, 1.9, 0, 7); c.arc(cx + 3.5, cy - 11, 1.9, 0, 7); c.fill();
    c.strokeStyle = '#6e3410'; c.lineWidth = 2.5; // lantern on a stick
    c.beginPath(); c.moveTo(cx + 10, cy + 8); c.lineTo(cx + 17, cy - 6); c.stroke();
    c.fillStyle = '#fff3c4'; rr(c, cx + 11, cy - 5, 12, 15, 3); c.fill();
    c.strokeStyle = '#8a5a00'; c.lineWidth = 2; rr(c, cx + 11, cy - 5, 12, 15, 3); c.stroke();
    text(c, u.glyph, cx, cy + 13, 15, '#ffffff', 'center', 900);
  } else { // rust-moth: flapping wings, rusty body, angry eyes
    const flap = Math.sin(t * 13 + u.uid * 2.3) * 0.55;
    c.fillStyle = u.color; c.globalAlpha = 0.82;
    for (const s of [-1, 1]) {
      c.beginPath(); c.ellipse(cx + s * 19, cy - 8 - flap * 7, 17, 9, s * (0.6 + flap * 0.5), 0, 7); c.fill();
      c.beginPath(); c.ellipse(cx + s * 15, cy + 8 + flap * 5, 13, 7, s * (-0.5 - flap * 0.4), 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    const body = c.createLinearGradient(cx, cy - 18, cx, cy + 20);
    body.addColorStop(0, u.color); body.addColorStop(1, u.dark);
    c.fillStyle = body; c.beginPath(); c.ellipse(cx, cy + 2, 13.5, 18, 0, 0, 7); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 2;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(cx - 11, cy - 2 + i * 7); c.lineTo(cx + 11, cy - 2 + i * 7); c.stroke(); }
    c.fillStyle = '#ffdf4d';
    c.beginPath(); c.arc(cx - 5, cy - 13, 3.4, 0, 7); c.arc(cx + 5, cy - 13, 3.4, 0, 7); c.fill();
    c.fillStyle = '#1a0d05';
    c.beginPath(); c.arc(cx - 5, cy - 13, 1.7, 0, 7); c.arc(cx + 5, cy - 13, 1.7, 0, 7); c.fill();
    c.strokeStyle = u.dark; c.lineWidth = 2.5; // antennae
    c.beginPath(); c.moveTo(cx - 4, cy - 19); c.quadraticCurveTo(cx - 13, cy - 30, cx - 17, cy - 27);
    c.moveTo(cx + 4, cy - 19); c.quadraticCurveTo(cx + 13, cy - 30, cx + 17, cy - 27); c.stroke();
    text(c, u.glyph, cx, cy + 9, 14, '#ffffff', 'center', 900);
  }
  if (u.flash > 0) { c.fillStyle = 'rgba(255,255,255,' + (u.flash * 0.65) + ')'; c.beginPath(); c.arc(cx, cy, 24, 0, 7); c.fill(); }
  // name + HP bar + status icons
  const bw = 52, bx = cx - bw / 2, by = cy - 42;
  text(c, u.name, cx, by - 8, 12.5, u.side === 'moth' ? '#ffc4a8' : '#eaf6ff', 'center', 800);
  c.fillStyle = 'rgba(4,16,24,0.82)'; rr(c, bx - 1, by - 1, bw + 2, 10, 3); c.fill();
  const frac = Math.max(0, u.hp / u.max);
  c.fillStyle = frac > 0.5 ? '#5ee06e' : frac > 0.25 ? '#ffc94d' : '#ff6b5e';
  if (frac > 0) { rr(c, bx, by, bw * frac, 8, 3); c.fill(); }
  text(c, u.hp + '/' + u.max, cx, by + 4, 9.5, '#ffffff', 'center', 900);
  let sx = cx + bw / 2 + 4;
  if (u.marked) { text(c, '◎', sx + 6, by + 3, 17, '#7ad7ff', 'center', 900); sx += 15; }
  if (u.soaked) { text(c, '≋', sx + 6, by + 3, 17, '#7ad7ff', 'center', 900); sx += 15; }
  if (u.side === 'keeper' && u.acted && G.phase === 'player') text(c, '✓', cx - bw / 2 - 9, by + 3, 16, '#a7f3a1', 'center', 900);
  if (u.side === 'keeper' && u.moveLeft > 0 && G.phase === 'player')
    text(c, '»' + u.moveLeft, cx - bw / 2 - 12, cy + 24, 12, '#bfe9ff', 'center', 800);
}

// ---------- panels ----------
function panel(c, x, y, w, h, fill = 'rgba(8,28,40,0.92)') {
  c.fillStyle = fill; rr(c, x, y, w, h, 14); c.fill();
  c.strokeStyle = 'rgba(140,220,255,0.35)'; c.lineWidth = 1.5; rr(c, x, y, w, h, 14); c.stroke();
}
function hpBar(c, x, y, w, u) {
  c.fillStyle = 'rgba(0,0,0,0.55)'; rr(c, x, y, w, 14, 4); c.fill();
  const f = Math.max(0, u.hp / u.max);
  c.fillStyle = f > 0.5 ? '#5ee06e' : f > 0.25 ? '#ffc94d' : '#ff6b5e';
  if (f > 0) { rr(c, x, y, w * f, 14, 4); c.fill(); }
  text(c, u.hp + ' / ' + u.max + ' HP', x + w / 2, y + 7, 11.5, '#fff', 'center', 900);
}

function drawTop(c) {
  const map = MAPS[G.mapIdx];
  panel(c, 16, 10, 1248, 54);
  text(c, '★ LANTERNFALL SHRINE', 34, 30, 27, '#ffd98a', 'left', 900);
  text(c, 'Push the rust-moths into the flood. Mark them. Flank them. Keep the heart lit.', 34, 54, 13.5, '#bfe9ff', 'left', 600);
  text(c, map.name, 760, 28, 19, '#eaf6ff', 'center', 900);
  text(c, 'Wave ' + (G.mapIdx + 1) + ' / 3', 760, 52, 14, '#8fd8ff', 'center', 800);
  const h = heart();
  text(c, '♥ Heart ' + h.hp + '/' + h.max, 1010, 28, 18, h.hp > 12 ? '#ffd166' : '#ff8a7a', 'center', 900);
  text(c, 'Moths left: ' + moths().length + '    Turn ' + G.turn, 1010, 52, 14.5, '#ffc4a8', 'center', 800);
  text(c, G.phase === 'player' ? 'KEEPER TURN' : G.phase === 'enemy' ? 'MOTH TURN' : G.phase.toUpperCase(),
       1216, 37, 17, G.phase === 'player' ? '#a7f3a1' : '#ff9d7a', 'center', 900);
}

function drawInitiative(c) {
  panel(c, 16, 70, 784, 46, 'rgba(8,28,40,0.85)');
  text(c, 'TURN ORDER →', 30, 93, 13, '#8fd8ff', 'left', 900);
  const order = turnOrder();
  const cw = Math.min(62, (784 - 128) / Math.max(1, order.length));
  order.forEach((u, i) => {
    const x = 138 + i * cw;
    const active = (G.phase === 'player' && u.side === 'keeper' && !u.acted) || (G.phase === 'enemy' && u.side === 'moth' && !u.acted);
    const isSel = selected() && u.uid === selected().uid;
    c.fillStyle = isSel ? 'rgba(255,210,110,0.95)' : u.side === 'keeper' ? 'rgba(38,110,90,0.9)' : 'rgba(120,52,32,0.9)';
    rr(c, x, 76, cw - 5, 34, 8); c.fill();
    if (active) { c.strokeStyle = '#ffe27a'; c.lineWidth = 2; rr(c, x, 76, cw - 5, 34, 8); c.stroke(); }
    c.fillStyle = u.color; c.beginPath(); c.arc(x + 12, 93, 10, 0, 7); c.fill();
    text(c, u.glyph, x + 12, 93, 12, '#fff', 'center', 900);
    const label = cw >= 58 ? u.name.slice(0, 6) : u.name.slice(0, 3);
    text(c, label, x + 25, 86, 11.5, isSel ? '#3a2405' : '#fff', 'left', 900);
    text(c, u.hp + (u.acted && G.phase !== 'won' ? '✓' : ''), x + 25, 101, 10.5, isSel ? '#6e4a10' : '#cfe8f5', 'left', 700);
  });
}

function drawSidePanel(c) {
  panel(c, PANEL.x, PANEL.y, PANEL.w, PANEL.h);
  const sel = selected();
  const hoverUnit = G.hover ? unitAt(G.hover.x, G.hover.y) : null;
  // selected keeper card
  if (sel) {
    c.fillStyle = sel.color; c.beginPath(); c.arc(PANEL.x + 42, PANEL.y + 42, 27, 0, 7); c.fill();
    text(c, sel.glyph, PANEL.x + 42, PANEL.y + 42, 27, '#fff', 'center', 900);
    text(c, sel.name + ' · ' + sel.title, PANEL.x + 82, PANEL.y + 30, 22, '#ffffff', 'left', 900);
    text(c, sel.weapon + '  ·  ATK ' + sel.atk + '  ·  RNG ' + sel.range + '  ·  MOVE ' + sel.moveLeft + '/' + sel.move,
         PANEL.x + 82, PANEL.y + 55, 14, '#bfe9ff', 'left', 700);
    hpBar(c, PANEL.x + 82, PANEL.y + 68, 330, sel);
    text(c, sel.acted ? '✓ Action used — can still move' : '● Action ready', PANEL.x + 82, PANEL.y + 98, 14,
         sel.acted ? '#9db8c8' : '#a7f3a1', 'left', 800);
  }
  // objective
  text(c, '◎ OBJECTIVE', PANEL.x + 20, PANEL.y + 128, 14, '#ffd98a', 'left', 900);
  wrap(c, MAPS[G.mapIdx].objective, PANEL.x + 20, PANEL.y + 150, PANEL.w - 40, 14.5, '#eaf6ff', 20);
  // damage preview / inspection
  const py = PANEL.y + 196;
  panel(c, PANEL.x + 14, py, PANEL.w - 28, 128, 'rgba(4,18,28,0.92)');
  const canHit = sel && hoverUnit && hoverUnit.side === 'moth' && !sel.acted && G.phase === 'player'
    && inRange(sel, hoverUnit, G.abilityMode ? sel.ability.range : sel.range);
  if (G.abilityMode && sel) {
    const ab = sel.ability;
    text(c, ab.icon + ' ' + ab.name.toUpperCase() + ' — pick a target', PANEL.x + 30, py + 22, 18, '#ffe27a', 'left', 900);
    wrap(c, ab.blurb, PANEL.x + 30, py + 48, PANEL.w - 60, 15, '#eaf6ff', 21);
    text(c, 'Esc / right-click to cancel', PANEL.x + 30, py + 108, 13, '#8fd8ff', 'left', 700);
  } else if (canHit) {
    const p = preview(sel, hoverUnit);
    text(c, '⚔ ' + sel.name + ' → ' + hoverUnit.name + '   ' + p.hit + '% to hit · ' + p.dmg + ' dmg' + (p.lethal ? '  ☠ LETHAL' : ''),
         PANEL.x + 30, py + 22, 18.5, p.lethal ? '#a7f3a1' : '#ffe27a', 'left', 900);
    let yy = py + 42;
    for (const [label, val] of p.mods.slice(0, 5)) {
      text(c, '• ' + label, PANEL.x + 34, yy, 13.5, '#cfe8f5', 'left', 600);
      text(c, val, PANEL.x + PANEL.w - 34, yy, 13.5, '#ffd98a', 'right', 800);
      yy += 15;
    }
    text(c, 'Crit 10% → ' + p.critDmg + ' dmg · Click to strike', PANEL.x + 30, py + 112, 13.5, '#8fd8ff', 'left', 700);
  } else if (hoverUnit) {
    const u = hoverUnit;
    text(c, u.name + (u.title ? ' · ' + u.title : ''), PANEL.x + 30, py + 22, 18, u.side === 'moth' ? '#ffc4a8' : '#ffffff', 'left', 900);
    hpBar(c, PANEL.x + 30, py + 38, 240, u);
    if (u.side !== 'heart') text(c, 'ATK ' + u.atk + ' · RNG ' + u.range + ' · MOVE ' + u.move, PANEL.x + 286, py + 45, 14, '#bfe9ff', 'left', 800);
    wrap(c, (u.blurb || u.title || '') + (u.marked ? '  ◎ MARKED: +4 damage from keepers.' : '') + (u.soaked ? '  ≋ SOAKED: +3 next hit.' : ''),
         PANEL.x + 30, py + 72, PANEL.w - 60, 14.5, '#cfe8f5', 20);
    const t = terrainAt(u.x, u.y);
    text(c, 'Standing on: ' + t.name, PANEL.x + 30, py + 112, 13.5, '#8fd8ff', 'left', 700);
  } else if (G.hover) {
    const t = terrainAt(G.hover.x, G.hover.y);
    text(c, t.name, PANEL.x + 30, py + 22, 18, '#ffffff', 'left', 900);
    wrap(c, t.blurb, PANEL.x + 30, py + 50, PANEL.w - 60, 15, '#cfe8f5', 21);
    text(c, 'Move cost: ' + (t.blocks ? 'impassable' : t.cost), PANEL.x + 30, py + 104, 13.5, '#8fd8ff', 'left', 700);
  } else {
    text(c, 'How to play', PANEL.x + 30, py + 22, 18, '#ffe27a', 'left', 900);
    wrap(c, 'Click a keeper, click a blue tile to move, click a moth in red range to attack. Hover any moth for the full damage preview — every modifier is named before you commit.',
         PANEL.x + 30, py + 48, PANEL.w - 60, 14.5, '#cfe8f5', 20);
  }
  // ability + end turn buttons
  const ab = sel ? sel.ability : null;
  const abReady = sel && sel.cd === 0 && G.phase === 'player' && (!sel.acted || sel.ability.id === 'slip');
  c.fillStyle = G.abilityMode ? '#ffb347' : abReady ? '#1d6e5c' : 'rgba(60,80,95,0.8)';
  rr(c, abilityBtn.x, abilityBtn.y, abilityBtn.w, abilityBtn.h, 12); c.fill();
  c.strokeStyle = '#ffe27a'; c.lineWidth = G.abilityMode ? 3 : 1.5; rr(c, abilityBtn.x, abilityBtn.y, abilityBtn.w, abilityBtn.h, 12); c.stroke();
  if (ab) {
    text(c, ab.icon + ' ' + ab.name + '  [Q]', abilityBtn.x + abilityBtn.w / 2, abilityBtn.y + 19, 17,
         G.abilityMode ? '#3a2405' : '#ffffff', 'center', 900);
    text(c, sel.cd > 0 ? 'Cooldown: ' + sel.cd + ' turn' + (sel.cd > 1 ? 's' : '') : sel.acted ? 'Action used' : 'Ready · range ' + (ab.range || 'self'),
         abilityBtn.x + abilityBtn.w / 2, abilityBtn.y + 40, 13, G.abilityMode ? '#6e4a10' : '#bfe9ff', 'center', 700);
  }
  c.fillStyle = G.phase === 'player' ? '#8c2f16' : 'rgba(60,80,95,0.8)';
  rr(c, endBtn.x, endBtn.y, endBtn.w, endBtn.h, 12); c.fill();
  c.strokeStyle = '#ffb347'; c.lineWidth = 1.5; rr(c, endBtn.x, endBtn.y, endBtn.w, endBtn.h, 12); c.stroke();
  text(c, 'END TURN  [Space]', endBtn.x + endBtn.w / 2, endBtn.y + 19, 17, '#ffffff', 'center', 900);
  text(c, keepers().filter(k => !k.acted).length + ' keepers can still act', endBtn.x + endBtn.w / 2, endBtn.y + 40, 13, '#ffd9c4', 'center', 700);
  // combat log
  text(c, '— COMBAT LOG', PANEL.x + 20, 412, 14, '#ffd98a', 'left', 900);
  const lines = G.log.slice(-9);
  lines.forEach((entry, i) => {
    const col = entry.kind === 'good' ? '#a7f3a1' : entry.kind === 'bad' ? '#ff9d8a' : entry.kind === 'sys' ? '#ffe27a' : '#cfe8f5';
    let s = entry.text;
    c.font = '600 13.5px system-ui, sans-serif';
    while (c.measureText(s).width > PANEL.w - 40 && s.length > 4) s = s.slice(0, -2);
    if (s !== entry.text) s += '…';
    text(c, s, PANEL.x + 20, 436 + i * 21, 13.5, col, 'left', 600);
  });
}

function drawHotbar(c) {
  panel(c, 16, 642, 1248, 146, 'rgba(8,28,40,0.9)');
  text(c, 'KEEPERS & ABILITIES — click a card or press Tab to cycle · Q ability · Space end turn · Esc cancel · R restart',
       30, 660, 13.5, '#8fd8ff', 'left', 800);
  const ks = G.units.filter(u => u.side === 'keeper');
  ks.forEach((u, i) => {
    const r = keeperCard(i);
    const isSel = selected() && u.uid === selected().uid;
    c.fillStyle = u.hp <= 0 ? 'rgba(50,50,60,0.85)' : isSel ? 'rgba(255,210,110,0.95)' : 'rgba(18,52,68,0.95)';
    rr(c, r.x, r.y + 22, r.w, r.h - 22, 12); c.fill();
    if (isSel) { c.strokeStyle = '#fff3c4'; c.lineWidth = 3; rr(c, r.x, r.y + 22, r.w, r.h - 22, 12); c.stroke(); }
    const ink = isSel ? '#3a2405' : '#ffffff', sub = isSel ? '#6e4a10' : '#bfe9ff';
    c.fillStyle = u.color; c.beginPath(); c.arc(r.x + 24, r.y + 46, 16, 0, 7); c.fill();
    text(c, u.glyph, r.x + 24, r.y + 46, 17, '#fff', 'center', 900);
    text(c, u.name, r.x + 46, r.y + 40, 17, ink, 'left', 900);
    text(c, u.title, r.x + 46, r.y + 58, 11.5, sub, 'left', 700);
    hpBar(c, r.x + 10, r.y + 70, r.w - 20, u);
    text(c, u.ability.icon + ' ' + u.ability.name, r.x + 10, r.y + 98, 14.5, ink, 'left', 900);
    text(c, u.hp <= 0 ? 'lantern out' : u.cd > 0 ? 'cd ' + u.cd : u.acted ? '✓ acted' : 'ready',
         r.x + r.w - 10, r.y + 98, 12.5, u.cd > 0 || u.acted ? sub : '#5ee06e', 'right', 900);
    text(c, 'MV ' + u.moveLeft + '  ATK ' + u.atk + '  RNG ' + u.range, r.x + 10, r.y + 116, 12, sub, 'left', 700);
  });
  // stats / legend block
  const sx = 24 + 5 * 156 + 8;
  text(c, '★ Kills ' + G.stats.kills + ' · Hits ' + G.stats.hits + '/' + G.stats.shots +
          (G.stats.shots ? ' (' + Math.round(100 * G.stats.hits / G.stats.shots) + '%)' : ''), sx, 690, 16, '#ffd98a', 'left', 900);
  text(c, '◎ Combo hits: ' + G.stats.combos, sx, 714, 15, '#7ad7ff', 'left', 800);
  wrap(c, 'Combos: Sora marks (+4), Pip shoves into flood (6 + soaked), flank for +10%/+2, high steps +15%/+2, reeds block ranged shots.',
       sx, 740, 1248 - (sx - 16) - 24, 13, '#cfe8f5', 18);
}

function drawHighlights(c, t) {
  const sel = selected();
  if (!sel || G.phase !== 'player') return;
  const tile = BOARD.tile;
  if (G.abilityMode) {
    const ab = sel.ability;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (dist(sel, { x, y }) > ab.range) continue;
      c.fillStyle = 'rgba(255,170,60,0.28)';
      c.fillRect(BOARD.x + x * tile + 2, BOARD.y + y * tile + 2, tile - 4, tile - 4);
    }
    if (ab.id === 'burst' && G.hover) { // 3x3 blast footprint
      for (let y = G.hover.y - 1; y <= G.hover.y + 1; y++) for (let x = G.hover.x - 1; x <= G.hover.x + 1; x++) {
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
        c.fillStyle = 'rgba(255,90,50,0.5)';
        c.fillRect(BOARD.x + x * tile + 2, BOARD.y + y * tile + 2, tile - 4, tile - 4);
        c.strokeStyle = '#ffb347'; c.lineWidth = 2;
        c.strokeRect(BOARD.x + x * tile + 3, BOARD.y + y * tile + 3, tile - 6, tile - 6);
      }
    }
    return;
  }
  if (sel.moveLeft > 0) {
    const reach = reachable(sel);
    for (const node of reach.values()) {
      c.fillStyle = 'rgba(80,180,255,0.30)';
      c.fillRect(BOARD.x + node.x * tile + 2, BOARD.y + node.y * tile + 2, tile - 4, tile - 4);
      c.strokeStyle = 'rgba(140,220,255,0.75)'; c.lineWidth = 1.5;
      c.strokeRect(BOARD.x + node.x * tile + 3, BOARD.y + node.y * tile + 3, tile - 6, tile - 6);
      text(c, String(node.cost), BOARD.x + node.x * tile + 11, BOARD.y + node.y * tile + tile - 10, 11, '#dff4ff', 'center', 800);
    }
    if (G.hover && reach.has(G.hover.x + ',' + G.hover.y)) { // path preview dots
      const path = reach.get(G.hover.x + ',' + G.hover.y).path;
      c.fillStyle = '#ffe27a';
      for (const [x, y] of path) { const p = tileCenter(x, y); c.beginPath(); c.arc(p.x, p.y, 5, 0, 7); c.fill(); }
    }
  }
  if (!sel.acted) { // attackable moths get a red target ring
    for (const m of moths()) {
      if (!inRange(sel, m, sel.range)) continue;
      const p = tileCenter(m.x, m.y);
      c.strokeStyle = '#ff5e4d'; c.lineWidth = 3;
      c.beginPath(); c.arc(p.x, p.y, 29 + Math.sin(t * 6) * 2, 0, 7); c.stroke();
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        c.beginPath(); c.moveTo(p.x + dx * 34, p.y + dy * 22); c.lineTo(p.x + dx * 34, p.y + dy * 34); c.lineTo(p.x + dx * 22, p.y + dy * 34); c.stroke();
      }
    }
  }
}

export function draw(c, t) {
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a2436'); bg.addColorStop(0.55, '#071a29'); bg.addColorStop(1, '#04101c');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  // drifting fireflies / lantern motes
  for (let i = 0; i < 46; i++) {
    const fx = (hash(i, 3) * W + Math.sin(t * 0.4 + i) * 22 + W) % W;
    const fy = (hash(i, 9) * H + Math.cos(t * 0.3 + i * 1.7) * 16 + H) % H;
    c.fillStyle = 'rgba(255,214,140,' + (0.14 + 0.2 * Math.abs(Math.sin(t * 1.4 + i))) + ')';
    c.beginPath(); c.arc(fx, fy, 1.8, 0, 7); c.fill();
  }
  c.save();
  if (G.shake > 0.2) c.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  drawTop(c);
  drawInitiative(c);
  // board frame + tiles
  c.fillStyle = '#3a2c1c'; rr(c, BOARD.x - 8, BOARD.y - 8, COLS * BOARD.tile + 16, ROWS * BOARD.tile + 16, 14); c.fill();
  c.strokeStyle = '#c9973f'; c.lineWidth = 2.5; rr(c, BOARD.x - 8, BOARD.y - 8, COLS * BOARD.tile + 16, ROWS * BOARD.tile + 16, 14); c.stroke();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(c, x, y, t);
  drawHighlights(c, t);
  if (G.hover && G.phase === 'player') {
    c.strokeStyle = '#ffffff'; c.lineWidth = 2.5;
    c.strokeRect(BOARD.x + G.hover.x * BOARD.tile + 2, BOARD.y + G.hover.y * BOARD.tile + 2, BOARD.tile - 4, BOARD.tile - 4);
  }
  const sorted = G.units.filter(u => u.hp > 0).slice().sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(c, u, t);
  // projectiles, particles, floaters
  for (const p of G.projectiles) {
    const x = BOARD.x + p.x * BOARD.tile, y = BOARD.y + p.y * BOARD.tile;
    c.strokeStyle = p.color; c.lineWidth = 3.5;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x - (p.tx - p.x) * 9, y - (p.ty - p.y) * 9); c.stroke();
    c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.fill();
  }
  for (const p of G.particles) {
    c.globalAlpha = Math.max(0, 1 - p.t / p.life);
    c.fillStyle = p.color;
    c.beginPath(); c.arc(BOARD.x + p.x * BOARD.tile, BOARD.y + p.y * BOARD.tile, p.r, 0, 7); c.fill();
  }
  c.globalAlpha = 1;
  for (const f of G.floaters) {
    const p = tileCenter(f.x, f.y);
    const rise = (f.t / f.life) * 44;
    c.globalAlpha = Math.max(0, 1 - Math.max(0, f.t / f.life - 0.55) / 0.45);
    c.font = '900 ' + (f.big ? 25 : 19) + 'px system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 5; c.strokeStyle = 'rgba(3,14,22,0.9)';
    c.strokeText(f.text, p.x, p.y - rise);
    c.fillStyle = f.color; c.fillText(f.text, p.x, p.y - rise);
  }
  c.globalAlpha = 1;
  drawSidePanel(c);
  drawHotbar(c);
  // banner
  if (G.banner) {
    const a = Math.min(1, G.banner.t * 4, (G.banner.life - G.banner.t) * 2.5);
    c.globalAlpha = Math.max(0, a);
    panel(c, 190, 300, 620, 104, 'rgba(5,20,32,0.88)');
    text(c, G.banner.text, 500, 336, 36, G.banner.color, 'center', 900);
    c.font = '600 16px system-ui, sans-serif';
    const subW = Math.min(560, c.measureText(G.banner.sub).width);
    wrap(c, G.banner.sub, 500 - subW / 2, 372, 560, 16, '#eaf6ff', 21);
    c.globalAlpha = 1;
  }
  // end-of-map overlay (board stays visible behind it)
  if (G.phase === 'won' || G.phase === 'lost' || G.phase === 'mapclear') {
    panel(c, 150, 452, 700, 150, 'rgba(5,20,32,0.92)');
    const title = G.phase === 'won' ? '★ THE SHRINE BURNS BRIGHT!' : G.phase === 'lost' ? '● THE SHRINE GOES DARK' : '✦ MAP CLEARED!';
    text(c, title, 500, 492, 32, G.phase === 'lost' ? '#ff8a7a' : '#a7f3a1', 'center', 900);
    const sub = G.phase === 'mapclear'
      ? 'Keepers rest by the heart (+9 HP). Click anywhere to sail to ' + MAPS[G.mapIdx + 1].name + '.'
      : 'Kills ' + G.stats.kills + ' · Accuracy ' + (G.stats.shots ? Math.round(100 * G.stats.hits / G.stats.shots) + '%' : '—') +
        ' · Combo hits ' + G.stats.combos + ' · Heart ' + heart().hp + '/' + heart().max + ' HP — press R or click to play again.';
    wrap(c, sub, 200, 530, 600, 16.5, '#eaf6ff', 23);
  }
  c.restore();
}
