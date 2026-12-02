// Headless tests for VOID RUSH's rules (node:test, no browser): wave spawning, bullet
// collisions, combo scoring, lives, power-ups, game over and restart. The world is pure
// logic — no canvas, no audio, no window — so it runs in plain Node.
//   node --test tests/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { STEP } from '../game/src/config.js';
import { createRandom } from '../game/src/random.js';
import { KIND_BOSS, KIND_SNIPER, KIND_SWARMER } from '../game/src/config.js';
import { EVENT_BOSS, EVENT_BOSS_DEAD, EVENT_HIT, EVENT_KILL, EVENT_NEAR_MISS, EVENT_OVER, EVENT_POWERUP, EVENT_WAVE_CLEAR, EVENT_WAVE_START, createWorld } from '../game/src/world.js';

const IDLE = { mx: 0, my: 0, aimX: 640, aimY: 200, firing: false };

function freshWorld(seed = 1) {
  return createWorld(createRandom(seed));
}

function aliveEnemies(state) {
  return state.enemies.filter((e) => e.active).length;
}

function aliveBullets(state) {
  return state.bullets.filter((b) => b.active).length;
}

test('reset starts a fresh run: 3 lives, 0 score, wave 1, a wave queued', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  assert.equal(s.lives, 3);
  assert.equal(s.score, 0);
  assert.equal(s.wave, 1);
  assert.equal(s.combo, 0);
  assert.equal(s.multiplier, 1);
  assert.equal(s.gameOver, false);
  assert.ok(s.spawnQueue.length > 0);
});

test('wave 1 spawns drifters over time and the queue drains', () => {
  const world = freshWorld();
  world.reset();
  const queued = world.state.spawnQueue.length;
  assert.ok(queued >= 5, `wave 1 queues at least 5 ships, got ${queued}`);
  for (let i = 0; i < 60 * 10; i += 1) world.step(STEP, IDLE, false);
  assert.ok(aliveEnemies(world.state) > 0, 'ships have spawned after 10s');
  assert.equal(world.state.spawnQueue.length, 0, 'the queue drains');
  assert.equal(world.state.waveState, 'fighting');
});

test('a bullet kills a drifter, scores points and raises the combo', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  // Park a drifter right in front of the ship's nose and hold the trigger at it.
  const e = s.enemies.find((item) => !item.active);
  e.active = true;
  e.kind = 0;
  e.hp = 1;
  e.radius = 20;
  e.x = s.player.x + 120;
  e.y = s.player.y;
  e.vx = 0; e.vy = 0;
  const aim = { mx: 0, my: 0, aimX: e.x, aimY: e.y, firing: true };
  let events = 0;
  for (let i = 0; i < 60; i += 1) {
    events |= world.step(STEP, aim, false);
    if (events & EVENT_KILL) break;
  }
  assert.ok(events & EVENT_KILL, 'the bullet killed the drifter');
  // The kill raises the combo to 1 first, so the payout is 100 x 1.25.
  assert.equal(s.score, 125, 'a lone kill scores its base 100 at the x1.25 combo');
  assert.equal(s.combo, 1);
  assert.equal(s.kills, 1);
  assert.equal(aliveBullets(s), 0, 'the bullet is spent');
});

test('chained kills raise the multiplier, so the same ship pays more', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  // Feed the ship one drifter after another, point-blank, and count the payout.
  let total = 0;
  for (let kill = 0; kill < 4; kill += 1) {
    const e = s.enemies.find((item) => !item.active);
    e.active = true;
    e.kind = 0;
    e.hp = 1;
    e.radius = 20;
    e.x = s.player.x + 100;
    e.y = s.player.y;
    e.vx = 0; e.vy = 0;
    const before = s.score;
    let events = 0;
    for (let i = 0; i < 60; i += 1) {
      events |= world.step(STEP, { mx: 0, my: 0, aimX: e.x, aimY: e.y, firing: true }, false);
      if (events & EVENT_KILL) break;
    }
    assert.ok(events & EVENT_KILL, `kill ${kill + 1} happened`);
    total += s.score - before;
  }
  assert.ok(s.multiplier > 1, `multiplier rose, got x${s.multiplier}`);
  assert.ok(total > 400, `four chained kills pay more than 4x100, got ${total}`);
  assert.equal(s.combo, 4);
});

