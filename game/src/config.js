// VOID RUSH — every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 16,
  speed: 430,
  accel: 2600,
  fireInterval: 0.16,
  rapidInterval: 0.085,
  bulletSpeed: 780,
  invulnerable: 2.0,
  maxLives: 5,
};

export const LIVES = 3;

export const BULLET = { radius: 5, damage: 1 };

// Enemy kinds. Each kind is a different shape, speed and behaviour, so the nearest threat
// is readable at a glance.
export const KIND_DRIFTER = 0;
export const KIND_DART = 1;
export const KIND_WEAVER = 2;
export const KIND_SPLITTER = 3;
export const KIND_MINI = 4;
export const KIND_SNIPER = 5;
export const KIND_SWARMER = 6;
export const KIND_BOSS = 7;

export const ENEMY = {
  [KIND_DRIFTER]: { radius: 20, hp: 1, speed: 85, score: 100, color: '#ff5d73' },
  [KIND_DART]: { radius: 14, hp: 1, speed: 150, score: 150, color: '#ffb020' },
  [KIND_WEAVER]: { radius: 17, hp: 2, speed: 120, score: 200, color: '#c86bff' },
  [KIND_SPLITTER]: { radius: 28, hp: 3, speed: 65, score: 250, color: '#4de3ff' },
  [KIND_MINI]: { radius: 11, hp: 1, speed: 190, score: 50, color: '#4de3ff' },
  [KIND_SNIPER]: { radius: 16, hp: 2, speed: 95, score: 250, color: '#ff7ad9' },
  [KIND_SWARMER]: { radius: 10, hp: 1, speed: 230, score: 75, color: '#ffe45e' },
  [KIND_BOSS]: { radius: 58, hp: 30, speed: 55, score: 1500, color: '#ff2d55' },
};

/** A boss wave every 5 waves: a big ship with a health bar and bullet patterns. */
export const BOSS = {
  everyWave: 5,
  hpPerWave: 2,
  warningSeconds: 2.4,
  spreadCount: 5,
  spreadInterval: 2.2,
  aimedInterval: 1.4,
  name: 'VOID LORD',
};

/** Near-miss: an enemy orb that whistles past the ship pays for the risk. */
export const NEAR_MISS = { radius: 78, bonus: 25 };

/** Wave N fields 6 + 3N ships; kinds unlock as the waves climb. */
export const WAVE = {
  baseCount: 6,
  perWave: 3,
  spawnInterval: 0.7,
  spawnIntervalMin: 0.28,
  intervalScale: 0.92,
  clearBonus: 100,
  clearPause: 2.0,
  maxWave: 99,
};

/** Combo: each kill inside the window raises the multiplier by 0.25, up to x5. */
export const COMBO = { window: 2.5, step: 0.25, max: 5 };

export const POWERUP = {
  dropChance: 0.12,
  radius: 15,
  fallSpeed: 70,
  life: 9,
  types: ['shield', 'rapid', 'life'],
  rapidSeconds: 8,
};

/** Enemy orbs: weavers spit a slow shot at the player every few seconds. */
export const ORB = { radius: 6, speed: 210, shotInterval: 2.6 };

/** Pool sizes: everything is allocated once, at boot, and reused. */
export const POOL = { bullets: 128, enemies: 96, orbs: 64, particles: 256, powerups: 16, texts: 24 };

export const PALETTE = {
  backdrop: '#05060f',
  sky: '#0a0d24',
  grid: '#141a3d',
  star: '#cdd6ff',
  player: '#37f5d6',
  playerCore: '#eafffb',
  bullet: '#ffe45e',
  orb: '#ff7ad9',
  shield: '#59b7ff',
  rapid: '#ffb020',
  life: '#ff5d73',
  panel: '#0d1230',
  panelEdge: '#2b3a7a',
  text: '#f2f5ff',
  muted: '#9aa7d8',
  gold: '#ffe45e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'void-rush.best';
