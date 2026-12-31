import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const origin = 'http://127.0.0.1:3199';
const today = new Date().toISOString().slice(0, 10);
const line3 = 'https://www.pmrda.gov.in/en/pune-metro-line-3/maan-hinjawadi-shivajinagar-metro-line/';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3199'], { stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
server.stdout.on('data', chunk => { output += chunk; });
server.stderr.on('data', chunk => { output += chunk; });

async function fillRegistry(first) {
  const fields = [['Registration number', 'P123'], ['Registered project or phase name', 'Phase A'], ['Promoter legal name', 'Example Ltd']];
  for (const [label, value] of fields) {
    await first.getByRole('group', { name: 'Listing says' }).getByLabel(label).fill(value);
  }
  for (const [label, value] of fields) {
    await first.getByRole('group', { name: 'Official record you found' }).getByLabel(label).fill(label.includes('phase') ? 'Phase B' : value);
  }
  await first.getByLabel('Registry lookup').selectOption('record-found');
  await first.getByLabel('Registry page or filing reference').fill('MahaRERA project extract');
  await first.getByLabel('Registry date checked', { exact: true }).fill(today);
  await first.getByText(/Registry: discrepancy/).waitFor();
}

async function fillTransit(first) {
  await first.getByLabel('Station claimed in listing').fill('Example station');
  await first.getByLabel('Station named by operator').fill('Example station');
  await first.getByLabel('Operator name').fill('Example authority');
  await first.getByLabel('Listing status').selectOption('operating');
  await first.getByLabel('Operator evidence status').selectOption('operating');
  await first.getByLabel('Operator source URL').fill('https://www.punemetrorail.org/route-map.aspx');
  await first.getByLabel('Date checked', { exact: true }).fill(today);
  await first.getByText(/Transit: unknown/).waitFor();
  await first.getByLabel('Operator source URL').fill('https://example.org/time-table');
  await first.getByText(/Transit: unknown/).waitFor();
  await first.getByLabel('Operator source URL').fill('https://www.punemetrorail.org/time-table');
  await first.getByText(/Transit: undated/).waitFor();
  await first.getByLabel('Operator evidence status').selectOption('planned');
  await first.getByLabel('Operator source URL').fill(line3);
  await first.getByLabel('Operator source date').fill('2020-01-01');
  await first.getByText(/Transit: conflict.*source over 180 days old/).waitFor();
}

async function checkPhase(first, second, summary) {
  await first.getByLabel('Offered flat stage').selectOption('ready');
  const phaseRow = summary.getByRole('row', { name: /Progress or occupancy/ });
  await phaseRow.getByRole('cell').first().getByText(/occupancy certificate/).waitFor();
  await first.getByLabel('Document coverage').selectOption('different');
  await phaseRow.getByText('Document scope unresolved').waitFor();
  await first.getByLabel('Document coverage').selectOption('same');
  await first.getByLabel('Phase document reference').fill('OC for Wing A');
  await first.getByLabel('Phase document date checked').fill(today);
  await phaseRow.getByText('Phase document reported').waitFor();
  await second.getByLabel('Offered flat stage').selectOption('building');
  await phaseRow.getByRole('cell').nth(1).getByText(/latest progress filing/).waitFor();
}

async function checkRevision(page, first, second) {
  const source = first.getByLabel('Operator source URL');
  const parcel = first.getByLabel('Parcel survey or subdivision reference');
  const parcelSource = first.getByLabel('Parcel planning source reference');
  const registry = first.getByLabel('Registry lookup');
  const listing = first.getByRole('group', { name: 'Listing says' });
  const phaseName = listing.getByLabel('Registered project or phase name');

  await parcel.fill('Survey 2/1');
  await parcelSource.fill('Planning sheet A');
  await first.getByLabel('Parcel date checked').fill(today);
  await second.getByLabel('Parcel survey or subdivision reference').fill('Survey 7/3');
  const save = first.getByRole('button', { name: 'Save offer before revision' });
  await save.focus();
  await page.keyboard.press('Enter');
  const revision = page.getByRole('table', { name: 'Flat 1 revised offer' });
  await revision.waitFor();
  await page.waitForFunction(() => document.activeElement?.id === 'offer-revision');
  assert.equal(await revision.getByText('Same subject reported').count(), 3);

  await phaseName.fill('  PHASE   A  ');
  assert.equal(await registry.inputValue(), 'record-found');
  await phaseName.fill('Phase C');
  assert.equal(await registry.inputValue(), 'not-checked');
  assert.equal(await first.getByLabel('Phase document reference').inputValue(), '');
  assert.equal(await source.inputValue(), line3);
  assert.equal(await parcelSource.inputValue(), 'Planning sheet A');
  await revision.getByText('MahaRERA project extract', { exact: false }).waitFor();

  await parcel.fill('Survey 2/2');
  assert.equal(await parcelSource.inputValue(), '');
  assert.equal(await source.inputValue(), line3);
  assert.equal(await second.getByLabel('Parcel survey or subdivision reference').inputValue(), 'Survey 7/3');
  await revision.getByText('Survey 2/1', { exact: true }).waitFor();
  await revision.getByText('Survey 2/2', { exact: true }).waitFor();

  await first.getByLabel('Station claimed in listing').fill('Another station');
  assert.equal(await source.inputValue(), '');
  assert.equal(await revision.getByText('Subject changed').count(), 3);
  await page.emulateMedia({ media: 'print' });
  await revision.getByText('Another station', { exact: true }).waitFor();
  const revisedPhase = revision.getByRole('row', { name: /Registered phase/ }).getByRole('cell').nth(1);
  await revisedPhase.getByText('Phase C · P123 · Example Ltd', { exact: true }).waitFor();
  await page.emulateMedia({ media: 'screen' });

  const discard = page.getByRole('button', { name: 'Discard saved offer' });
  await discard.focus();
  await page.keyboard.press('Enter');
  await revision.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.id === 'save-offer-Flat-1');
  assert.equal(await first.getByLabel('Station claimed in listing').inputValue(), 'Another station');

  await first.getByRole('button', { name: 'Save offer before revision' }).click();
  await revision.waitFor();
  assert.equal(await page.evaluate(() => window.__storageWrites), 0);
  await page.reload();
  await revision.waitFor({ state: 'hidden' });
  assert.equal(await first.getByLabel('Station claimed in listing').inputValue(), '');
}