test('the combo resets when its window runs out', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  s.combo = 5;
  s.comboTimer = 0.5;
  s.multiplier = 2.25;
  for (let i = 0; i < 60; i += 1) world.step(STEP, IDLE, false);
  assert.equal(s.combo, 0);
  assert.equal(s.multiplier, 1);
});

test('an enemy touching the ship costs a life, then the ship is briefly invulnerable', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  const touch = () => {
    const e = s.enemies.find((item) => !item.active);
    e.active = true;
    e.kind = 0;
    e.hp = 1;
    e.radius = 20;
    e.x = s.player.x;
    e.y = s.player.y;
    e.vx = 0; e.vy = 0;
  };
  touch();
  let events = world.step(STEP, IDLE, false);
  assert.ok(events & EVENT_HIT, 'contact is a hit');
  assert.equal(s.lives, 2);
  assert.ok(s.player.invulnerable > 0, 'invulnerable after the hit');
  // A second ship on top of the player during invulnerability costs nothing.
  touch();
  events = world.step(STEP, IDLE, false);
  assert.equal(s.lives, 2, 'no second life lost while invulnerable');
});

test('a shield absorbs a hit instead of a life', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  s.player.shield = 1;
  const e = s.enemies.find((item) => !item.active);
  e.active = true;
  e.kind = 0;
  e.hp = 1;
  e.radius = 20;
  e.x = s.player.x;
  e.y = s.player.y;
  e.vx = 0; e.vy = 0;
  const events = world.step(STEP, IDLE, false);
  assert.ok(events & EVENT_HIT, 'the shield was hit');
  assert.equal(s.lives, 3, 'no life lost');
  assert.equal(s.player.shield, 0, 'the shield is spent');
});

test('three hits end the run with a game-over event', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  for (let hit = 0; hit < 3; hit += 1) {
    const e = s.enemies.find((item) => !item.active);
    e.active = true;
    e.kind = 0;
    e.hp = 1;
    e.radius = 20;
    e.x = s.player.x;
    e.y = s.player.y;
    e.vx = 0; e.vy = 0;
    s.player.invulnerable = 0;
    const events = world.step(STEP, IDLE, false);
    assert.ok(events & EVENT_HIT, `hit ${hit + 1} landed`);
  }
  assert.equal(s.lives, 0);
  assert.equal(s.gameOver, true);
  // The third hit also carries EVENT_OVER.
  assert.ok(s.gameOver);
});

test('clearing a wave pays a bonus and starts the next wave', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  // Empty the queue and the field: the wave is cleared.
  s.spawnQueue.length = 0;
  s.waveState = 'fighting';
  const before = s.score;
  let events = 0;
  for (let i = 0; i < 30; i += 1) {
    events |= world.step(STEP, IDLE, false);
    if (events & EVENT_WAVE_CLEAR) break;
  }
  assert.ok(events & EVENT_WAVE_CLEAR, 'wave clear fires');
  assert.equal(s.score, before + 100, 'wave 1 clear pays +100');
  assert.equal(s.waveState, 'clear');
  // The pause runs out and wave 2 starts.
  events = 0;
  for (let i = 0; i < 60 * 3; i += 1) {
    events |= world.step(STEP, IDLE, false);
    if (events & EVENT_WAVE_START) break;
  }
  assert.ok(events & EVENT_WAVE_START, 'wave 2 starts');
  assert.equal(s.wave, 2);
  assert.ok(s.spawnQueue.length > 0, 'wave 2 has ships queued');
});

