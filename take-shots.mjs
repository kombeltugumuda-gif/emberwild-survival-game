// Take the 4 staged screenshots with headless Chromium (playwright-core).
// Serves game/ on :8091, opens each ?shot= URL at 1280x720, waits for
// window.__shotReady, saves a JPEG, and fails loudly on any page error.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('/tmp/shot-tools/node_modules/playwright-core');

const here = dirname(fileURLToPath(import.meta.url));
const shots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));
const outDir = join(here, 'screenshots');
mkdirSync(outDir, { recursive: true });

const PORT = 8091;
const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: here, stdio: 'pipe' });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

async function waitForServer(tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(`http://localhost:${PORT}/`);
      if (res.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`server did not come up on :${PORT}; log: ${serverLog}`);
}

let failures = 0;
try {
  await waitForServer();
  const browser = await chromium.launch({
    executablePath: '/home/hatch/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome',
    args: ['--no-sandbox'],
  });
  try {
    for (const shot of shots) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`console error: ${m.text()}`);
      });
      await page.goto(`http://localhost:${PORT}/${shot.query}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
      const shotError = await page.evaluate(() => window.__shotError || null);
      if (shotError) errors.push(`shot error: ${shotError}`);
      const result = await page.evaluate(() => window.__shotResult || null);
      if (errors.length > 0) {
        console.error(`FAIL ${shot.name}: ${errors.join(' | ')}`);
        failures += 1;
      } else {
        console.log(`${shot.name}: staged OK ${JSON.stringify(result && result.best ? result.best : result)}`);
      }
      const file = join(outDir, shot.name);
      await page.screenshot({ path: file, type: 'jpeg', quality: 82 });
      const bytes = statSync(file).size;
      console.log(`${shot.name}: ${bytes} bytes${bytes > 262144 ? ' — OVER 256 KiB LIMIT' : ''}`);
      if (bytes > 262144) failures += 1;
      await page.close();
    }
  } finally {
    await browser.close();
  }
} catch (err) {
  console.error(`FAIL: ${err.message}`);
  failures += 1;
} finally {
  server.kill();
}

if (failures > 0) {
  console.error(`${failures} failure(s) — screenshots NOT clean`);
  process.exit(1);
}
console.log('All 4 screenshots taken, no page errors.');
