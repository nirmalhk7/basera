import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolvePlanArea, bengaluruDocumentScope } from '@/domain/planArea.mjs';
import { extractEvidence } from '@/server/plan-documents/evidence.mjs';
import { discoverDocuments } from '@/server/plan-documents/fetch';
import { planAuthorities } from '@/server/plan-documents/registry';
import { planningPdf } from './fixtures/planningPdf';
import type { PlanCompilation } from '@/domain/planDocuments';

afterEach(() => vi.restoreAllMocks());

describe('planning authority scope', () => {
  it('matches Bengaluru aliases without extending to a similar area name', () => {
    expect(resolvePlanArea(' Bangalore, Karnataka ')).toBe('bengaluru');
    expect(resolvePlanArea('ಬೆಂಗಳೂರು')).toBe('bengaluru');
    expect(resolvePlanArea('Bangalore, Maharashtra')).toBeNull();
    expect(resolvePlanArea('Bangalore Cross, Pune')).toBeNull();
  });

  it('discovers newly listed reports, table-context amendments and image sheets from the configured index only', () => {
    const links = discoverDocuments(`
      <section id="downloads">
        <table><tr><td>Planning amendment notification 11/2030</td><td><a href="A-2030.PDF">Download</a></td></tr></table>
        <a href="Meadow%20Zoning%20Map.jpg">Meadow zoning map</a>
        <a href="Unseen.pdf">Final project report</a>
        <a href="Unseen.pdf">Download</a>
        <a href="https://example.com/Other.pdf">Unapproved mirror</a>
        <a href="/media/Other.pdf">Unapproved directory</a>
        <a href="/Another.pdf?file=1">Query-based view</a>
      </section>
      <a href="/Unrelated.pdf">Outside the index section</a>`, planAuthorities.bengaluru.indexes[0]);
    expect(links.map(({ kind, format, url }) => ({ kind, format, url }))).toEqual([
      { kind: 'amendment', format: 'pdf', url: 'https://phase3laq.bmrc.co.in/A-2030.PDF' },
      { kind: 'map-sheet', format: 'image', url: 'https://phase3laq.bmrc.co.in/Meadow%20Zoning%20Map.jpg' },
      { kind: 'project-report', format: 'pdf', url: 'https://phase3laq.bmrc.co.in/Unseen.pdf' },
    ]);
  });

  it('does not transfer neighboring city context or turn table signals into conclusions', () => {
    const result = extractEvidence([
      { number: 3, table: false, text: 'Pune\nWindmill Lake Bridge was approved on 12 July 2029.' },
      { number: 4, table: true, text: 'Bengaluru\nWindmill Lake Bridge was approved on 2 June 2029.' },
      { number: 5, table: false, text: 'Bengaluru\nWindmill Lake Bridge was not approved on 10 June 2029.' },
    ], { scope: bengaluruDocumentScope, citySpecific: true, keepSnippets: true });
    expect(result.ambiguous).toBe(true);
    expect(result.evidence.map(({ page, status }) => [page, status])).toEqual([[4, 'unknown'], [5, 'unknown']]);
    expect(result.evidence[0].snippet).toBe('Windmill Lake Bridge was approved on 2 June 2029.');
    expect(result.evidence.every((item) => !('geometry' in item))).toBe(true);
  });
});

