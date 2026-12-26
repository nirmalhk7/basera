import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3199'], { stdio: ['ignore', 'pipe', 'pipe'] });
let output = ''; server.stdout.on('data', c => { output += c; }); server.stderr.on('data', c => { output += c; });
try {
  for (let i = 0; i < 100 && !output.includes('Ready in'); i++) { assert.equal(server.exitCode, null, output); await sleep(200); }
  assert.match(output, /Ready in/);
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      let api = 0;
      await page.addInitScript(() => { window.print = () => { window.__printed = true; }; });
      await page.route('**/*', route => { const url = new URL(route.request().url()); if (url.origin !== 'http://127.0.0.1:3199') return route.abort(); if (url.pathname.startsWith('/api/')) api++; return route.continue(); });
      await page.goto('http://127.0.0.1:3199/buyer-check/shortlist');
      const first = page.getByRole('region', { name: 'Flat 1' });
      const second = page.getByRole('region', { name: 'Flat 2' });
      for (const [label, val] of [['Registration number', 'P123'], ['Registered project or phase name', 'Phase A'], ['Promoter legal name', 'Example Ltd']]) {
        await first.getByRole('group', { name: 'Listing says' }).getByLabel(label).fill(val);
        await first.getByRole('group', { name: 'Official record you found' }).getByLabel(label).fill(label.includes('phase') ? 'Phase B' : val);
      }
      await first.getByLabel('Registry lookup').selectOption('record-found');
      await first.getByText(/Registry: discrepancy/).waitFor();
      await second.getByText(/Registry: unverified/).waitFor();
      await first.getByLabel('Station claimed in listing').fill('Example station');
      await first.getByLabel('Station named by operator').fill('Example station');
      await first.getByLabel('Operator name').fill('Example operator');
      await first.getByLabel('Listing status').selectOption('operating');
      await first.getByLabel('Operator evidence status').selectOption('planned');
      await first.getByLabel('Operator source URL').fill('https://example.org/notice');
      await first.getByLabel('Operator source date').fill('2020-01-01');
      await first.getByLabel('Date checked').fill(new Date().toISOString().slice(0,10));
      await first.getByText(/Transit: conflict/).waitFor();
      await first.getByLabel('Unresolved questions').fill('Confirm exact phase');
      await page.getByRole('button', { name: 'Print handoff' }).click();
      assert.equal(await page.evaluate(() => window.__printed), true);
      await page.emulateMedia({ media: 'print' });
      await first.getByText('Unresolved questions: Confirm exact phase').waitFor();
      assert.equal(await first.evaluate((element) => getComputedStyle(element).color), 'rgb(0, 0, 0)');
      await page.emulateMedia({ media: 'screen' });
      assert.equal(api, 0);
      assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
      await first.getByRole('button', { name: 'Clear Flat 1' }).click();
      await first.getByText(/Registry: unverified/).waitFor();
      assert.equal(await first.getByLabel('Unresolved questions').inputValue(), '');
      await page.close();
    }
    console.log('Shortlist browser flow passed at 320, 390, 1440');
  } finally { await browser.close(); }
} finally { server.kill('SIGTERM'); }
