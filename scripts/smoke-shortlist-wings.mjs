import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const origin = 'http://127.0.0.1:3197';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3197']);
let output = '';
server.stdout.on('data', chunk => { output += chunk; });
server.stderr.on('data', chunk => { output += chunk; });

const offered = 'Offered building or wing';
const named = 'Wing named on occupancy certificate';
const reference = 'Phase document reference';
const checked = 'Phase document date checked';

async function enter(flat, label, text) {
  await flat.getByLabel(label, { exact: true }).fill(text);
}

async function certificate(flat, wing, ref, date) {
  await flat.getByLabel('Offered flat stage').selectOption('ready');
  await enter(flat, named, wing);
  await flat.getByLabel('Document coverage').selectOption('same');
  await enter(flat, reference, ref);
  await enter(flat, checked, date);
}

async function pdfText(page) {
  const input = await page.pdf({ format: 'A4', printBackground: true });
  return execFileSync('pdftotext', ['-raw', '-', '-'], { input, encoding: 'utf8' }).replace(/-\s*\n\s*(?=[A-Z0-9])/g, '-').replace(/\s+/g, ' ');
}

async function fillRegistry(flat) {
  const listing = flat.getByRole('group', { name: 'Listing says' });
  const record = flat.getByRole('group', { name: 'Official record you found' });
  const fields = [['Registration number', 'PUNE123'], ['Registered project or phase name', 'Synthetic Phase'], ['Promoter legal name', 'Example Ltd']];
  for (const [label, value] of fields) await enter(listing, label, value);
  for (const [label, value] of fields) await enter(record, label, value);
  await flat.getByLabel('Registry lookup').selectOption('record-found');
  await enter(flat, 'Registry page or filing reference', 'Fixture registry');
  await enter(flat, 'Registry date checked', '2025-02-08');
}

async function assertCleared(flat) {
  assert.equal(await flat.getByLabel('Offered flat stage').inputValue(), 'ready');
  assert.equal(await flat.getByLabel('Document coverage').inputValue(), 'unknown');
  for (const label of [named, reference, checked]) assert.equal(await flat.getByLabel(label, { exact: true }).inputValue(), '');
}

async function verifySavedAssessment(page, first, phaseSummary) {
  // At 01:30 in Pune, both UTC and the browser's calendar are still on December 31.
  await page.clock.setFixedTime(new Date('2025-12-31T20:00:00Z'));
  await first.getByRole('button', { name: 'Clear Flat 1' }).click();
  await page.getByRole('button', { name: 'Clear Flat 2' }).click();
  await fillRegistry(first);

  await enter(first, offered, 'Wing TBC');
  await certificate(first, '  wing TBC ', 'OC-CLOCK-FIXTURE', '2026-01-01');
  await phaseSummary.getByText('Occupancy wing unresolved').waitFor();
  await enter(first, offered, 'Wing A');
  await certificate(first, 'Wing A', 'OC-CLOCK-FIXTURE', '2026-01-01');
  await phaseSummary.getByText('Phase document reported').waitFor();

  await enter(first, checked, '2099-01-01');
  await phaseSummary.getByText('Phase evidence incomplete').waitFor();
  await first.getByRole('button', { name: 'Save offer before revision' }).click();
  await enter(first, checked, '2026-01-01');
  await phaseSummary.getByText('Phase document reported').waitFor();

  const revision = page.getByRole('table', { name: 'Flat 1 revised offer' });
  const saved = revision.getByRole('row', { name: /Registered phase/ }).getByRole('cell').first();
  await saved.getByText('Saved phase assessment: Phase evidence incomplete').waitFor();
  assert.match(await saved.innerText(), /Reported phase check date: 2099-01-01/);
  const printed = await pdfText(page);
  assert.match(printed, /Saved phase assessment: Phase evidence incomplete/);
  assert.match(printed, /Reported phase check date: 2099-01-01/);
  assert.match(printed, /Phase document reported/);
  assert.equal(printed.match(/2099-01-01/g)?.length, 1);

  await page.getByRole('button', { name: 'Discard saved offer' }).click();
  assert.doesNotMatch(await pdfText(page), /2099-01-01|Saved phase assessment/);
  await phaseSummary.getByText('Phase document reported').waitFor();

  await page.clock.setFixedTime(new Date('2025-12-31T18:29:59Z'));
  await enter(first, 'Unresolved questions', 'Before local midnight');
  await phaseSummary.getByText('Phase evidence incomplete').waitFor();
  await first.getByRole('button', { name: 'Save offer before revision' }).click();
  await page.clock.setFixedTime(new Date('2025-12-31T18:30:00Z'));
  await enter(first, 'Unresolved questions', 'After local midnight');
  await phaseSummary.getByText('Phase document reported').waitFor();
  await saved.getByText('Saved phase assessment: Phase evidence incomplete').waitFor();
}

