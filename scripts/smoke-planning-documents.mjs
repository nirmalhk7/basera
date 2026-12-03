import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const [mode = 'fixture', port = '3195'] = process.argv.slice(2);
assert.ok(['fixture', 'live'].includes(mode));
assert.match(port, /^\d{4,5}$/);
const origin = 'http://127.0.0.1:' + port;
const preload = mode === 'fixture' ? ['--import', './scripts/planning-documents-smoke-fixture.mjs'] : [];
const server = spawn(process.execPath, [...preload, 'node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', port], {
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let startup = '';
server.stdout.on('data', (chunk) => { startup += String(chunk).slice(0, 4000); });
server.stderr.on('data', (chunk) => { startup += String(chunk).slice(0, 4000); });

try {
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    assert.equal(server.exitCode, null, startup);
    if (startup.includes('Ready in ')) {
      ready = true;
      break;
    }
    await sleep(200);
  }
  assert.ok(ready, startup);
  const browser = await chromium.launch({ executablePath: process.env.PLAN_SMOKE_CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 1050}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.hostname.includes('basemaps.cartocdn.com') || url.hostname === 'tile.openstreetmap.org') {
        return route.fulfill({
          contentType: 'image/png',
          body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==', 'base64'),
        });
      }
      return route.abort();
    });
    await page.goto(origin + '/city-plans/bengaluru');
    const map = page.getByRole('region', {name: 'Bengaluru evidence map'});
    await map.locator('.leaflet-container').waitFor();
    const pins = await map.locator('.leaflet-marker-icon').count();
    assert.ok(pins > 0);
    const panel = page.getByRole('region', {name: 'Planning documents'});
    const area = panel.getByRole('textbox', {name: 'Area'});
    const button = panel.getByRole('button', {name: 'Compile PDFs'});
    await area.fill('Shimla');
    await button.click();
    await panel.getByRole('status').filter({hasText: 'Coverage unknown'}).waitFor();
    assert.equal(await panel.getByText('Source document', {exact: true}).count(), 0);
    await area.fill('Bangalore, Karnataka');
    const request = page.waitForResponse(res => res.url().includes('area=Bangalore'), {timeout: 29_000});
    const started = Date.now();
    await button.click();
    const response = await request;
    const answer = await response.json();
    assert.equal(response.status(), 200);
    assert.equal(answer.indexChecked, true);
    assert.equal(answer.coverage, 'partial', JSON.stringify(answer));
    await panel.getByRole('status').filter({hasText: 'Partial coverage'}).waitFor();
    await map.getByText('PDF evidence · unmapped').waitFor();
    assert.equal(await map.locator('.leaflet-marker-icon').count(), pins);
    const doc = answer.documents.find(item => mode === 'fixture' ? item.title.includes('Unseen') : item.evidence.length);
    assert.ok(doc, JSON.stringify(answer));
    await panel.locator('summary').filter({hasText: doc.title}).first().click();
    const pdf = panel.getByRole('link', { name: /^PDF p\. / }).first();
    await pdf.waitFor();
    assert.match(await pdf.getAttribute('href'), /^https:\/\/phase3laq\.bmrc\.co\.in\/.*#page=[0-9]+$/);
    if (mode === 'fixture') {
      assert.ok(doc.evidence.some(item => item.work === 'Windmill Lake Bridge' && item.page === 4));
      assert.ok(doc.evidence.every(item => item.page !== 3));
    }
    assert.deepEqual(errors, []);
    if (process.env.PLAN_SMOKE_SCREENSHOT) await page.screenshot({ path: resolve(process.env.PLAN_SMOKE_SCREENSHOT), fullPage: true });
    console.log(JSON.stringify({
      mode, elapsedMs: Date.now() - started, unchangedMapPins: pins, coverage: answer.coverage,
      documents: answer.documents.map(({ title, outcome, totalPages, inspectedPages, evidence }) => ({
        title, outcome, totalPages, inspectedPages, citations: evidence.length,
        sheets: evidence.filter(({ sheetFormat }) => sheetFormat).map(({ page, sheetFormat }) => ({ page, sheetFormat })),
      })),
    }, null, 2));
  } finally {
    await browser.close();
  }
} finally {
  if (server.exitCode === null) {
    const exit = once(server, 'exit');
    server.kill('SIGTERM');
    await exit;
  }
}
