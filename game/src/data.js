// Lanternfall Shrine — data tables: terrain, keeper classes, rust-moth kinds, and the
// three flooded maps. Everything the rules and the painter need to agree on lives here.

export const COLS = 12;
export const ROWS = 8;

// Terrain glyphs used by the map strings below.
//   .  shrine stone      ~  floodwater (hazard)   ^  lantern steps (high ground)
//   F  reed beds (cover) #  carved pillar (blocks) =  plank bridge over flood
export const TERRAIN = {
  '.': { name: 'Shrine stone', cost: 1, cover: 0,  high: false, hazard: 0, blocks: false,
         blurb: 'Worn temple flagstones. No modifier.' },
  '~': { name: 'Floodwater',   cost: 2, cover: 0,  high: false, hazard: 4, blocks: false,
         blurb: 'Costs 2 to wade. 4 damage at turn start; 6 if shoved in.' },
  '^': { name: 'Lantern steps', cost: 1, cover: 0, high: true,  hazard: 0, blocks: false,
         blurb: 'High ground: +15% to hit, +2 damage.' },
  'F': { name: 'Reed beds',    cost: 1, cover: 25, high: false, hazard: 0, blocks: false,
         blurb: 'Cover: attackers suffer -25% to hit you here.' },
  '#': { name: 'Carved pillar', cost: 99, cover: 0, high: false, hazard: 0, blocks: true,
         blurb: 'Blocks movement and shots. Plan around it.' },
  '=': { name: 'Plank bridge', cost: 1, cover: 0,  high: false, hazard: 0, blocks: false,
         blurb: 'Dry planks over the flood. The safe crossing.' },
};

// The five lantern keepers. `ability` is the labelled hotbar slot each one carries;
// cooldowns tick down at the start of the player phase.
export const KEEPERS = [
  { id: 'pip',   name: 'Pip',   title: 'Lantern Warden', glyph: 'P', color: '#ffb347', dark: '#8a4d12',
    hp: 36, move: 4, atk: 9, range: 1, speed: 6,
    weapon: 'Brass lantern-staff',
    ability: { id: 'shove', name: 'Shove', icon: '»', cd: 2, range: 1,
               blurb: 'Push an adjacent moth 2 tiles. Into flood = 6 damage + soaked.' } },
  { id: 'sora',  name: 'Sora',  title: 'Tide Archer', glyph: 'S', color: '#4fd8e8', dark: '#14606e',
    hp: 24, move: 4, atk: 7, range: 3, speed: 8,
    weapon: 'Reed longbow',
    ability: { id: 'mark', name: 'Lantern Mark', icon: '◎', cd: 2, range: 4,
               blurb: 'Mark a moth: every keeper deals +4 damage to it. The combo starter.' } },
  { id: 'moss',  name: 'Moss',  title: 'Bell Healer', glyph: 'M', color: '#8fe388', dark: '#2e6b2a',
    hp: 27, move: 4, atk: 5, range: 2, speed: 5,
    weapon: 'Chime hammer',
    ability: { id: 'mend', name: 'Mend', icon: '✚', cd: 2, range: 3,
               blurb: 'Restore 13 HP to a keeper and dry their soaked lantern.' } },
  { id: 'ember', name: 'Ember', title: 'Censer Pyre', glyph: 'E', color: '#ff7a59', dark: '#8c2f16',
    hp: 26, move: 3, atk: 6, range: 2, speed: 4,
    weapon: 'Swinging censer',
    ability: { id: 'burst', name: 'Censer Burst', icon: '✸', cd: 3, range: 3,
               blurb: 'Fireball a 3x3 area: 8 damage to every moth inside. Friendly-safe.' } },
  { id: 'wren',  name: 'Wren',  title: 'Skiff Runner', glyph: 'W', color: '#d9a7ff', dark: '#5d2e8c',
    hp: 23, move: 6, atk: 6, range: 1, speed: 10,
    weapon: 'Twin oar-knives',
    ability: { id: 'slip', name: 'Slipstream', icon: '≋', cd: 2, range: 0,
               blurb: 'Refill all movement and act again. Reposition, flank, finish.' } },
];

