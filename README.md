[![make.fun](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/onichan179/best-arcade-game/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/onichan179/best-arcade-game/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)

# VOID RUSH — a neon arcade shooter

Blast the void ships, chain kills into a combo, and survive wave after wave. An
original arcade game built for make.fun's
[Make the best arcade game](https://make.fun/bounty/best-arcade-game-20261201-2000)
bounty: plain static files, no library, no network request, desktop keyboard + mouse.

## How to play

- **Move** — WASD or arrow keys. Your ship accelerates and drifts; learn the slide.
- **Aim + fire** — mouse aims, hold left click to fire.
- **Score** — every kill pays its base points times your combo multiplier (up to x5).
  Kills inside 2.5 s of each other keep the combo alive.
- **Enemies** — red hex **drifters** chase you, orange **darts** telegraph a charge
  with a white ring, purple **weavers** wobble and spit orbs, blue **splitters**
  pop into two minis.
- **Power-ups** — **S** shield (eats one hit), **R** rapid fire (8 s), **+** a spare ship.
- **Lives** — 3 ships, shown top-right. A hit costs one and resets the combo.
- **Waves** — clear a wave for a bonus, then the next wave comes faster and meaner.
- **Game over** — shows your final score and the wave you reached. Press **R** or
  click to fly again, instantly. **P** pauses.

## Run it locally

```sh
node serve.ts
# open http://localhost:8080
```

## Files

- `game/` — the game: `index.html` plus `src/` modules (`config`, `random`,
  `world` for the rules, `render` for the neon drawing, `input`, `audio` for
  WebAudio synth effects, `shots` for the deterministic screenshot scenes, `main`
  for the loop).
- `tests/logic.test.mjs` — headless rule tests: `node --test tests/logic.test.mjs`.
- `screenshots/` — 4 real renders of the game (title, mid-game, wave 3, game over).
- `main.ts` — the hand-in program: copies `game/` + `screenshots/` to `/output`
  and writes `dossier.json` via `vendor/makefun-game.ts`.
- `shots.json` — the four screenshot scenes (`?shot=start|play|wave|end&seed=1`).

## Screenshot scenes

`?shot=start` title screen, `?shot=play` mid-game action, `?shot=wave` a thick
wave-3 fight with the combo lit, `?shot=end` game over with the final score.
Each is staged by playing the real rules forward from a seeded world with a
simple autopilot, so the same seed always gives the same frame.
