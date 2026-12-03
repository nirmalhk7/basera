import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { EnvHttpProxyAgent } from 'undici';
import { planCities } from '../src/domain/planArea.mjs';

const [mode = 'fixture', port = '3195', city = 'bengaluru'] = process.argv.slice(2);
assert.ok(['fixture', 'live', 'outage'].includes(mode));
assert.ok(Object.hasOwn(planCities, city));
const { name } = planCities[city];
const alias = { bengaluru: 'Bangalore, Karnataka', delhi: 'New Delhi', mumbai: 'Bombay, Maharashtra', hyderabad: 'Hyderabad, Telangana' }[city];
assert.match(port, /^\d{4,5}$/);
const origin = 'http://127.0.0.1:' + port;
const preload = mode === 'live' ? [] : ['--import', './scripts/planning-documents-smoke-fixture.mjs'];
const server = spawn(process.execPath, [...preload, 'node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', port], {
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', PLAN_SMOKE_CITY: city, PLAN_SMOKE_MODE: mode },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const tileAgent = process.env.PLAN_SMOKE_LIVE_TILES === '1' ? new EnvHttpProxyAgent() : null;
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
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.hostname === 'tile.openstreetmap.org' && /^\/\d{1,2}\/\d+\/\d+\.png$/.test(url.pathname)) {
        if (tileAgent) {
          try {
            const tile = await fetch(url, {
              dispatcher: tileAgent, signal: AbortSignal.timeout(10_000), redirect: 'error',
              headers: { 'User-Agent': 'Basera/0.1 (+https://github.com/nirmalhk7/basera)' },
            });
            if (!tile.ok || tile.headers.get('content-type') !== 'image/png') return route.abort();
            return route.fulfill({ contentType: 'image/png', body: Buffer.from(await tile.arrayBuffer()) });
          } catch {
            return route.abort();
          }
        }
        return route.fulfill({
          contentType: 'image/png',
          body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==', 'base64'),
        });
      }
      return route.abort();
    });
    await page.goto(origin + '/city-plans');
    await page.getByRole('navigation', { name: 'Planning document pilots' }).getByRole('link', { name: new RegExp(name) }).click();
    const map = page.getByRole('region', { name: `${name} evidence map` });
    await map.locator('.leaflet-container').waitFor();
    const markers = map.locator('.leaflet-marker-icon');
    if (city === 'bengaluru') await markers.first().waitFor();
    const pins = await markers.count();
    assert.equal(pins, city === 'bengaluru' ? 2 : 0);
    const panel = page.getByRole('region', {name: 'Planning documents'});
    const area = panel.getByRole('textbox', {name: 'Area'});
    const button = panel.getByRole('button', {name: 'Compile PDFs'});
    const other = city === 'mumbai' ? 'Delhi' : 'Mumbai';
    await area.fill(other);
    assert.equal(await panel.getByRole('link', { name: `Open ${other} map` }).getAttribute('href'), `/city-plans/${other.toLowerCase()}`);
    await area.fill('Shimla');
    await button.click();
    await panel.getByRole('status').filter({hasText: 'Coverage unknown'}).waitFor();
    assert.equal(await panel.getByText('Source document', {exact: true}).count(), 0);
    await area.fill(alias);
    const request = page.waitForResponse(res => new URL(res.url()).searchParams.get('area') === alias, { timeout: 29_000 });
    const started = Date.now();
    await button.click();
    const response = await request;
    const answer = await response.json();
    assert.equal(response.status(), 200);
    assert.equal(answer.area, name);
    if (mode === 'outage') {
      assert.equal(answer.coverage, 'failed');
      assert.equal(answer.indexChecked, false);
      assert.deepEqual(answer.documents, []);
      await panel.getByRole('status').filter({ hasText: 'Source check failed' }).waitFor();
      await map.getByText('Source check failed').waitFor();
      assert.equal(await panel.getByText('Source document', { exact: true }).count(), 0);
      assert.equal(await markers.count(), pins);
      console.log(JSON.stringify({ mode, city, coverage: answer.coverage, unchangedMapPins: pins }));
    } else {
      assert.equal(answer.indexChecked, true, JSON.stringify(answer));
      assert.equal(answer.coverage, 'partial', JSON.stringify(answer));
      await panel.getByRole('status').filter({hasText: 'Partial coverage'}).waitFor();
      await map.getByText('PDF evidence · unmapped').waitFor();
      assert.equal(await map.locator('.leaflet-marker-icon').count(), pins);
      const doc = answer.documents.find(item => mode === 'fixture' ? item.title.includes('Unseen') : item.evidence.length);
      assert.ok(doc, JSON.stringify(answer));
      const summary = panel.locator('summary').filter({ hasText: doc.title }).first();
      await summary.click();
      const card = summary.locator('..');
      const pdf = card.getByRole('link', { name: `PDF p. ${doc.evidence[0].page}`, exact: true }).first();
      await pdf.click({ trial: true });
      const exactPage = await pdf.getAttribute('href');
      assert.equal(exactPage, `${doc.url}#page=${doc.evidence[0].page}`);
      const source = card.getByRole('link', { name: 'Source document' });
      await source.click({ trial: true });
      assert.equal(await source.getAttribute('href'), doc.url);
      assert.equal(new URL(doc.url).origin, new URL(doc.indexUrl).origin);
      if (mode === 'fixture') {
        assert.ok(doc.evidence.some(item => item.work === 'Windmill Lake Bridge' && item.page === 4));
        assert.ok(doc.evidence.every(item => item.page !== 3));
      }
      const elapsedMs = Date.now() - started;
      if (process.env.PLAN_SMOKE_SCREENSHOT) {
        if (tileAgent) await map.locator('img.leaflet-tile-loaded').first().waitFor({ timeout: 14_000 });
        await pdf.scrollIntoViewIfNeeded();
        await page.locator('main').evaluate((main) => { main.scrollTop = 0; });
        await page.screenshot({ path: resolve(process.env.PLAN_SMOKE_SCREENSHOT), fullPage: true });
      }
      console.log(JSON.stringify({
        mode, city, elapsedMs, unchangedMapPins: pins, coverage: answer.coverage, indexed: answer.discoveredCount,
        example: { document: doc.title, source: doc.indexUrl, page: exactPage, evidence: doc.evidence[0] },
        documents: answer.documents.map(({ title, outcome, totalPages, inspectedPages, evidence }) => ({
          title, outcome, totalPages, inspectedPages, citations: evidence.length,
          sheets: evidence.filter(({ sheetFormat }) => sheetFormat).map(({ page, sheetFormat }) => ({ page, sheetFormat })),
        })),
      }, null, 2));
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
} finally {
  await tileAgent?.close();
  if (server.exitCode === null) {
    const exit = once(server, 'exit');
    server.kill('SIGTERM');
    await exit;
  }
}
