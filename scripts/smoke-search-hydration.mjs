import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
const port = '3194';
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', port], { stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
server.stdout.on('data', c => { output += c; }); server.stderr.on('data', c => { output += c; });
try {
  for (let i = 0; i < 100 && !output.includes('Ready in'); i++) { assert.equal(server.exitCode, null, output); await sleep(200); }
  assert.match(output, /Ready in/);
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      let searchCount = 0;
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/_next/static/') && url.pathname.endsWith('.js')) await gate;
        if (url.pathname === '/api/areas/search') {
          assert.equal(url.searchParams.get('q'), 'Synthetic Pune');
          searchCount++;
          return route.fulfill({ json: { results: [], source: null, locations: [] } });
        }
        return route.continue();
      });
      try {
        await page.goto(origin, { waitUntil: 'commit' });
        const input = page.getByLabel('Search for an area');
        await input.waitFor();
        await page.getByRole('heading', { name: 'Geospatial research workspace' }).waitFor();
        if (!(await input.isDisabled())) {
          await input.fill('Synthetic Pune');
          await input.press('Enter');
          release();
          await page.waitForTimeout(1500);
          assert.equal(await page.getByRole('button', { name: 'Search', exact: true }).isEnabled(), true, 'Pre-hydration typing remained stranded after hydration');
          throw new Error('Search input accepted input before hydration');
        }
        assert.equal(await page.getByRole('button', { name: 'Search', exact: true }).isDisabled(), true);
        assert.equal(searchCount, 0);
        release();
        await input.waitFor({ state: 'visible' });
        await page.waitForFunction(() => !document.querySelector('#area-search-input')?.matches(':disabled'));
        await input.fill('Synthetic Pune');
        const firstResponse = page.waitForResponse(response => response.url().includes('/api/areas/search'));
        await input.press('Enter');
        await firstResponse;
        await page.getByText('No matching areas returned by the search service.').waitFor();
        assert.equal(searchCount, 1);
        await input.fill('Synthetic Pune');
        const secondResponse = page.waitForResponse(response => response.url().includes('/api/areas/search'));
        await page.getByRole('button', { name: 'Search', exact: true }).click();
        await secondResponse;
        await page.waitForFunction(() => !document.querySelector('#area-search-input')?.matches(':disabled'));
        assert.equal(searchCount, 2);
      } finally { release(); await page.close(); }
    }
    console.log('Delayed hydration and ready search passed at 320, 390 and 1440');
  } finally { await browser.close(); }
} finally { server.kill('SIGTERM'); }
