import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3198'], { stdio:['ignore','pipe','pipe'] });
let output = ''; server.stdout.on('data', c => { output += c; }); server.stderr.on('data', c => { output += c; });
try {
  for (let i=0; i<100 && !output.includes('Ready in'); i++) { assert.equal(server.exitCode,null,output); await sleep(200); }
  assert.match(output,/Ready in/);
  const browser = await chromium.launch({ executablePath:'/usr/bin/chromium', args:['--no-sandbox'] });
  try {
    for (const fixture of ['long', 'short', 'revision']) {
      const page = await browser.newPage({viewport:{width:390,height:844}});
      await page.route('**/*', route => new URL(route.request().url()).origin === 'http://127.0.0.1:3198' ? route.continue() : route.abort());
      const requests = [];
      page.on('request', (request) => { requests.push({ url: request.url(), body: request.postData() ?? '' }); });
      await page.goto('http://127.0.0.1:3198/buyer-check/shortlist');
      const expected=[];
      const longFields = fixture !== 'short';
      for (const index of [1,2]) {
        const flat=page.getByRole('region',{name:`Flat ${index}`});
        const name=longFields ? `Flat${index}Start` + 'P'.repeat(139) + `End${index}` : `ShortPhase${index}`;
        const prefix=`https://example.org/Flat${index}Start/`;
        const url=longFields ? prefix + 'z'.repeat(235-prefix.length-5) + `/End${index}` : `https://example.org/short${index}`;
        const listing = flat.getByRole('group', { name: 'Listing says' });
        await listing.getByLabel('Registered project or phase name').fill(name);
        if (fixture === 'revision' && index === 1) {
          await listing.getByLabel('Registration number').fill('PuneRegistrationA');
          await listing.getByLabel('Promoter legal name').fill('SamplePromoterA');
        }
        const recordName=longFields ? `Record${index}Start` + 'R'.repeat(137) + `End${index}` : `ShortRecord${index}`;
        await flat.getByRole('group',{name:'Official record you found'}).getByLabel('Registered project or phase name').fill(recordName);
        await flat.getByLabel('Registry lookup').selectOption('record-found');
        const reference=longFields ? `Document${index}Start` + 'D'.repeat(155) + `End${index}` : `Document${index}`;
        await flat.getByLabel('Registry page or filing reference').fill(reference);
        await flat.getByLabel('Registry date checked').fill(new Date().toISOString().slice(0,10));
        await flat.getByLabel('Offered flat stage').selectOption(index === 1 ? 'ready' : 'building');
        await flat.getByLabel('Document coverage').selectOption(index === 1 ? 'same' : 'different');
        await flat.getByLabel('Phase document reference').fill(reference + '-Phase');
        await flat.getByLabel('Phase document date checked').fill(new Date().toISOString().slice(0,10));
        await flat.getByLabel('Station claimed in listing').fill(`Station${index}`);
        await flat.getByLabel('Operator source URL').fill(url);
        await flat.getByLabel('Station named by operator').fill(`Station${index}`);
        await flat.getByLabel('Operator name').fill(`Operator${index}`);
        await flat.getByLabel('Listing status').selectOption('operating');
        await flat.getByLabel('Operator evidence status').selectOption('planned');
        await flat.getByLabel('Operator source date').fill('2020-01-01');
        await flat.getByLabel('Date checked', { exact: true }).fill(new Date().toISOString().slice(0,10));
        const question=`Question${index}Start` + 'Q'.repeat(400) + `End${index}`;
        await flat.getByLabel('Unresolved questions').fill(question);
        expected.push(name,recordName,url,`Station${index}`,`Operator${index}`,question,reference,reference + '-Phase');
      }
      if (fixture === 'revision') {
        const first = page.getByRole('region', { name: 'Flat 1', exact: true });
        const listing = first.getByRole('group', { name: 'Listing says' });
        await first.getByLabel('Parcel survey or subdivision reference').fill('Survey 2/1');
        await first.getByLabel('Parcel planning source reference').fill('SavedParcelReference');
        await first.getByRole('button', { name: 'Save offer before revision' }).click();
        await listing.getByLabel('Registered project or phase name').fill('RevisedPhaseReference');
        await first.getByLabel('Parcel survey or subdivision reference').fill('Survey 2/2');
        await page.getByRole('table', { name: 'Flat 1 revised offer' }).getByText('Survey 2/2', { exact: true }).waitFor();
        expected.push('SavedParcelReference', 'RevisedPhaseReference', 'Survey 2/1', 'Survey 2/2', 'Flat 1 revised offer', 'Subject changed');
      }
      await page.waitForLoadState('networkidle');
      const beforePdf = requests.length;
      const file=`/workspace/scratch/shortlist-${fixture}.pdf`;
      await page.pdf({path:file,format:'A4',printBackground:true});
      const text=execFileSync('pdftotext',[fixture === 'revision' ? '-raw' : '-layout',file,'-'],{encoding:'utf8'}).replace(/\s+/g,'');
      const phaseAction = fixture === 'revision' ? 'Covers the offered phase' : 'Phase document reported';
      for (const action of ['What to check before visiting', phaseAction, 'Document scope unresolved', 'Evidence incomplete']) {
        assert.ok(text.includes(action.replace(/\s+/g, '')), `PDF omitted action: ${action}`);
      }
      for (const value of expected) assert.ok(text.includes(value.replace(/\s+/g,'')), `PDF omitted ${fixture} field ending ${value.slice(-20)}`);
      assert.equal(requests.length, beforePdf, 'PDF triggered a network request');
      for (const request of requests) for (const value of expected) assert.ok(!decodeURIComponent(request.url).includes(value) && !request.body.includes(value), 'entered value leaked in a request');
      assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
      await page.close();
    }
    console.log('A4 PDF retained long fields, shortened entries, and saved/revised offer references');
  } finally { await browser.close(); }
} finally { server.kill('SIGTERM'); }
