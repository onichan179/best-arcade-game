// VOID RUSH rules and state, with no drawing and no browser in it: the player's ship,
// its bullets, the waves of void ships, orbs, power-ups, particles, combo scoring, lives
// and waves. step() advances one fixed step and returns what happened as bit flags, so the
// caller can react (sounds, announcements) without the world knowing about screens or
// sound. Nothing here allocates after createWorld returns.
import {
  BULLET, COMBO, ENEMY, FIELD, KIND_DART, KIND_DRIFTER, KIND_MINI, KIND_SPLITTER,
  KIND_WEAVER, LIVES, ORB, PLAYER, POOL, POWERUP, WAVE,
} from './config.js';

export const EVENT_KILL = 1;
export const EVENT_HIT = 2;
export const EVENT_OVER = 4;
export const EVENT_WAVE_CLEAR = 8;
export const EVENT_WAVE_START = 16;
export const EVENT_POWERUP = 32;
export const EVENT_SHOT = 64;

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function circleHit(ax, ay, ar, bx, by, br) {
  const r = ar + br;
  return dist2(ax, ay, bx, by) < r * r;
}

export function createWorld(random) {
  const player = {
    x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, radius: PLAYER.radius,
    invulnerable: 0, shield: 0, rapidTimer: 0, fireTimer: 0,
  };
  const bullets = [];
  for (let i = 0; i < POOL.bullets; i += 1) bullets.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  const enemies = [];
  for (let i = 0; i < POOL.enemies; i += 1) {
    enemies.push({ active: false, kind: KIND_DRIFTER, x: 0, y: 0, vx: 0, vy: 0, hp: 1, radius: 10, phase: 0, modeTimer: 0, shotTimer: 0, spin: 0 });
  }
  const orbs = [];
  for (let i = 0; i < POOL.orbs; i += 1) orbs.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  const particles = [];
  for (let i = 0; i < POOL.particles; i += 1) particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, color: '#fff', size: 2 });
  const powerups = [];
  for (let i = 0; i < POOL.powerups; i += 1) powerups.push({ active: false, kind: 'shield', x: 0, y: 0, life: 0, bob: 0 });
  const texts = [];
  for (let i = 0; i < POOL.texts; i += 1) texts.push({ active: false, x: 0, y: 0, text: '', life: 0, color: '#fff' });

  const state = {
    player, bullets, enemies, orbs, particles, powerups, texts,
    score: 0, combo: 0, comboTimer: 0, multiplier: 1, lives: LIVES,
    wave: 1, waveState: 'spawning', spawnQueue: [], spawnTimer: 0, clearTimer: 0,
    elapsed: 0, kills: 0, gameOver: false,
  };

  function free(list) {
    for (let i = 0; i < list.length; i += 1) if (!list[i].active) return list[i];
    return null;
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const p = free(particles);
      if (p === null) return;
      const a = random() * Math.PI * 2;
      const v = speed * (0.3 + random() * 0.7);
      p.active = true;
      p.x = x; p.y = y;
      p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v;
      p.maxLife = 0.35 + random() * 0.4;
      p.life = p.maxLife;
      p.color = color;
      p.size = 2 + random() * 3;
    }
  }

  function floatText(x, y, text, color) {
    const t = free(texts);
    if (t === null) return;
    t.active = true;
    // Keep popups out of the HUD band at the top and off the screen edges, so a kill
    // near the corner never scribbles over the score or the lives.
    t.x = Math.min(FIELD.width - 80, Math.max(80, x));
    t.y = Math.min(FIELD.height - 40, Math.max(110, y));
    t.text = text;
    t.life = 1.1;
    t.color = color;
  }

  /** Wave N's roster: drifters always, darts from wave 2, weavers from 3, splitters from 4. */
  function buildWaveQueue(wave) {
    const queue = [];
    const drifters = 3 + wave * 2;
    const darts = wave >= 2 ? wave : 0;
    const weavers = wave >= 3 ? wave - 1 : 0;
    const splitters = wave >= 4 ? Math.floor((wave - 2) / 2) : 0;
    for (let i = 0; i < drifters; i += 1) queue.push(KIND_DRIFTER);
    for (let i = 0; i < darts; i += 1) queue.push(KIND_DART);
    for (let i = 0; i < weavers; i += 1) queue.push(KIND_WEAVER);
    for (let i = 0; i < splitters; i += 1) queue.push(KIND_SPLITTER);
    // Fisher-Yates with the seeded random, so the wave is the same every seed.
    for (let i = queue.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const tmp = queue[i]; queue[i] = queue[j]; queue[j] = tmp;
    }
    return queue;
  }

  function startWave(wave) {
    state.wave = wave;
    state.spawnQueue = buildWaveQueue(wave);
    state.waveState = 'spawning';
    state.spawnTimer = 0.6;
  }

  function spawnEnemy(kind) {
    const e = free(enemies);
    if (e === null) return;
    const def = ENEMY[kind];
    const edge = Math.floor(random() * 4);
    const m = 40;
    if (edge === 0) { e.x = random() * FIELD.width; e.y = -m; }
    else if (edge === 1) { e.x = FIELD.width + m; e.y = random() * FIELD.height; }
    else if (edge === 2) { e.x = random() * FIELD.width; e.y = FIELD.height + m; }
    else { e.x = -m; e.y = random() * FIELD.height; }
    e.active = true;
    e.kind = kind;
    e.hp = def.hp;
    e.radius = def.radius;
    e.phase = random() * Math.PI * 2;
    e.modeTimer = 1.5 + random() * 1.5;
    e.shotTimer = 1 + random() * 2;
    e.spin = (random() - 0.5) * 2;
    // Drift in toward the middle, so a fresh ship is never already on top of the player.
    const tx = FIELD.width / 2 + (random() - 0.5) * 300;
    const ty = FIELD.height / 2 + (random() - 0.5) * 200;
    const d = Math.max(1, Math.hypot(tx - e.x, ty - e.y));
    const speed = def.speed * Math.min(1.8, 1 + 0.06 * (state.wave - 1));
    e.vx = ((tx - e.x) / d) * speed;
    e.vy = ((ty - e.y) / d) * speed;
  }

  function spawnPowerup(x, y) {
    const p = free(powerups);
    if (p === null) return;
    let type = POWERUP.types[Math.floor(random() * POWERUP.types.length)];
    // A spare life is rare, and never drops when the player is already full.
    if (type === 'life' && (state.lives >= PLAYER.maxLives || random() < 0.6)) {
      type = random() < 0.5 ? 'shield' : 'rapid';
    }
    p.active = true;
    p.kind = type;
    p.x = Math.min(FIELD.width - 24, Math.max(24, x));
    p.y = Math.min(FIELD.height - 24, Math.max(24, y));
    p.life = POWERUP.life;
    p.bob = random() * Math.PI * 2;
  }

  function killEnemy(e, events) {
    e.active = false;
    state.kills += 1;
    state.combo += 1;
    state.comboTimer = COMBO.window;
    state.multiplier = Math.min(COMBO.max, 1 + state.combo * COMBO.step);
    const def = ENEMY[e.kind];
    const points = Math.round(def.score * state.multiplier);
    state.score += points;
    burst(e.x, e.y, def.color, e.kind === KIND_SPLITTER ? 26 : 14, 260);
    floatText(e.x, e.y - 10, `+${points}`, state.multiplier >= 2 ? '#ffe45e' : '#f2f5ff');
    if (e.kind === KIND_SPLITTER) {
      for (let i = 0; i < 2; i += 1) {
        const m = free(enemies);
        if (m === null) break;
        m.active = true;
        m.kind = KIND_MINI;
        m.hp = ENEMY[KIND_MINI].hp;
        m.radius = ENEMY[KIND_MINI].radius;
        m.x = e.x + (i === 0 ? -18 : 18);
        m.y = e.y;
        const a = random() * Math.PI * 2;
        m.vx = Math.cos(a) * ENEMY[KIND_MINI].speed;
        m.vy = Math.sin(a) * ENEMY[KIND_MINI].speed;
        m.phase = random() * Math.PI * 2;
        m.modeTimer = 1;
        m.shotTimer = 99;
        m.spin = 0;
      }
    } else if (random() < POWERUP.dropChance) {
      spawnPowerup(e.x, e.y);
    }
    return events | EVENT_KILL;
  }

  /** A hit on the player: the shield eats it, otherwise a life goes and the combo resets. */
  function hurtPlayer(events) {
    if (player.invulnerable > 0) return events;
    if (player.shield > 0) {
      player.shield -= 1;
      player.invulnerable = 1.0;
      burst(player.x, player.y, '#59b7ff', 18, 300);
      floatText(player.x, player.y - 28, 'SHIELD DOWN', '#59b7ff');
      return events | EVENT_HIT;
    }
    state.lives -= 1;
    state.combo = 0;
    state.comboTimer = 0;
    state.multiplier = 1;
    player.invulnerable = PLAYER.invulnerable;
    burst(player.x, player.y, '#ff5d73', 30, 340);
    if (state.lives <= 0) {
      state.gameOver = true;
      burst(player.x, player.y, '#37f5d6', 40, 420);
      return events | EVENT_HIT | EVENT_OVER;
    }
    return events | EVENT_HIT;
  }

  function reset() {
    player.x = FIELD.width / 2;
    player.y = FIELD.height * 0.62;
    player.vx = 0; player.vy = 0;
    player.angle = -Math.PI / 2;
    player.invulnerable = 0;
    player.shield = 0;
    player.rapidTimer = 0;
    player.fireTimer = 0;
    for (const list of [bullets, enemies, orbs, particles, powerups, texts]) {
      for (const item of list) item.active = false;
    }
    state.score = 0;
    state.combo = 0;
    state.comboTimer = 0;
    state.multiplier = 1;
    state.lives = LIVES;
    state.elapsed = 0;
    state.kills = 0;
    state.gameOver = false;
    state.clearTimer = 0;
    startWave(1);
  }

  function aliveEnemies() {
    let n = 0;
    for (const e of enemies) if (e.active) n += 1;
    return n;
  }

  /**
   * One fixed step. `input` is { mx, my, aimX, aimY, firing } in field coordinates.
   * With `harmless` set (the title screen's backdrop) ships drift but nothing touches
   * the player and nothing scores.
   */
  function step(dt, input, harmless) {
    let events = 0;
    state.elapsed += dt;

    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.combo = 0;
        state.multiplier = 1;
      }
    }
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (player.rapidTimer > 0) player.rapidTimer = Math.max(0, player.rapidTimer - dt);
    if (player.fireTimer > 0) player.fireTimer -= dt;

    // --- the player: accelerate toward the held direction, clamp, drift to a stop.
    const mx = input.mx || 0;
    const my = input.my || 0;
    player.vx += mx * PLAYER.accel * dt;
    player.vy += my * PLAYER.accel * dt;
    if (mx === 0) player.vx *= Math.max(0, 1 - 8 * dt);
    if (my === 0) player.vy *= Math.max(0, 1 - 8 * dt);
    const speed = Math.hypot(player.vx, player.vy);
    if (speed > PLAYER.speed) {
      player.vx = (player.vx / speed) * PLAYER.speed;
      player.vy = (player.vy / speed) * PLAYER.speed;
    }
    player.x = Math.min(FIELD.width - player.radius, Math.max(player.radius, player.x + player.vx * dt));
    player.y = Math.min(FIELD.height - player.radius, Math.max(player.radius, player.y + player.vy * dt));
    player.angle = Math.atan2((input.aimY ?? player.y - 1) - player.y, (input.aimX ?? player.x) - player.x);

    // --- firing.
    if (!harmless && input.firing && player.fireTimer <= 0) {
      const b = free(bullets);
      if (b !== null) {
        b.active = true;
        const nx = Math.cos(player.angle);
        const ny = Math.sin(player.angle);
        b.x = player.x + nx * (player.radius + 10);
        b.y = player.y + ny * (player.radius + 10);
        b.vx = nx * PLAYER.bulletSpeed + player.vx * 0.4;
        b.vy = ny * PLAYER.bulletSpeed + player.vy * 0.4;
        b.life = 1.1;
        player.fireTimer = player.rapidTimer > 0 ? PLAYER.rapidInterval : PLAYER.fireInterval;
        events |= EVENT_SHOT;
      }
    }

    // --- spawning and wave flow.
    if (harmless) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0 && aliveEnemies() < 8) {
        spawnEnemy(KIND_DRIFTER);
        state.spawnTimer = 1.2;
      }
    } else if (state.waveState === 'spawning') {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        const kind = state.spawnQueue.shift();
        if (kind !== undefined) {
          spawnEnemy(kind);
          const interval = Math.max(WAVE.spawnIntervalMin, WAVE.spawnInterval * WAVE.intervalScale ** (state.wave - 1));
          state.spawnTimer = interval;
        }
        if (state.spawnQueue.length === 0) state.waveState = 'fighting';
      }
    } else if (state.waveState === 'fighting') {
      if (aliveEnemies() === 0) {
        state.waveState = 'clear';
        state.clearTimer = WAVE.clearPause;
        const bonus = WAVE.clearBonus * state.wave;
        state.score += bonus;
        floatText(FIELD.width / 2, FIELD.height / 2 - 60, `WAVE ${state.wave} CLEAR  +${bonus}`, '#ffe45e');
        events |= EVENT_WAVE_CLEAR;
      }
    } else if (state.waveState === 'clear') {
      state.clearTimer -= dt;
      if (state.clearTimer <= 0) {
        startWave(Math.min(WAVE.maxWave, state.wave + 1));
        events |= EVENT_WAVE_START;
      }
    }

    // --- bullets.
    for (const b of bullets) {
      if (!b.active) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -20 || b.x > FIELD.width + 20 || b.y < -20 || b.y > FIELD.height + 20) {
        b.active = false;
        continue;
      }
      for (const e of enemies) {
        if (!e.active) continue;
        if (circleHit(b.x, b.y, BULLET.radius, e.x, e.y, e.radius)) {
          b.active = false;
          e.hp -= BULLET.damage;
          burst(b.x, b.y, '#ffe45e', 4, 160);
          if (e.hp <= 0 && !harmless) events = killEnemy(e, events);
          else if (e.hp <= 0) e.active = false;
          break;
        }
      }
    }

    // --- enemies: steer, shoot, touch the player.
    for (const e of enemies) {
      if (!e.active) continue;
      const def = ENEMY[e.kind];
      const dx = player.x - e.x;
      const dy = player.y - e.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      let desiredX = (dx / d) * def.speed;
      let desiredY = (dy / d) * def.speed;
      e.phase += dt * 4;
      if (e.kind === KIND_WEAVER) {
        const wobble = Math.sin(e.phase) * 110;
        desiredX += (-dy / d) * wobble;
        desiredY += (dx / d) * wobble;
      }
      e.modeTimer -= dt;
      if (e.kind === KIND_DART) {
        // Cruise, then a telegraphed charge straight at the ship.
        if (e.modeTimer <= 0) {
          e.modeTimer = e.modeTimer < -0.45 ? 2.2 + random() * 0.8 : e.modeTimer;
          if (e.modeTimer < 0) {
            desiredX = (dx / d) * def.speed * 2.4;
            desiredY = (dy / d) * def.speed * 2.4;
          }
        }
      }
      const steer = e.kind === KIND_DART ? 3.5 : 2.2;
      const k = Math.min(1, steer * dt);
      e.vx += (desiredX - e.vx) * k;
      e.vy += (desiredY - e.vy) * k;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.spin += dt;
      if (e.x < -70 || e.x > FIELD.width + 70 || e.y < -70 || e.y > FIELD.height + 70) {
        // A ship that drifted far off-screen turns back toward the fight.
        e.x = Math.min(FIELD.width + 60, Math.max(-60, e.x));
        e.y = Math.min(FIELD.height + 60, Math.max(-60, e.y));
      }
      if (!harmless && e.kind === KIND_WEAVER) {
        e.shotTimer -= dt;
        if (e.shotTimer <= 0 && d < 560) {
          const o = free(orbs);
          if (o !== null) {
            o.active = true;
            o.x = e.x; o.y = e.y;
            o.vx = (dx / d) * ORB.speed;
            o.vy = (dy / d) * ORB.speed;
            o.life = 4;
          }
          e.shotTimer = ORB.shotInterval * (0.8 + random() * 0.4);
        }
      }
      if (!harmless && player.invulnerable === 0 && circleHit(e.x, e.y, e.radius, player.x, player.y, player.radius)) {
        e.active = false;
        burst(e.x, e.y, def.color, 16, 280);
        events = hurtPlayer(events);
        if (events & EVENT_OVER) break;
      }
    }

    // --- enemy orbs.
    for (const o of orbs) {
      if (!o.active) continue;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.life -= dt;
      if (o.life <= 0 || o.x < -20 || o.x > FIELD.width + 20 || o.y < -20 || o.y > FIELD.height + 20) {
        o.active = false;
        continue;
      }
      if (!harmless && player.invulnerable === 0 && circleHit(o.x, o.y, ORB.radius, player.x, player.y, player.radius)) {
        o.active = false;
        events = hurtPlayer(events);
        if (events & EVENT_OVER) break;
      }
    }

    // --- power-ups: drift down, bob, and get collected.
    for (const p of powerups) {
      if (!p.active) continue;
      p.life -= dt;
      p.bob += dt * 3;
      p.y += POWERUP.fallSpeed * dt;
      if (p.life <= 0 || p.y > FIELD.height + 20) {
        p.active = false;
        continue;
      }
      if (!harmless && circleHit(p.x, p.y, POWERUP.radius, player.x, player.y, player.radius + 6)) {
        p.active = false;
        if (p.kind === 'shield') {
          player.shield = 1;
          floatText(player.x, player.y - 28, 'SHIELD UP', '#59b7ff');
        } else if (p.kind === 'rapid') {
          player.rapidTimer = POWERUP.rapidSeconds;
          floatText(player.x, player.y - 28, 'RAPID FIRE', '#ffb020');
        } else {
          state.lives = Math.min(PLAYER.maxLives, state.lives + 1);
          floatText(player.x, player.y - 28, '+1 SHIP', '#ff5d73');
        }
        burst(p.x, p.y, '#ffffff', 10, 200);
        events |= EVENT_POWERUP;
      }
    }

    // --- particles and floating texts fade.
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.max(0, 1 - 2.5 * dt);
      p.vy *= Math.max(0, 1 - 2.5 * dt);
    }
    for (const t of texts) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) { t.active = false; continue; }
      t.y -= 34 * dt;
    }
    return events;
  }

  reset();
  return { state, reset, step, startWave };
}
