import { planningPdf } from '../src/__tests__/fixtures/planningPdf.ts';
import { planCities } from '../src/domain/planArea.mjs';

const indexes = {
  bengaluru: ['https://phase3laq.bmrc.co.in/', '/Tender%20Addendum%20F-14.pdf',
    '<section id="downloads"><a href="%URL%">Unseen planning addendum</a></section>', 'Pune'],
  delhi: ['https://delhiplanning.delhi.gov.in/planning/write-volume-i', '/sites/default/files/Planning/generic_multiple_files/new-transport.pdf',
    '<a class="tab-view" title="Unseen transport report" href="%URL%">View</a>', 'Mumbai'],
  mumbai: ['https://www.mumbaiport.gov.in/show_content.php?lang=1&level=1&ls_id=157&lid=138', '/WriteReadData/RTF1984/new-jetty.pdf',
    '<div id="dvContents2"><div class="cms-content"><a href="%URL%">Unseen jetty report</a></div></div>', 'Hyderabad'],
  hyderabad: ['https://www.hmda.gov.in/revised-development-plan/', '/wp-content/uploads/2026/12/new-plan.pdf',
    '<table><tbody><tr><td>Unseen revised development plan | <a href="%URL%">PDF DOWNLOAD</a></td></tr></tbody></table>', 'Delhi'],
};

const key = process.env.PLAN_SMOKE_CITY;
const [index, path, markup, competingCity] = indexes[key];
const unseen = new URL(path, index).href;
const pdf = planningPdf([
  ['Planning document cover'],
  ['Newly inserted index page'],
  [competingCity, 'Windmill Lake Bridge was approved on 12 July 2029.'],
  [planCities[key].name, 'Windmill Lake Bridge was approved on 15 July 2029.',
    'Project: Windmill Lake Bridge; Location: Hawthorn Ward; Extent: 1.2 km.'],
]);

const fetchUpstream = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url === index) {
    const response = process.env.PLAN_SMOKE_MODE === 'outage'
      ? new Response(null, { status: 503 })
      : new Response(markup.replace('%URL%', path));
    return Promise.resolve(response);
  }
  if (url === unseen) return Promise.resolve(new Response(pdf));
  if (Object.values(indexes).some(([source]) => new URL(source).origin === new URL(url).origin)) {
    return Promise.reject(new Error('Unexpected planning source in fixture'));
  }
  return fetchUpstream(input, init);
};
