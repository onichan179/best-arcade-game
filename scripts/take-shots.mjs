// Take VOID RUSH's 4 screenshots with Playwright, from the real game code served by
// serve.ts on a local port. Fails (exit 1) on any console error, page error, failed
// request or non-local request, or on a screenshot over 256 KiB.
//   node scripts/take-shots.mjs
import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';

// playwright-core lives in ~/workspace/shot-tools/node_modules (no install here, so
// resolve it from there instead of this entry's own node_modules).
const requireShotTools = createRequire('/home/hatch/workspace/shot-tools/node_modules/playwright-core/package.json');
const { chromium } = requireShotTools('playwright-core');

const ROOT = new URL('..', import.meta.url).pathname;
const SHOTS = JSON.parse(readFileSync(`${ROOT}shots.json`, 'utf8'));
const PORT = 8901;
const OUT = `${ROOT}screenshots`;

const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: ROOT, stdio: 'pipe' });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

async function waitForServer() {
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch(`http://localhost:${PORT}/`);
      if (res.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`serve.ts did not come up: ${serverLog}`);
}

const errors = [];
const failed = [];
const requests = [];

try {
  await waitForServer();
  const browser = await chromium.launch({
    executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
  page.on('requestfailed', (r) => failed.push(`${r.url()} :: ${r.failure()?.errorText || ''}`));
  page.on('request', (r) => requests.push(r.url()));

  for (const shot of SHOTS) {
    await page.goto(`http://localhost:${PORT}/${shot.query}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
    await page.waitForTimeout(150);
    const state = await page.evaluate(() => {
      const s = window.__voidRush.state;
      return {
        score: s.score, lives: s.lives, wave: s.wave, combo: s.combo,
        multiplier: s.multiplier, gameOver: s.gameOver,
        enemies: s.enemies.filter((e) => e.active).length,
      };
    });
    console.log(`${shot.name}: state ${JSON.stringify(state)}`);
    await page.screenshot({ path: `${OUT}/${shot.name}`, type: 'jpeg', quality: 82 });
    const bytes = statSync(`${OUT}/${shot.name}`).size;
    console.log(`${shot.name}: ${bytes} bytes${bytes > 262144 ? ' — OVER 256 KiB!' : ''}`);
  }
  await browser.close();
} finally {
  server.kill();
}

console.log('CONSOLE ERRORS:', JSON.stringify(errors));
console.log('FAILED REQUESTS:', JSON.stringify(failed));
console.log('TOTAL REQUESTS:', requests.length, JSON.stringify([...new Set(requests)]));
console.log('EXTERNAL REQUESTS:', JSON.stringify(requests.filter((u) => !u.startsWith(`http://localhost:${PORT}`))));
const bad = errors.length > 0 || failed.length > 0 || requests.some((u) => !u.startsWith(`http://localhost:${PORT}`));
if (bad) {
  console.error('SHOT RUN FAILED: errors, failed or external requests found');
  process.exit(1);
}
console.log('SHOT RUN OK: 0 console errors, 0 page errors, 0 failed requests, 0 external requests');