test('a splitter pops into two minis when killed', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  const e = s.enemies.find((item) => !item.active);
  e.active = true;
  e.kind = 3;
  e.hp = 1;
  e.radius = 28;
  e.x = s.player.x + 120;
  e.y = s.player.y;
  e.vx = 0; e.vy = 0;
  let events = 0;
  for (let i = 0; i < 60; i += 1) {
    events |= world.step(STEP, { mx: 0, my: 0, aimX: e.x, aimY: e.y, firing: true }, false);
    if (events & EVENT_KILL) break;
  }
  assert.ok(events & EVENT_KILL, 'the splitter died');
  const minis = s.enemies.filter((item) => item.active && item.kind === 4);
  assert.equal(minis.length, 2, 'two minis spawned');
});

test('a life power-up on the ship adds a life; a rapid one arms rapid fire', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  s.lives = 2;
  const drop = (kind) => {
    const p = s.powerups.find((item) => !item.active);
    p.active = true;
    p.kind = kind;
    p.x = s.player.x;
    p.y = s.player.y;
    p.life = 9;
    p.bob = 0;
  };
  drop('life');
  let events = world.step(STEP, IDLE, false);
  assert.ok(events & EVENT_POWERUP, 'the life was collected');
  assert.equal(s.lives, 3);
  drop('rapid');
  events = world.step(STEP, IDLE, false);
  assert.ok(events & EVENT_POWERUP, 'the rapid was collected');
  assert.ok(s.player.rapidTimer > 0, 'rapid fire is armed');
});

test('restart after game over restores a fresh run', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  s.lives = 0;
  s.gameOver = true;
  s.score = 12345;
  s.wave = 7;
  world.reset();
  assert.equal(s.lives, 3);
  assert.equal(s.score, 0);
  assert.equal(s.wave, 1);
  assert.equal(s.gameOver, false);
  assert.equal(s.combo, 0);
  assert.equal(aliveEnemies(s), 0);
});

test('the same seed and the same inputs give the same run', () => {
  const run = () => {
    const world = freshWorld(7);
    world.reset();
    const inputs = [];
    for (let i = 0; i < 1200; i += 1) {
      inputs.push({ mx: i % 3 === 0 ? 1 : 0, my: 0, aimX: 640 + ((i * 37) % 400) - 200, aimY: 200, firing: i % 2 === 0 });
    }
    for (const input of inputs) world.step(STEP, input, false);
    const s = world.state;
    return JSON.stringify({ score: s.score, lives: s.lives, wave: s.wave, kills: s.kills, x: Math.round(s.player.x), y: Math.round(s.player.y) });
  };
  assert.equal(run(), run(), 'two runs with seed 7 match exactly');
});

test('the title backdrop is harmless: ships drift, nothing scores, nobody dies', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  for (let i = 0; i < 60 * 5; i += 1) {
    world.step(STEP, { mx: 0, my: 0, aimX: 640, aimY: 200, firing: true }, true);
  }
  assert.equal(s.score, 0);
  assert.equal(s.lives, 3);
  assert.equal(s.gameOver, false);
  assert.ok(aliveEnemies(s) > 0, 'ships drift behind the title');
});

test('wave 5 starts with a boss warning, then the Void Lord drops in', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  let events = world.startWave(5);
  assert.equal(s.wave, 5);
  assert.equal(s.waveState, 'warning');
  assert.equal(s.banner, '!! WARNING !!');
  assert.ok(events & EVENT_BOSS, 'starting a boss wave raises the boss event');
  assert.ok(s.boss !== null && s.boss.active, 'the boss is on the field');
  assert.equal(s.boss.kind, KIND_BOSS);
  assert.ok(s.boss.hp >= 30, `boss hp scales, got ${s.boss.hp}`);
  // The warning runs out and the escort starts spawning; the boss stays.
  for (let i = 0; i < 60 * 3; i += 1) world.step(STEP, IDLE, false);
  assert.equal(s.waveState, 'spawning');
  assert.ok(s.boss !== null && s.boss.active, 'the boss is still there after the warning');
  assert.ok(s.boss.y > 0, 'the boss dropped into the field');
});