describe('GET /api/plans/documents', () => {
  it('compiles a newly listed mixed-city PDF, keeps citations after shifted pages, and fingerprints revisions', async () => {
    const indexUrl = planAuthorities.bengaluru.indexes[0].url;
    const pdfUrl = new URL('QX-2030.PDF', indexUrl).href;
    const duplicateUrl = new URL('Duplicate.PDF', indexUrl).href;
    const noTextUrl = new URL('Unlabelled.PDF', indexUrl).href;
    const badUrl = new URL('Broken.PDF', indexUrl).href;
    const index = `<section id="downloads">
      <a href="QX-2030.PDF">New infrastructure project report</a>
      <a href="Duplicate.PDF">Copy of project report</a>
      <a href="Unlabelled.PDF">Image-only appendix</a>
      <a href="Broken.PDF">Government notice</a>
    </section>`;
    const cityPages = [
      ['Pune', 'Windmill Lake Bridge was approved on 12 July 2029.'],
      ['Bengaluru', 'Windmill Lake Bridge was approved on 15 July 2029.',
        'Project: Windmill Lake Bridge; Location: Hawthorn Ward; Extent: 1.2 km.'],
    ];
    let bytes = planningPdf([['Unrelated cover'], ['Source index'], ...cityPages]);
    const fetchSource = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (input === indexUrl) return new Response(index);
      if (input === pdfUrl || input === duplicateUrl) return new Response(bytes);
      if (input === noTextUrl) return new Response(planningPdf([[]]));
      if (input === badUrl) return new Response(null, { status: 503 });
      throw new Error('Unexpected official URL in fixture');
    });
    const usesRealTime = Date.now;
    const clock = vi.spyOn(Date, 'now');
    const { GET } = await import('@/app/api/plans/documents/route');
    const req = (area: string) => new Request(`http://localhost/api/plans/documents?area=${encodeURIComponent(area)}`);
    const unknown: PlanCompilation = await (await GET(req('Shimla'))).json();
    expect(unknown).toMatchObject({ coverage: 'unsupported', documents: [] });
    expect(fetchSource).not.toHaveBeenCalled();

    const firstResponse = await GET(req('Bangalore'));
    expect(firstResponse.headers.get('Cache-Control')).toBe('private, no-store');
    const first: PlanCompilation = await firstResponse.json();
    expect(first).toMatchObject({ coverage: 'partial', indexChecked: true });
    const record = first.documents.find(({ url }) => url === pdfUrl);
    expect(record).toMatchObject({ alternateUrls: [duplicateUrl], outcome: 'extracted', totalPages: 4 });
    expect(record?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(record?.evidence).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: 'approved', page: 4, dateMention: '2029-07-15' }),
      expect.objectContaining({ work: 'Windmill Lake Bridge', page: 4, locations: ['Hawthorn Ward'], extent: ['1.2 km'] }),
    ]));
    expect(record?.evidence.every((item) => item.page === 4 && !item.snippet)).toBe(true);
    expect(first.documents.find(({ url }) => url === noTextUrl)).toMatchObject({ format: 'pdf-needs-ocr', outcome: 'unsupported' });
    expect(first.documents.find(({ url }) => url === badUrl)).toMatchObject({ outcome: 'failed' });

    bytes = planningPdf([['New cover'], ['Additional preface'], ['Source index'], ...cityPages]);
    expect((await (await GET(req('Bengaluru'))).json()).compiledAt).toBe(first.compiledAt);
    clock.mockImplementation(() => usesRealTime() + 16 * 60_000);
    const second: PlanCompilation = await (await GET(req('Bengaluru'))).json();
    const revised = second.documents.find(({ url }) => url === pdfUrl);
    expect(revised).toMatchObject({ previousSha256: record?.sha256, totalPages: 5 });
    expect(revised?.sha256).not.toBe(record?.sha256);
    expect(revised?.evidence.find(({ status }) => status === 'approved')?.page).toBe(5);
  }, 30_000);

  it('paginates newly appended generic links without downloading the earlier batch', async () => {
    vi.resetModules();
    const indexUrl = planAuthorities.bengaluru.indexes[0].url;
    const newUrl = new URL('New-appendix.PDF', indexUrl).href;
    const firstBatch = Array.from({ length: 8 }, (_, index) => `<a href="Sheet-${index}.PDF">Appendix</a>`).join('');
    const bytes = planningPdf([['Bengaluru', 'Marigold Park was completed on 10 May 2030.']]);
    const fetchSource = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (input === indexUrl) {
        return new Response(`<section id="downloads">${firstBatch}<a href="New-appendix.PDF">Appendix</a></section>`);
      }
      if (input === newUrl) return new Response(bytes);
      throw new Error('Only the requested batch may be fetched');
    });
    const { GET } = await import('@/app/api/plans/documents/route');
    const response = await GET(new Request('http://localhost/api/plans/documents?area=Bengaluru&batch=2'));
    expect(await response.json()).toMatchObject({
      batch: 2, discoveredCount: 9, hasMore: false,
      documents: [{ url: newUrl, evidence: [{ work: 'Marigold Park', status: 'completed', page: 1 }] }],
    });
    expect(fetchSource.mock.calls.map(([url]) => url)).toEqual([indexUrl, newUrl]);
    expect((await GET(new Request('http://localhost/api/plans/documents?area=Bengaluru&batch=9'))).status).toBe(400);
  });
});
