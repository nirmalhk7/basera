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
    for (const viewport of [{width: 1440, height: 900}, {width: 390, height: 844}, {width: 320, height: 800}]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      let queryCount = 0;
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/api/areas/search') return route.fulfill({ json: { results: [area], source: null } });
        if (url.pathname === '/api/areas/catalog') return route.fulfill({ json: { layers: [] } });
        if (url.pathname === '/api/layers/query') {
          queryCount += 1;
          const { layerIds } = route.request().postDataJSON();
          const layers = layerIds.map((layerId) => ({ layerId, features: [{ ...feature, layerId, title: layerId === 'transport' ? 'Synthetic station' : 'Synthetic clinic' }], coverage: { layerId, level: 'partial', message: 'Synthetic partial coverage', retryable: false } }));
          return route.fulfill({ json: { area, mode: 'current', layers } });
        }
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
      await page.getByRole('button', { name: 'Measure distance' }).click();
      const mapBox = await map.boundingBox();
      await page.mouse.click(mapBox.x + mapBox.width * 0.4, mapBox.y + mapBox.height * 0.6);
      await page.mouse.click(mapBox.x + mapBox.width * 0.6, mapBox.y + mapBox.height * 0.6);
      const measured = await page.getByRole('status').filter({ hasText: 'Approximate distance' }).innerText();
      assert.doesNotMatch(measured, /distance: 0.00 km/);
      await page.getByRole('button', { name: 'Measure area' }).click();
      await page.mouse.click(mapBox.x + mapBox.width * 0.4, mapBox.y + mapBox.height * 0.6);
      await page.mouse.click(mapBox.x + mapBox.width * 0.6, mapBox.y + mapBox.height * 0.6);
      await page.mouse.click(mapBox.x + mapBox.width * 0.5, mapBox.y + mapBox.height * 0.8);
      const areaMeasurement = await page.getByRole('status').filter({ hasText: 'Approximate area' }).innerText();
      assert.doesNotMatch(areaMeasurement, /area: 0.00 ha/);
      await page.getByRole('button', { name: 'Measure area' }).click();
      await page.getByRole('checkbox', { name: /Healthcare/ }).check();
      await page.getByText('1 of 1 returned layer features').waitFor();
      const requestsBeforeFilter = queryCount;
      await page.getByLabel('Filter returned layer features').fill('missing');
      await page.getByText('No returned layer features match this filter.').waitFor();
      await page.getByLabel('Filter returned layer features').fill('fixture');
      const row = page.getByRole('button', { name: /Synthetic clinic/ });
      await row.focus();
      await page.keyboard.press('Enter');
      const heading = page.getByRole('heading', { name: 'Synthetic clinic' });
      await heading.waitFor();
      await page.waitForFunction(() => document.activeElement?.id === 'evidence-title');
      await page.getByRole('button', { name: 'Return to evidence list' }).click();
      assert.equal(await row.evaluate((element) => document.activeElement === element), true);
      assert.equal(await page.getByText('Synthetic partial coverage').count(), 1);
      assert.equal(queryCount, requestsBeforeFilter);
      await page.getByRole('checkbox', { name: /Emergency services/ }).check();
      await page.getByText('2 of 2 returned layer features').waitFor();
      await page.getByRole('button', { name: /Synthetic clinic.*Healthcare/ }).click();
      assert.equal(await map.locator('path[stroke="#fb7185"]').getAttribute('stroke-width'), '4');
      assert.equal(await map.locator('path[stroke="#f43f5e"]').getAttribute('stroke-width'), '2');
      await page.getByRole('checkbox', { name: /Public transport/ }).check();
      await page.getByText('3 of 3 returned layer features').waitFor();
      await page.getByLabel('Filter returned layer features').fill('Public transport');
      await page.getByRole('button', { name: /Synthetic station.*Public transport/ }).waitFor();
      assert.deepEqual(errors, []);
      await page.goto(origin + '/city-plans/pune');
      await page.getByText(/27 September 2025 Gazette rescinds/).waitFor();
      assert.equal(await page.getByRole('link', { name: /27 September 2025 Gazette/ }).getAttribute('href'), 'https://www.pmrda.gov.in/wp-content/uploads/2025/09/GazetteSearch.pdf#page=3');
      await page.close();
    }
    console.log('Synthetic evidence list: desktop and mobile passed');
  } finally { await browser.close(); }
} finally { server.kill('SIGTERM'); }