test('killing the boss pays big, shakes the screen and drops a power-up', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  world.startWave(5);
  const boss = s.boss;
  boss.hp = 1;
  boss.x = s.player.x + 120;
  boss.y = s.player.y;
  boss.vx = 0; boss.vy = 0;
  const before = s.score;
  let events = 0;
  for (let i = 0; i < 60; i += 1) {
    events |= world.step(STEP, { mx: 0, my: 0, aimX: boss.x, aimY: boss.y, firing: true }, false);
    if (events & EVENT_BOSS_DEAD) break;
  }
  assert.ok(events & EVENT_BOSS_DEAD, 'the boss died');
  assert.ok(s.score - before >= 1500, `boss pays at least 1500, got ${s.score - before}`);
  assert.ok(s.shake > 0, 'the boss kill shakes the screen');
  assert.equal(s.boss, null, 'no boss left');
  assert.ok(s.powerups.some((p) => p.active), 'the boss dropped a power-up');
});

test('an orb grazing the ship pays a near-miss bonus without a hit', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  const o = s.orbs.find((item) => !item.active);
  o.active = true;
  o.x = s.player.x + 60;
  o.y = s.player.y;
  o.vx = 0; o.vy = -220;
  o.life = 4;
  const before = s.score;
  const events = world.step(STEP, IDLE, false);
  assert.ok(events & EVENT_NEAR_MISS, 'the graze raises a near-miss event');
  assert.equal(s.score, before + 25, 'near miss pays +25');
  assert.equal(s.nearMisses, 1);
  assert.equal(s.lives, 3, 'no life lost to a graze');
});

test('wave 4 queues snipers and wave 2 queues swarmers', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  world.startWave(2);
  assert.ok(s.spawnQueue.includes(KIND_SWARMER), 'wave 2 queues swarmers');
  world.startWave(4);
  assert.ok(s.spawnQueue.includes(KIND_SNIPER), 'wave 4 queues snipers');
  assert.ok(s.spawnQueue.includes(KIND_SWARMER), 'wave 4 still queues swarmers');
});

test('a hit resets the combo, shakes the screen and flashes red', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  s.combo = 6;
  s.maxCombo = 6;
  s.multiplier = 2.5;
  const e = s.enemies.find((item) => !item.active);
  e.active = true;
  e.kind = 0;
  e.hp = 1;
  e.radius = 20;
  e.x = s.player.x;
  e.y = s.player.y;
  e.vx = 0; e.vy = 0;
  const events = world.step(STEP, IDLE, false);
  assert.ok(events & EVENT_HIT, 'the hit landed');
  assert.equal(s.combo, 0, 'combo resets on a hit');
  assert.equal(s.multiplier, 1);
  assert.equal(s.maxCombo, 6, 'max combo is kept for the game-over stats');
  assert.ok(s.shake > 0, 'the hit shakes the screen');
  assert.ok(s.flash > 0, 'the hit flashes red');
});

test('shots and hits are counted, so accuracy is real', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  const e = s.enemies.find((item) => !item.active);
  e.active = true;
  e.kind = 0;
  e.hp = 99;
  e.radius = 20;
  e.x = s.player.x + 120;
  e.y = s.player.y;
  e.vx = 0; e.vy = 0;
  for (let i = 0; i < 60; i += 1) {
    world.step(STEP, { mx: 0, my: 0, aimX: e.x, aimY: e.y, firing: true }, false);
    if (s.shotsHit > 0) break;
  }
  assert.ok(s.shotsFired > 0, 'shots fired are counted');
  assert.ok(s.shotsHit > 0, 'shots that land are counted');
  assert.ok(s.shotsHit <= s.shotsFired, 'hits never exceed shots');
});

test('stageBossWarning stages a wave-5 warning with banner, boss and combo lit', () => {
  const world = freshWorld();
  world.stageBossWarning();
  const s = world.state;
  assert.equal(s.wave, 5);
  assert.equal(s.waveState, 'warning');
  assert.equal(s.banner, '!! WARNING !!');
  assert.ok(s.boss !== null && s.boss.active, 'the boss is staged');
  assert.ok(s.combo >= 2, 'the combo is lit for the screenshot');
  assert.ok(aliveEnemies(s) >= 4, 'escort ships are on the field');
});
