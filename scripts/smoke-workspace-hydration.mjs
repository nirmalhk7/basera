import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const origin = 'http://127.0.0.1:3195';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3195'], { stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
server.stdout.on('data', chunk => { output += chunk; });
server.stderr.on('data', chunk => { output += chunk; });
try {
  for (let i = 0; i < 100 && !output.includes('Ready in'); i++) { assert.equal(server.exitCode, null, output); await sleep(200); }
  assert.match(output, /Ready in/);
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      let privateRequests = 0;
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/_next/static/') && url.pathname.endsWith('.js')) await gate;
        if (url.pathname.startsWith('/api/')) { privateRequests++; return route.abort(); }
        return route.continue();
      });
      try {
        await page.goto(origin, { waitUntil: 'commit' });
        await page.getByRole('heading', { name: 'Geospatial research workspace' }).waitFor();
        const future = page.locator('button').filter({ hasText: /^future$/i });
        const draw = page.locator('button').filter({ hasText: 'Draw a temporary area' });
        await draw.waitFor();
        const earlyControls = await page.locator('button,input,select,textarea').evaluateAll(elements => elements.filter(el => !el.matches(':disabled') && !el.closest('[inert]')).map(el => el.textContent?.trim() || el.getAttribute('aria-label') || el.id));
        for (const control of [future, draw]) {
          await control.scrollIntoViewIfNeeded();
          const box = await control.boundingBox();
          assert.ok(box);
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        }
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => !!document.activeElement?.closest('[inert]')), false, 'Tab entered an inactive workspace');
        assert.deepEqual(earlyControls, [], `Controls accepted input before hydration at ${width}px`);
        assert.equal(privateRequests, 0);
        for (const region of [page.locator('[aria-label="Research time mode"]'), page.locator('[data-workspace-controls]')]) {
          await page.waitForFunction(element => getComputedStyle(element).opacity === '0.5', await region.elementHandle());
        }
        assert.equal(await page.getByRole('link', { name: 'City plans and property checks' }).isVisible(), true);
        release();
        await page.waitForFunction(() => !document.querySelector('[data-workspace-controls]')?.hasAttribute('inert'));
        for (const region of [page.locator('[aria-label="Research time mode"]'), page.locator('[data-workspace-controls]')]) {
          assert.equal(await region.evaluate(element => getComputedStyle(element).opacity), '1');
        }
        assert.equal(await future.getAttribute('aria-pressed'), 'false');
        assert.equal(await draw.count(), 1);
        await future.focus();
        await page.keyboard.press('Enter');
        assert.equal(await future.getAttribute('aria-pressed'), 'true');
        await page.getByRole('button', { name: /^current$/i }).click();
        const stage = page.getByRole('button', { name: 'Existing conditions' });
        await stage.click();
        assert.equal(await stage.getAttribute('aria-pressed'), 'true');
        await page.getByLabel('Search kind').selectOption({ index: 1 });
        await draw.click();
        await page.getByRole('button', { name: 'Cancel', exact: true }).waitFor();
        assert.equal(privateRequests, 0);
        assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
      } finally { release(); await page.close(); }
    }
    console.log('Workspace delayed interactions and hydrated controls passed at 320, 390 and 1440');
  } finally { await browser.close(); }
} finally { server.kill('SIGTERM'); }
