import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const origin = 'http://127.0.0.1:3197';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3197'], { stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
server.stdout.on('data', (chunk) => { output += chunk; });
server.stderr.on('data', (chunk) => { output += chunk; });
try {
  for (let i = 0; i < 100 && !output.includes('Ready in'); i++) { assert.equal(server.exitCode, null, output); await sleep(200); }
  assert.match(output, /Ready in/);
  const browser = await chromium.launch({ executablePath: process.env.PLAN_SMOKE_CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 800 }]) {
    const page = await browser.newPage({ viewport });
    await page.clock.install();
    let unexpected = 0;
    let searches = 0;
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/api/areas/search') { searches++; return route.fulfill({ json: { results: [], locations: [{ id: 'osm:node/20', displayName: 'Synthetic location, India', coordinates: [73.8, 18.5] }], source: { name: 'Fixture', url: 'https://example.com', attribution: 'Synthetic source' } } }); }
      if (url.pathname.startsWith('/api/')) { unexpected++; return route.abort(); }
      return route.continue();
    });
    await page.goto(origin);
    await page.getByLabel('Search for an area').fill('18.5, 73.8');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('button', { name: /Entered coordinates · locate/ }).click();
    assert.equal(searches, 0);
    await page.getByLabel('Search for an area').fill('Synthetic location');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('button', { name: /Synthetic location, India · locate/ }).click();
    await page.getByRole('button', { name: 'Draw a temporary area' }).click();
    const map = page.getByRole('region', { name: 'Research map' });
    await map.scrollIntoViewIfNeeded();
    const box = await map.boundingBox();
    for (const [x, y] of [[0.3,0.7],[0.5,0.7],[0.7,0.7]]) await page.mouse.click(box.x + box.width*x, box.y + box.height*y);
    await page.getByRole('button', { name: 'Confirm temporary area' }).click();
    await page.getByRole('alert').filter({ hasText: 'Boundary geometry is not acceptable' }).waitFor();
    await page.getByRole('button', { name: 'Undo last point' }).click();
    await map.scrollIntoViewIfNeeded();
    const nextBox = await map.boundingBox();
    await page.mouse.click(nextBox.x + nextBox.width * 0.6, nextBox.y + nextBox.height * 0.85);
    await page.getByRole('button', { name: 'Confirm temporary area' }).click();
    await page.getByText(/No sources were queried for it/).waitFor();
    assert.equal(unexpected, 0);
    assert.equal(await page.getByRole('checkbox', { name: /Healthcare/ }).isDisabled(), true);
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    await page.clock.fastForward('15:01');
    await page.getByText(/Temporary area expired/).waitFor();
    assert.equal(unexpected, 0);
    await page.close();
    }
    console.log('Point-only location, invalid draw, local confirmation and expiry passed');
  } finally { await browser.close(); }
} finally { server.kill('SIGTERM'); }
