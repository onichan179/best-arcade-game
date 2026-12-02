// VOID RUSH — boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the renderer paints
// what is there. The game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the spawn pattern. ?shot=start|play|wave|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot.
import { BEST_KEY, FIELD, STEP } from './config.js';
import { createRandom } from './random.js';
import { EVENT_BOSS, EVENT_BOSS_DEAD, EVENT_HIT, EVENT_KILL, EVENT_NEAR_MISS, EVENT_OVER, EVENT_POWERUP, EVENT_SHOT, EVENT_WAVE_CLEAR, EVENT_WAVE_START, createWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { ensureAudio, playBossWarning, playComboKill, playExplosion, playGameOver, playHit, playNearMiss, playPowerup, playShoot, playWaveStart } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas, createRandom(seed ^ 0x9e3779b9));

// Debug handle for screenshot tooling: the live world, so a shot script can read the
// score, wave and lives of the frame it just took.
window.__voidRush = world;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, world.state.elapsed);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  // The renderer's field transform, so the mouse aims where the ship is.
  let toField = (clientX, clientY) => ({ x: clientX, y: clientY });
  const input = createInput(canvas, (clientX, clientY) => toField(clientX, clientY));
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let shotStep = 0;

  function updateToField() {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const ox = (rect.width - FIELD.width * scale) / 2;
    const oy = (rect.height - FIELD.height * scale) / 2;
    toField = (clientX, clientY) => ({
      x: (clientX - rect.left - ox) / scale,
      y: (clientY - rect.top - oy) / scale,
    });
  }
  updateToField();
  window.addEventListener('resize', updateToField);

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    ensureAudio();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. 3 ships. Blast the void ships.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    playGameOver();
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Game over. Final score ${world.state.score}. Wave ${world.state.wave}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & (ACTION_CONFIRM | ACTION_RESTART) && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function react(events) {
    if (events & EVENT_SHOT) {
      shotStep += 1;
      playShoot(shotStep);
    }
    if (events & EVENT_BOSS) playBossWarning();
    if (events & EVENT_NEAR_MISS) playNearMiss();
    if (events & EVENT_KILL) {
      playExplosion(Boolean(events & EVENT_BOSS_DEAD));
      playComboKill(world.state.combo);
    }
    if (events & EVENT_HIT) playHit();
    if (events & EVENT_POWERUP) playPowerup();
    if (events & EVENT_WAVE_START) playWaveStart();
    if (events & EVENT_WAVE_CLEAR) playWaveStart();
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_HIT) {
      announce(world.state.lives === 1 ? 'Hit. 1 ship left.' : `Hit. ${world.state.lives} ships left.`);
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { mx: 0, my: 0, aimX: 640, aimY: 200, firing: false }, true);
      return;
    }
    const move = input.movement();
    const aim = input.aim();
    const events = world.step(STEP, { mx: move.mx, my: move.my, aimX: aim.aimX, aimY: aim.aimY, firing: aim.firing }, false);
    react(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, world.state.elapsed);
  }

  // Leaving the tab pauses a running game rather than letting void ships close in unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Void Rush. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