try {
  for (let i = 0; i < 100 && !output.includes('Ready in'); i++) {
    assert.equal(server.exitCode, null, output);
    await sleep(200);
  }
  assert.match(output, /Ready in/);
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 500, isMobile: width < 500, deviceScaleFactor: width < 500 ? 2 : 1 });
      const dataRequests = [];
      await page.addInitScript(() => {
        window.print = () => { window.__printed = true; };
        window.__storageWrites = 0;
        for (const method of ['setItem', 'removeItem', 'clear']) {
          const original = Storage.prototype[method];
          Storage.prototype[method] = function (...args) {
            window.__storageWrites += 1;
            return original.apply(this, args);
          };
        }
      });
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin || url.pathname.startsWith('/api/')) dataRequests.push(url.href);
        return url.origin === origin ? route.continue() : route.abort();
      });
      await page.goto(`${origin}/city-plans/pune`);
      await page.getByRole('link', { name: 'Compare two flats' }).click();
      await page.waitForURL(`${origin}/buyer-check/shortlist`);
      await page.getByRole('heading', { name: 'Two-flat evidence handoff' }).waitFor();
      assert.match(await page.locator('meta[name="robots"]').getAttribute('content'), /noindex/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

      const first = page.getByRole('region', { name: 'Flat 1', exact: true });
      const second = page.getByRole('region', { name: 'Flat 2', exact: true });
      const summary = page.getByRole('table', { name: 'What to check before visiting' });
      await first.getByRole('link', { name: 'official MahaRERA portal' }).focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.labels[0].textContent), 'Registration number');
      await fillRegistry(first);
      await summary.getByText(/reconcile: registered project or phase name/).waitFor();
      await second.getByLabel('Registry lookup').selectOption('portal-unavailable');
      await summary.getByText('Portal unavailable during lookup').waitFor();
      await second.getByLabel('Registry lookup').selectOption('not-found');
      await summary.getByText('No record found in your search').waitFor();
      await checkPhase(first, second, summary);
      await fillTransit(first);
      await first.getByLabel('Unresolved questions').fill('Confirm exact phase');

      await page.getByRole('button', { name: 'Print handoff' }).click();
      assert.equal(await page.evaluate(() => window.__printed), true);
      await page.emulateMedia({ media: 'print' });
      await first.getByText('Unresolved questions: Confirm exact phase').waitFor();
      await summary.getByText('Document scope unresolved').waitFor({ state: 'hidden' });
      await summary.getByText('Phase document reported').waitFor();
      assert.equal(await first.evaluate(element => getComputedStyle(element).color), 'rgb(0, 0, 0)');
      await page.emulateMedia({ media: 'screen' });

      await first.getByRole('button', { name: 'Clear Flat 1' }).click();
      await first.getByText(/Registry: unverified/).waitFor();
      await summary.getByText('Stage unknown').waitFor();
      assert.equal(await first.getByLabel('Registry page or filing reference').inputValue(), '');
      assert.equal(await first.getByLabel('Phase document reference').inputValue(), '');
      assert.equal(await first.getByLabel('Unresolved questions').inputValue(), '');
      assert.equal(await second.getByLabel('Registry lookup').inputValue(), 'not-found');
      assert.equal(await page.evaluate(() => window.__storageWrites), 0);
      await page.reload();
      assert.equal(await second.getByLabel('Registry lookup').inputValue(), 'not-checked');
      await fillRegistry(first);
      await checkPhase(first, second, summary);
      await fillTransit(first);
      await checkRevision(page, first, second);
      assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
      assert.deepEqual(dataRequests, []);
      await page.close();
    }
    console.log('Pune shortlist browser flow passed at 320, 390 and 1440 pixels');
  } finally {
    await browser.close();
  }
} finally {
  server.kill('SIGTERM');
}
