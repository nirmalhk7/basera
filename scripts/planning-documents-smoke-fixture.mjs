import { planningPdf } from '../src/__tests__/fixtures/planningPdf.ts';

const index = 'https://phase3laq.bmrc.co.in/';
const unseen = new URL('Tender%20Addendum%20F-14.pdf', index).href;
const pdf = planningPdf([
  ['Planning document cover'],
  ['Newly inserted index page'],
  ['Pune', 'Windmill Lake Bridge was approved on 12 July 2029.'],
  ['Bengaluru', 'Windmill Lake Bridge was approved on 15 July 2029.',
    'Project: Windmill Lake Bridge; Location: Hawthorn Ward; Extent: 1.2 km.'],
]);

const fetchUpstream = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url === index) {
    return Promise.resolve(new Response('<section id="downloads"><a href="Tender%20Addendum%20F-14.pdf">Unseen planning addendum</a></section>'));
  }
  if (url === unseen) return Promise.resolve(new Response(pdf));
  return fetchUpstream(input, init);
};
