# Lanternfall Shrine

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Ruiii-newbie/best-turn-based-tactics-game-20261213-1600-entry/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Ruiii-newbie/best-turn-based-tactics-game-20261213-1600-entry/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

Bounty: https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600

**Push the rust-moths into the flood. Mark them. Flank them. Keep the heart lit.**

A complete turn-based tactics game in plain static files (no build step, no network,
no libraries). Five lantern-keeper sprites — Warden, Archer, Healer, Pyre, Runner —
defend the shrine heart across three flooded grid maps against an escalating
rust-moth swarm, ending with the Drowned Idol.

## How to play

- Click a keeper (or press **Tab**), click a blue tile to move, click a moth in the
  red target ring to attack. **Q** uses the selected keeper's ability, **Space** ends
  the turn, **Esc** cancels targeting, **R** restarts.
- Hover any moth before striking: the damage preview names every modifier — base
  accuracy, lantern-steps high ground (+15%/+2), reed cover vs ranged (-25%), flank
  (+10%/+2), Lantern Mark (+4), soaked (+3) — plus crit chance and a LETHAL flag.
  Misses explain themselves in the combat log ("reed cover swallowed the shot").
- Terrain changes the plan: floodwater costs 2 to wade and bites for 4 a turn
  (6 + soaked when Pip shoves you in), pillars block movement and shots, plank
  bridges are the safe crossing, reed beds hide you from spitters.
- Combos: Sora marks (+4 for everyone) → Ember bursts the marked cluster (3×3),
  Pip shoves moths into the flood, Wren slipstreams behind the line to flank,
  Moss mends and dries soaked lanterns. Cooldowns tick per keeper turn.
- The initiative bar shows the full turn order; Hull Brutes and the Idol march on
  the heart itself (34 HP) while skitters hunt your wounded. Clear all three maps
  to win; lose every keeper or the heart and the shrine goes dark.

## Layout

- `game/index.html` — page shell; `game/src/data.js` — terrain, classes, maps;
  `game/src/engine.js` — rules, pathfinding, preview math, enemy AI;
  `game/src/render.js` — all canvas painting; `game/src/main.js` — input, loop,
  synthesized WebAudio sound, and screenshot staging.
- `?shot=1..4` renders deterministic mid-game scenes (cover preview, ability combo,
  enemy turn, victory) built from real game state.
- `main.ts` copies `game/` + `screenshots/` to `/output` and writes the dossier via
  the vendored make.fun library. Serve locally with `node serve.ts`.