// The rust-moth swarm. `brain` steers the enemy AI: chasers hunt keepers, spitters keep
// their distance, brutes march on the shrine heart itself.
export const MOTHS = {
  moth:    { name: 'Rust Moth',    glyph: 'm', color: '#c96f4a', dark: '#5e2c17',
             hp: 14, move: 4, atk: 6, range: 1, speed: 5, brain: 'chase',
             blurb: 'Gnaws lantern glass. Hunts the nearest keeper.' },
  skitter: { name: 'Skitter',      glyph: 's', color: '#e8c84f', dark: '#6e5410',
             hp: 11, move: 6, atk: 5, range: 1, speed: 9, brain: 'chase',
             blurb: 'Fast and fragile. Loves a wounded keeper.' },
  spitter: { name: 'Spitter',      glyph: 't', color: '#7fd069', dark: '#2f5e24',
             hp: 12, move: 3, atk: 6, range: 3, speed: 6, brain: 'kite',
             blurb: 'Spits rust-slime from range 3. Keeps its distance.' },
  brute:   { name: 'Hull Brute',   glyph: 'B', color: '#9b5de5', dark: '#3d1a66',
             hp: 30, move: 3, atk: 10, range: 1, speed: 3, brain: 'heart',
             blurb: 'A drowned hull with wings. Marches straight for the shrine heart.' },
  idol:    { name: 'Drowned Idol', glyph: 'I', color: '#f15bb5', dark: '#6e1447',
             hp: 46, move: 2, atk: 11, range: 2, speed: 2, brain: 'heart',
             blurb: 'The old god, rusted through. End it before it ends the shrine.' },
};

// Three maps, one shrine, rising water. Keepers deploy on the west stones, the heart
// sits mid-shrine, and each wave pours in from the flooded east gate.
export const MAPS = [
  {
    name: 'Map 1 · The Sunken Court',
    objective: 'Defeat every rust-moth. Keep the shrine heart lit.',
    rows: [
      '..F...~~..F.',
      '.^..#~~~~...',
      '....#~~==...',
      '.F....~~.#..',
      '....F.~~....',
      '.^...#~~==F.',
      '....#~~~~...',
      '..F...~~..^.',
    ],
    keepers: [[1, 1], [1, 3], [0, 4], [1, 5], [2, 6]],
    heart: [3, 3],
    moths: [
      ['moth', 9, 1], ['moth', 10, 3], ['skitter', 9, 5],
      ['spitter', 10, 6], ['moth', 8, 4], ['skitter', 10, 1],
    ],
  },
  {
    name: 'Map 2 · Reedmarket Steps',
    objective: 'A Hull Brute is coming for the heart. Mark it, flank it, drown it.',
    rows: [
      '.F..^..~~.F.',
      '....#~~~~#..',
      '.^..F~~==...',
      '..#...~~..F.',
      '.F....~~#...',
      '...#F.~~==^.',
      '.^....~~~~..',
      '..F..#~~..F.',
    ],
    keepers: [[1, 2], [0, 3], [1, 4], [2, 5], [1, 6]],
    heart: [3, 4],
    moths: [
      ['brute', 10, 4], ['moth', 9, 2], ['moth', 9, 6], ['spitter', 11, 2],
      ['spitter', 11, 6], ['skitter', 8, 3], ['skitter', 8, 5], ['moth', 10, 1],
    ],
  },
  {
    name: 'Map 3 · The Drowned Idol',
    objective: 'The Idol wakes. Burn the swarm down before the heart goes dark.',
    rows: [
      '..F.~~..#F..',
      '.^..~~F.....',
      '....~~==#...',
      '.#..~~...F..',
      '..F.~~#.....',
      '.^..~~==..F.',
      '....~~..#...',
      '..F.~~.^..F.',
    ],
    keepers: [[1, 1], [1, 3], [0, 4], [1, 5], [2, 6]],
    heart: [3, 3],
    moths: [
      ['idol', 10, 3], ['brute', 9, 5], ['spitter', 11, 1], ['spitter', 11, 6],
      ['moth', 8, 2], ['moth', 8, 5], ['skitter', 9, 1], ['skitter', 9, 6],
      ['moth', 10, 4],
    ],
  },
];

export const HEART = { name: 'Shrine Heart', hp: 34 };
