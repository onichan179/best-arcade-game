// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. Neon vector shapes drawn with canvas paths, a starfield and grid for depth,
// canvas text for the HUD and the panels.
import { BOSS, ENEMY, FIELD, FONT, KIND_BOSS, KIND_DART, KIND_DRIFTER, KIND_MINI, KIND_SNIPER, KIND_SPLITTER, KIND_SWARMER, KIND_WEAVER, LIVES, PALETTE } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 720, top: 150, line: 34, bottom: 76 };
const STAR_COUNT = 110;

/** A fixed starfield, seeded once, so the backdrop never flickers between frames. */
function makeStars(random) {
  const stars = [];
  for (let i = 0; i < STAR_COUNT; i += 1) {
    stars.push({
      x: random() * FIELD.width,
      y: random() * FIELD.height,
      r: 0.6 + random() * 1.6,
      twinkle: random() * Math.PI * 2,
    });
  }
  return stars;
}

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas, random) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const stars = makeStars(random);
  const scoreLabel = cachedLabel('SCORE ');
  const waveLabel = cachedLabel('WAVE ');
  const finalLabel = cachedLabel('FINAL SCORE ');
  const bestLabel = cachedLabel('BEST ');
  const waveReachedLabel = cachedLabel('WAVE REACHED ');
  const comboLabel = cachedLabel('COMBO x');
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}|${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function glow(color, blur) {
    context.shadowColor = color;
    context.shadowBlur = blur;
  }

  function noGlow() {
    context.shadowBlur = 0;
  }

  function drawBackdrop(time) {
    context.fillStyle = PALETTE.sky;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Faint grid, for speed and depth.
    context.strokeStyle = PALETTE.grid;
    context.lineWidth = 1;
    context.beginPath();
    for (let x = 0; x <= FIELD.width; x += 80) {
      context.moveTo(x, 0);
      context.lineTo(x, FIELD.height);
    }
    for (let y = 0; y <= FIELD.height; y += 80) {
      context.moveTo(0, y);
      context.lineTo(FIELD.width, y);
    }
    context.stroke();
    // Twinkling stars.
    for (const s of stars) {
      const a = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(time * 1.5 + s.twinkle));
      context.globalAlpha = a;
      context.fillStyle = PALETTE.star;
      context.fillRect(s.x, s.y, s.r, s.r);
    }
    context.globalAlpha = 1;
    // A soft nebula wash in two corners.
    const nebula = context.createRadialGradient(180, 120, 10, 180, 120, 420);
    nebula.addColorStop(0, 'rgba(80, 60, 200, 0.20)');
    nebula.addColorStop(1, 'rgba(80, 60, 200, 0)');
    context.fillStyle = nebula;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const nebula2 = context.createRadialGradient(1120, 620, 10, 1120, 620, 420);
    nebula2.addColorStop(0, 'rgba(255, 60, 120, 0.14)');
    nebula2.addColorStop(1, 'rgba(255, 60, 120, 0)');
    context.fillStyle = nebula2;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
  }

  function drawShip(x, y, angle, radius, color, flame) {
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    glow(color, 18);
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(radius + 6, 0);
    context.lineTo(-radius * 0.8, radius * 0.75);
    context.lineTo(-radius * 0.4, 0);
    context.lineTo(-radius * 0.8, -radius * 0.75);
    context.closePath();
    context.fill();
    noGlow();
    context.fillStyle = PALETTE.playerCore;
    context.beginPath();
    context.moveTo(radius * 0.45, 0);
    context.lineTo(-radius * 0.25, radius * 0.32);
    context.lineTo(-radius * 0.25, -radius * 0.32);
    context.closePath();
    context.fill();
    if (flame) {
      context.fillStyle = '#ffb020';
      context.beginPath();
      context.moveTo(-radius * 0.8, radius * 0.3);
      context.lineTo(-radius - 10 - Math.random() * 8, 0);
      context.lineTo(-radius * 0.8, -radius * 0.3);
      context.closePath();
      context.fill();
    }
    context.restore();
  }

  function drawEnemy(e) {
    const def = ENEMY[e.kind];
    const r = e.radius;
    context.save();
    context.translate(e.x, e.y);
    glow(def.color, 14);
    context.fillStyle = def.color;
    context.strokeStyle = def.color;
    context.lineWidth = 2;
    if (e.kind === KIND_DRIFTER) {
      // Hexagon, slowly spinning.
      context.rotate(e.spin * 0.4);
      context.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      noGlow();
      context.fillStyle = PALETTE.backdrop;
      context.beginPath();
      context.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      context.fill();
    } else if (e.kind === KIND_DART) {
      // Sharp arrowhead, aimed where it flies.
      context.rotate(Math.atan2(e.vy, e.vx));
      context.beginPath();
      context.moveTo(r + 4, 0);
      context.lineTo(-r, r * 0.8);
      context.lineTo(-r * 0.4, 0);
      context.lineTo(-r, -r * 0.8);
      context.closePath();
      context.fill();
      noGlow();
    } else if (e.kind === KIND_WEAVER) {
      // Diamond with a pulsing core.
      context.rotate(Math.PI / 4 + Math.sin(e.phase) * 0.3);
      const pulse = 1 + 0.15 * Math.sin(e.phase * 2);
      context.fillRect(-r * 0.7 * pulse, -r * 0.7 * pulse, r * 1.4 * pulse, r * 1.4 * pulse);
      noGlow();
      context.fillStyle = '#ffffff';
      context.fillRect(-3, -3, 6, 6);
    } else if (e.kind === KIND_SNIPER) {
      // A long triangle with a scope dot: the far shooter.
      context.rotate(Math.atan2(e.vy, e.vx));
      context.beginPath();
      context.moveTo(r + 6, 0);
      context.lineTo(-r, r * 0.6);
      context.lineTo(-r * 0.3, 0);
      context.lineTo(-r, -r * 0.6);
      context.closePath();
      context.fill();
      noGlow();
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(r * 0.3, 0, 3, 0, Math.PI * 2);
      context.fill();
    } else if (e.kind === KIND_SWARMER) {
      // Tiny dart, always in a pack.
      context.rotate(Math.atan2(e.vy, e.vx));
      context.beginPath();
      context.moveTo(r + 3, 0);
      context.lineTo(-r, r * 0.8);
      context.lineTo(-r, -r * 0.8);
      context.closePath();
      context.fill();
      noGlow();
    } else if (e.kind === KIND_BOSS) {
      // The Void Lord: a big spiked ring with a pulsing core and a red glow.
      context.rotate(e.spin * 0.3);
      context.beginPath();
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2;
        const rr = i % 2 === 0 ? r : r * 0.72;
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      noGlow();
      context.fillStyle = PALETTE.backdrop;
      context.beginPath();
      context.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      context.fill();
      const pulse = 1 + 0.2 * Math.sin(e.phase * 2);
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(0, 0, r * 0.28 * pulse, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = def.color;
      context.beginPath();
      context.arc(0, 0, r * 0.16 * pulse, 0, Math.PI * 2);
      context.fill();
    } else if (e.kind === KIND_SPLITTER || e.kind === KIND_MINI) {
      // Square hull with a cross: it reads as armoured, and as two of them when it pops.
      context.rotate(e.spin * 0.5);
      context.fillRect(-r, -r, r * 2, r * 2);
      noGlow();
      context.strokeStyle = PALETTE.backdrop;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(-r, 0);
      context.lineTo(r, 0);
      context.moveTo(0, -r);
      context.lineTo(0, r);
      context.stroke();
    }
    context.restore();
    // A dart about to charge flashes white: the telegraph that explains the death.
    if (e.kind === KIND_DART && e.modeTimer <= 0.35 && e.modeTimer > -0.45) {
      context.save();
      context.globalAlpha = 0.55 + 0.4 * Math.sin(e.phase * 10);
      context.strokeStyle = '#ffffff';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(e.x, e.y, r + 8, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }
  }

  function drawPowerup(p) {
    const bobY = p.y + Math.sin(p.bob) * 4;
    const color = p.kind === 'shield' ? PALETTE.shield : p.kind === 'rapid' ? PALETTE.rapid : PALETTE.life;
    const blink = p.life < 2 ? (Math.floor(p.life * 6) % 2 === 0 ? 1 : 0.25) : 1;
    context.save();
    context.globalAlpha = blink;
    glow(color, 16);
    context.fillStyle = color;
    context.beginPath();
    context.arc(p.x, bobY, 15, 0, Math.PI * 2);
    context.fill();
    noGlow();
    context.fillStyle = PALETTE.backdrop;
    context.font = `bold 17px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(p.kind === 'shield' ? 'S' : p.kind === 'rapid' ? 'R' : '+', p.x, bobY + 1);
    context.restore();
  }

  function drawField(state, time) {
    drawBackdrop(time);
    for (const p of state.powerups) if (p.active) drawPowerup(p);
    for (const b of state.bullets) {
      if (!b.active) continue;
      glow(PALETTE.bullet, 10);
      context.fillStyle = PALETTE.bullet;
      context.beginPath();
      context.arc(b.x, b.y, 5, 0, Math.PI * 2);
      context.fill();
      noGlow();
    }
    for (const o of state.orbs) {
      if (!o.active) continue;
      glow('#ff7ad9', 12);
      context.fillStyle = '#ff7ad9';
      context.beginPath();
      context.arc(o.x, o.y, 6, 0, Math.PI * 2);
      context.fill();
      noGlow();
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(o.x, o.y, 2.5, 0, Math.PI * 2);
      context.fill();
    }
    for (const e of state.enemies) if (e.active) drawEnemy(e);
    for (const p of state.particles) {
      if (!p.active) continue;
      context.globalAlpha = Math.max(0, p.life / p.maxLife);
      context.fillStyle = p.color;
      context.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    context.globalAlpha = 1;
    const player = state.player;
    const moving = Math.hypot(player.vx, player.vy) > 40;
    if (player.invulnerable === 0 || Math.floor(player.invulnerable * 10) % 2 === 1) {
      drawShip(player.x, player.y, player.angle, player.radius, PALETTE.player, moving);
    }
    if (player.shield > 0) {
      context.save();
      context.globalAlpha = 0.55 + 0.25 * Math.sin(time * 5);
      context.strokeStyle = PALETTE.shield;
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(player.x, player.y, player.radius + 10, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }
    context.font = `bold 20px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    for (const t of state.texts) {
      if (!t.active) continue;
      context.globalAlpha = Math.min(1, t.life);
      context.fillStyle = t.color;
      context.fillText(t.text, t.x, t.y);
    }
    context.globalAlpha = 1;
  }

  /** Score big at the top centre, lives as ships top left, wave top right. */
  function drawHud(state) {
    // A translucent strip behind the whole HUD, so a ship drifting through the top
    // of the field never muddies the score, the wave or the lives.
    context.fillStyle = 'rgba(5, 6, 15, 0.55)';
    context.fillRect(0, 0, FIELD.width, 100);
    context.textBaseline = 'top';
    // Lives: little ships in the top-left corner, with a count when there are extras.
    const shipGap = 34;
    const total = Math.max(state.lives, 0);
    for (let i = 0; i < Math.min(total, LIVES + 2); i += 1) {
      // A dark disc behind each ship, so a same-coloured enemy drifting through the
      // corner can never swallow a life icon.
      context.fillStyle = 'rgba(5, 6, 15, 0.85)';
      context.beginPath();
      context.arc(24 + i * shipGap, 34, 14, 0, Math.PI * 2);
      context.fill();
      drawShip(24 + i * shipGap, 34, -Math.PI / 2, 11, i < state.lives ? PALETTE.player : PALETTE.grid, false);
    }
    if (total > LIVES + 2) text(`+${total - (LIVES + 2)}`, 24 + (LIVES + 2) * shipGap, 18, 22, PALETTE.text, 'left', 'bold');
    text(waveLabel(state.wave), FIELD.width - 24, 16, 28, PALETTE.text, 'right', 'bold');
    text(scoreLabel(state.score), FIELD.width / 2, 8, 42, '#ffffff', 'center', '900');
    // Combo meter: the label plus a draining bar, so the window to keep it is visible.
    if (state.combo > 0) {
      const label = `COMBO x${state.multiplier.toFixed(2).replace(/\.?0+$/, '')}  ${state.combo} KILLS`;
      text(label, FIELD.width / 2, 56, 20, PALETTE.gold, 'center', 'bold');
      const barW = 180;
      const frac = Math.max(0, Math.min(1, state.comboTimer / 2.5));
      context.fillStyle = 'rgba(255, 228, 94, 0.25)';
      context.fillRect(FIELD.width / 2 - barW / 2, 80, barW, 6);
      context.fillStyle = PALETTE.gold;
      context.fillRect(FIELD.width / 2 - barW / 2, 80, barW * frac, 6);
    }
    if (state.player.shield > 0) text('SHIELD', FIELD.width - 24, 56, 18, PALETTE.shield, 'right', 'bold');
    if (state.player.rapidTimer > 0) {
      text(`RAPID ${Math.ceil(state.player.rapidTimer)}s`, FIELD.width - 24, 78, 18, PALETTE.rapid, 'right', 'bold');
    }
    if (state.waveState === 'clear') {
      text('WAVE CLEAR!', FIELD.width / 2, 96, 30, PALETTE.gold, 'center', '900');
    }
    // Boss health bar, under the HUD strip: name on the left, the bar across.
    const boss = state.boss;
    if (boss !== null && boss.active) {
      const barX = 320;
      const barW = FIELD.width - 640;
      const frac = Math.max(0, boss.hp / boss.maxHp);
      text(BOSS.name, FIELD.width / 2, 104, 18, '#ff5d73', 'center', '900');
      context.fillStyle = 'rgba(255, 45, 85, 0.25)';
      context.fillRect(barX, 126, barW, 12);
      context.fillStyle = '#ff2d55';
      context.fillRect(barX, 126, barW * frac, 12);
      context.strokeStyle = '#ff5d73';
      context.lineWidth = 1.5;
      context.strokeRect(barX, 126, barW, 12);
    }
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(5, 6, 15, 0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 82, 52, '#ffffff', 'center', '900');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 36, 24, PALETTE.gold, 'center', 'bold');
  }

  const TITLE_LINES = [
    'Blast the void ships. Chain kills to raise your combo.',
    'Move with WASD or arrows. Aim with the mouse, hold click to fire.',
    'Grab S for shield, R for rapid fire, + for a spare ship.',
    'Darts telegraph their charge with a white ring — get out of the way.',
    'Every 5th wave a VOID LORD boss drops in.',
    'Graze enemy shots for NEAR MISS +25.',
    '',
  ];
  const PAUSED_LINES = ['The void waits for no one. Except now.'];

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, time) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    // Screen shake: a hit or a boss kill jolts the whole field for a moment.
    const sh = state.shake || 0;
    const shX = sh > 0 ? Math.sin(time * 127.3) * sh : 0;
    const shY = sh > 0 ? Math.cos(time * 149.7) * sh : 0;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + shX * view.scale, view.y + shY * view.scale);
    drawField(state, time);
    // Hit flash: a red wash over the field right after a hit.
    if (state.flash > 0) {
      context.fillStyle = `rgba(255, 45, 85, ${(state.flash * 0.55).toFixed(3)})`;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
    }
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[6] = bestLabel(best);
      drawPanel('VOID RUSH', TITLE_LINES, 'Press Space or click to launch');
      return;
    }
    drawHud(state);
    if (state.bannerTimer > 0 && screen === SCREEN_PLAY) drawBanner(state);
    if (screen === SCREEN_PAUSED) drawPanel('PAUSED', PAUSED_LINES, 'Press P to resume');
    else if (screen === SCREEN_OVER) drawGameOver(state, best);
  }

  /** The wave banner: a big centre flash (WAVE 3, !! WARNING !!, WAVE CLEAR). */
  function drawBanner(state) {
    const warning = state.banner.includes('WARNING');
    const pop = 1 + 0.12 * Math.sin(state.bannerTimer * 10);
    const size = Math.round(64 * pop);
    context.save();
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    if (warning) {
      context.fillStyle = 'rgba(255, 45, 85, 0.25)';
      context.fillRect(0, FIELD.height / 2 - 90, FIELD.width, 180);
    }
    glow(warning ? '#ff2d55' : PALETTE.gold, 30);
    context.font = `900 ${size}px ${FONT}`;
    context.fillStyle = warning ? '#ff5d73' : '#ffffff';
    context.fillText(state.banner, FIELD.width / 2, FIELD.height / 2 - 40);
    noGlow();
    if (warning) {
      context.font = `bold 24px ${FONT}`;
      context.fillStyle = PALETTE.gold;
      context.fillText('VOID LORD INCOMING', FIELD.width / 2, FIELD.height / 2 + 30);
    }
    context.restore();
  }

  /** Game over with the full run stats: score, wave, best, kills, max combo, accuracy. */
  function drawGameOver(state, best) {
    const accuracy = state.shotsFired > 0 ? Math.round((state.shotsHit / state.shotsFired) * 100) : 0;
    const lines = [
      finalLabel(state.score),
      waveReachedLabel(state.wave),
      bestLabel(best),
      `KILLS ${state.kills}   MAX COMBO x${state.maxCombo}`,
      `ACCURACY ${accuracy}%   NEAR MISSES ${state.nearMisses}`,
    ];
    drawPanel('GAME OVER', lines, 'Press R or click to fly again');
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