async function verifyWings(page, width) {
  const dataRequests = [];
  await page.addInitScript(() => {
    window.storageWrites = 0;
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        window.storageWrites += 1;
        return original.apply(this, args);
      };
    }
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin && !url.pathname.startsWith('/api/')) return route.continue();
    dataRequests.push(url.href);
    return route.abort();
  });
  await page.goto(origin + '/city-plans/pune');
  await page.getByRole('link', { name: 'Compare two flats' }).click();
  const first = page.getByRole('region', { name: 'Flat 1', exact: true });
  const second = page.getByRole('region', { name: 'Flat 2', exact: true });
  const phaseSummary = page.getByRole('row', { name: /Progress or occupancy/ }).first().getByRole('cell').first();
  await fillRegistry(first);
  await enter(first, offered, 'Wing A');
  await certificate(first, '  wInG   a ', 'OC-SAVED-A', '2025-10-06');
  await first.getByText(/Entered wing identifiers match/).waitFor();
  await phaseSummary.getByText('Phase document reported').waitFor();
  await enter(first, offered, '  WING A ');
  assert.equal(await first.getByLabel(reference).inputValue(), 'OC-SAVED-A');

  await enter(first, named, 'Wing A1');
  assert.equal(await first.getByLabel('Document coverage').inputValue(), 'same');
  await phaseSummary.getByText('Occupancy wing mismatch').waitFor();
  await enter(first, named, '');
  await phaseSummary.getByText('Occupancy wing unresolved').waitFor();
  await enter(first, named, 'Wing A and Wing B');
  await first.getByText(/Occupancy wing unresolved/).waitFor();
  assert.equal(await phaseSummary.getByText('Phase document reported').count(), 0);
  await enter(first, named, 'Wing A');

  await enter(first, 'Station claimed in listing', 'Fixture Station');
  await enter(first, 'Operator source URL', 'https://example.org/station');
  await enter(first, 'Parcel survey or subdivision reference', 'Survey 2/1');
  await enter(first, 'Parcel planning source reference', 'Fixture parcel');
  await enter(second, offered, 'Wing Z');
  await certificate(second, 'Wing Z', 'OC-SECOND-Z', '2025-10-07');
  await first.getByRole('button', { name: 'Save offer before revision' }).click();
  await enter(first, offered, 'Wing B');
  await assertCleared(first);
  assert.equal(await first.getByLabel('Registry lookup').inputValue(), 'record-found');
  assert.equal(await first.getByLabel('Registry page or filing reference').inputValue(), 'Fixture registry');
  assert.equal(await first.getByLabel('Parcel planning source reference').inputValue(), 'Fixture parcel');
  assert.equal(await first.getByLabel('Operator source URL').inputValue(), 'https://example.org/station');
  assert.equal(await second.getByLabel(reference).inputValue(), 'OC-SECOND-Z');

  const revision = page.getByRole('table', { name: 'Flat 1 revised offer' });
  const wingRow = revision.getByRole('row', { name: /Occupancy wing identifiers/ });
  assert.match(await wingRow.getByRole('cell').nth(0).innerText(), /Offered:\s*WING A/);
  assert.match(await wingRow.getByRole('cell').nth(1).innerText(), /Offered: Wing B/);
  assert.match(await revision.innerText(), /OC-SAVED-A/);
  assert.match(await wingRow.getByRole('cell').nth(1).innerText(), /Offered wing changed/);
  await certificate(first, 'Wing B', 'OC-CURRENT-B', '2025-10-08');
  const printed = await pdfText(page);
  assert.match(printed, /Saved offer and sources/);
  assert.match(printed, /Revised offer/);
  assert.match(printed, /Offered: Wing B/);
  assert.match(printed, /Offered wing changed/);
  assert.match(printed, /Certificate: Wing B/);
  assert.equal(printed.match(/OC-SAVED-A/g)?.length, 1);
  assert.equal(printed.match(/OC-CURRENT-B/g)?.length, 1);
  assert.match(printed, /OC-SECOND-Z/);

  await enter(first, offered, 'Wing A');
  await assertCleared(first);
  await page.getByRole('button', { name: 'Discard saved offer' }).click();
  assert.equal(await revision.count(), 0);
  assert.doesNotMatch(await pdfText(page), /OC-SAVED-A|OC-CURRENT-B|2025-10-06|2025-10-08/);
  await certificate(first, 'Wing A', 'OC-FRESH-A', '2025-10-09');
  await first.getByText(/Entered wing identifiers match/).waitFor();
  await enter(first, offered, 'Wing B');
  await assertCleared(first);
  await verifySavedAssessment(page, first, phaseSummary);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  assert.deepEqual(dataRequests, []);
  assert.deepEqual(await page.evaluate(() => [window.storageWrites, localStorage.length, sessionStorage.length]), [0, 0, 0]);
}

try {
  for (let i = 0; i < 100 && !output.includes('Ready in'); i++) {
    assert.equal(server.exitCode, null, output);
    await sleep(100);
  }
  assert.match(output, /Ready in/);
  const browser = await chromium.launch({
    executablePath: process.env.SHORTLIST_SMOKE_CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  });
  try {
    for (const width of [320, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, timezoneId: 'America/Los_Angeles' });
      await verifyWings(page, width);
      await page.close();
      console.log(`Occupancy wing comparison and A4 handoff passed at ${width}px`);
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill('SIGTERM');
}
