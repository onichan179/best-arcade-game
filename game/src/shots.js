// The screenshot scenes behind ?shot=start|play|wave|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot
// (flee what is close, chase the nearest power-up, aim at the nearest ship and hold the
// trigger), so the frame is what a short game really looks like and the same seed always
// gives the same frame.
import { FIELD, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_LIMIT_SECONDS = 90;
const WAVE_LIMIT_SECONDS = 240;
const END_LIMIT_SECONDS = 600;
/** The end scene's pilot fights for this long, then gives up and lets the void take it. */
const END_FIGHT_SECONDS = 20;
const SAMPLE = STEP;

function aliveEnemies(state) {
  let n = 0;
  for (const e of state.enemies) if (e.active) n += 1;
  return n;
}

function nearestEnemy(state) {
  const p = state.player;
  let best = null;
  let bestD = Infinity;
  for (const e of state.enemies) {
    if (!e.active) continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

/**
 * The autopilot's input for one step. `dodge` false means stand still and never fire:
 * the end scene's pilot after its fighting seconds are up.
 */
function autopilot(state, dodge) {
  const p = state.player;
  if (!dodge) return { mx: 0, my: 0, aimX: p.x, aimY: p.y - 200, firing: false };
  let mx = 0;
  let my = 0;
  // Flee anything close, harder the closer it is — and dodge enemy orbs too.
  for (const e of state.enemies) {
    if (!e.active) continue;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d < 230 && d > 1) {
      const w = (230 - d) / 230;
      mx += (dx / d) * w;
      my += (dy / d) * w;
    }
  }
  for (const o of state.orbs) {
    if (!o.active) continue;
    const dx = p.x - o.x;
    const dy = p.y - o.y;
    const d = Math.hypot(dx, dy);
    if (d < 130 && d > 1) {
      const w = (130 - d) / 130;
      mx += (dx / d) * w * 1.2;
      my += (dy / d) * w * 1.2;
    }
  }
  // Chase a nearby power-up, but only when nothing is breathing down its neck.
  let nearestThreat = Infinity;
  for (const e of state.enemies) {
    if (!e.active) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < nearestThreat) nearestThreat = d;
  }
  let power = null;
  let powerD = Infinity;
  for (const item of state.powerups) {
    if (!item.active) continue;
    const d = Math.hypot(item.x - p.x, item.y - p.y);
    if (d < powerD) {
      powerD = d;
      power = item;
    }
  }
  if (power !== null && powerD < 340 && nearestThreat > 200) {
    mx += ((power.x - p.x) / powerD) * 0.9;
    my += ((power.y - p.y) / powerD) * 0.9;
  }
  // Stay off the walls.
  const margin = 130;
  if (p.x < margin) mx += (margin - p.x) / margin;
  if (p.x > FIELD.width - margin) mx -= (p.x - (FIELD.width - margin)) / margin;
  if (p.y < margin) my += (margin - p.y) / margin;
  if (p.y > FIELD.height - margin) my -= (p.y - (FIELD.height - margin)) / margin;
  mx = Math.max(-1, Math.min(1, mx));
  my = Math.max(-1, Math.min(1, my));
  // Aim at the nearest ship, leading it slightly, and hold the trigger.
  const target = nearestEnemy(state);
  if (target === null) return { mx, my, aimX: p.x, aimY: p.y - 200, firing: false };
  return {
    mx,
    my,
    aimX: target.x + target.vx * 0.15,
    aimY: target.y + target.vy * 0.15,
    firing: true,
  };
}

/**
 * Set `world` to the named scene (start, play, wave or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'wave' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) {
      world.step(STEP, { mx: 0, my: 0, aimX: 640, aimY: 200, firing: false }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    // Play on until the field is busy — wave 2 or later, six ships up, combo lit —
    // or the cap hits, so the frame shows a real fight, not an empty sky.
    for (let i = 0; i < PLAY_LIMIT_SECONDS / STEP; i += 1) {
      if (world.step(STEP, autopilot(world.state, true), false) & EVENT_OVER) break;
      const s = world.state;
      if (s.wave >= 2 && aliveEnemies(s) >= 6 && s.combo >= 3) break;
    }
    const over = world.state.lives === 0;
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'wave') {
    // Play on until the wave-5 boss warning sounds, and freeze the frame there:
    // the WARNING banner, the Void Lord dropping in and the boss health bar.
    // If the pilot dies on the way, stage the warning directly from the real rules.
    for (let i = 0; i < WAVE_LIMIT_SECONDS / STEP; i += 1) {
      if (world.step(STEP, autopilot(world.state, true), false) & EVENT_OVER) break;
      const s = world.state;
      if (s.wave >= 5 && s.waveState === 'warning') {
        // Let the boss drop most of the way in while the banner is still up.
        for (let j = 0; j < 42; j += 1) world.step(STEP, autopilot(world.state, true), false);
        return { screen: SCREEN_PLAY, best: world.state.score };
      }
    }
    world.stageBossWarning();
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  // end: fight a while, then stand still and let the void finish the run.
  for (let i = 0; i < END_LIMIT_SECONDS / STEP; i += 1) {
    const dodge = world.state.elapsed < END_FIGHT_SECONDS;
    if (world.step(STEP, autopilot(world.state, dodge), false) & EVENT_OVER) break;
  }
  const over = world.state.lives === 0;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
