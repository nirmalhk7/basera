import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const port = 3196;
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
server.stdout.on('data', (chunk) => { output += chunk; });
server.stderr.on('data', (chunk) => { output += chunk; });
const area = { id: 'synthetic', name: 'Test area', displayName: 'Test area, India', source: { name: 'Fixture', url: 'https://example.com' }, geometry: { type: 'Polygon', coordinates: [[[73.7,18.4],[73.9,18.4],[73.9,18.6],[73.7,18.4]]] }, bbox: [73.7,18.4,73.9,18.6] };
const feature = { id: 'node/1', layerId: 'healthcare', title: 'Synthetic clinic', geometry: { type: 'Point', coordinates: [73.85,18.5] }, mode: 'current', status: 'operational', impact: 'unclear', explanation: 'Synthetic fixture', source: { name: 'Fixture source', url: 'https://example.com', sourceType: 'community', fetchedAt: '2026-01-01T00:00:00Z' }, confidence: { evidence: 'medium', geography: 'exact' } };
try {
  for (let i = 0; i < 100 && !output.includes('Ready in'); i++) { assert.equal(server.exitCode, null, output); await sleep(200); }
  assert.match(output, /Ready in/);
  const browser = await chromium.launch({ executablePath: process.env.PLAN_SMOKE_CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const viewport of [{width: 1440, height: 900}, {width: 390, height: 844}]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/api/areas/search') return route.fulfill({ json: { results: [area], source: null } });
        if (url.pathname === '/api/areas/catalog') return route.fulfill({ json: { layers: [] } });
        if (url.pathname === '/api/layers/query') return route.fulfill({ json: { area, mode: 'current', layers: [{ layerId: 'healthcare', features: [feature], coverage: { layerId: 'healthcare', level: 'partial', message: 'Synthetic partial coverage', retryable: false } }] } });
        return route.continue();
      });
      await page.goto(origin);
      await page.getByLabel('Search for an area').fill('Test area');
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await page.getByRole('button', { name: /Test area, India/ }).click();
      await page.getByRole('button', { name: 'Confirm area' }).click();
      const map = page.getByRole('region', { name: 'Research map' });
      assert.ok(await map.locator('.leaflet-control-scale-line').count());
      const boundary = map.locator('path[stroke="#67e8f9"]');
      await boundary.waitFor();
      await page.waitForTimeout(500);
      const before = await boundary.boundingBox();
      const box = await map.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 5 });
      await page.mouse.up();
      await page.getByRole('button', { name: 'Recenter area' }).click();
      await page.waitForTimeout(300);
      const after = await boundary.boundingBox();
      const afterBox = await map.boundingBox();
      assert.ok(Math.abs((before.x - box.x) - (after.x - afterBox.x)) < 3 && Math.abs((before.y - box.y) - (after.y - afterBox.y)) < 3, JSON.stringify({ viewport, before, after }));
      await page.getByRole('checkbox', { name: /Healthcare/ }).check();
      await page.getByText('1 of 1 returned records').waitFor();
      await page.getByLabel('Filter returned records').fill('missing');
      await page.getByText('No returned records match this filter.').waitFor();
      await page.getByLabel('Filter returned records').fill('fixture');
      await page.getByRole('button', { name: /Synthetic clinic/ }).click();
      await page.getByRole('heading', { name: 'Synthetic clinic' }).waitFor();
      assert.equal(await page.getByText('Synthetic partial coverage').count(), 1);
      assert.deepEqual(errors, []);
      await page.goto(origin + '/city-plans/pune');
      await page.getByText(/27 September 2025 Gazette rescinds/).waitFor();
      assert.equal(await page.getByRole('link', { name: /27 September 2025 Gazette/ }).getAttribute('href'), 'https://www.pmrda.gov.in/wp-content/uploads/2025/09/GazetteSearch.pdf#page=3');
      await page.close();
    }
    console.log('Synthetic evidence list: desktop and mobile passed');
  } finally { await browser.close(); }
} finally { server.kill('SIGTERM'); }
