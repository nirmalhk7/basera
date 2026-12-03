import { createHash } from 'node:crypto';
import { getPlanDocumentScope, planCities, resolvePlanArea, type PlanCityKey } from '@/domain/planArea.mjs';
import type { PlanCompilation, PlanningDocument } from '@/domain/planDocuments';
import { TtlCache } from '@/server/ttl-cache';
import { inspectPlanningPdf } from '../../../scripts/planning-pdf-worker.mjs';
import { discoverDocuments, DocumentTooLarge, fetchDocumentBytes, INDEX_LIMIT, PDF_LIMIT, UnexpectedDocument } from './fetch';
import { planAuthorities, type DocumentSource } from './registry';

const cache = new TtlCache<string, PlanCompilation>(8);
const versions = new Map<string, { sha256: string; previousSha256?: string; expiresAt: number }>();
const VERSION_TTL = 24 * 60 * 60 * 1_000;
const DOCUMENT_LIMIT = 8;
export const MAX_DOCUMENT_BATCH = 8;
let compiling = false;

class CompilationBusy extends Error {}

function recordVersion(url: string, sha256: string): string | undefined {
  const now = Date.now();
  for (const [key, value] of versions) {
    if (value.expiresAt <= now) versions.delete(key);
  }
  const previous = versions.get(url);
  const previousSha256 = previous?.sha256 === sha256 ? previous.previousSha256 : previous?.sha256;
  versions.delete(url);
  if (versions.size === 64) {
    const oldest = versions.keys().next();
    if (!oldest.done) versions.delete(oldest.value);
  }
  versions.set(url, { sha256, previousSha256, expiresAt: now + VERSION_TTL });
  return previousSha256;
}

async function inspectDocument(source: DocumentSource, city: PlanCityKey, signal: AbortSignal): Promise<PlanningDocument> {
  const { url, title, publisher, kind, indexUrl } = source;
  const record = { url, title, publisher, kind, indexUrl };
  if (source.format === 'image') {
    return { ...record, format: 'image-sheet', outcome: 'unsupported', evidence: [],
      note: 'Image link discovered. Sheet contents and alignment require review.' };
  }

  let sha256: string | undefined;
  let previousSha256: string | undefined;
  try {
    const bytes = await fetchDocumentBytes(url, PDF_LIMIT, signal);
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') throw new UnexpectedDocument();
    sha256 = createHash('sha256').update(bytes).digest('hex');
    previousSha256 = recordVersion(url, sha256);
    const result = await inspectPlanningPdf(bytes, {
      scope: getPlanDocumentScope(city), citySpecific: source.citySpecific, keepSnippets: false, pageLimit: 16,
    }, signal);
    const common = {
      ...record, kind: kind === 'other' ? result.detectedKind : kind, publishedOn: result.publishedOn,
      sha256, previousSha256, totalPages: result.totalPages, inspectedPages: result.inspectedPages,
    };
    if (!result.hasText) {
      return { ...common, outcome: 'unsupported', format: 'pdf-needs-ocr', evidence: [],
        note: 'No usable text in inspected pages. OCR or manual review is required.' };
    }
    if (!result.evidence.length) {
      return { ...common, outcome: 'unknown', format: 'text-pdf', evidence: [],
        note: result.ambiguous ? 'The city context could not be established for the candidate evidence.'
          : result.hasRegionalScript ? 'Recognized regional-script text without a supported evidence match.'
          : 'No planning evidence could be verified in the inspected text.' };
    }
    return { ...common, outcome: 'extracted', format: 'text-pdf', evidence: result.evidence,
      note: result.textCapped ? 'Text inspection reached the extraction limit on at least one page.'
        : result.ambiguous ? 'Some text was excluded because its city context was uncertain.'
        : result.hasRegionalScript ? 'Some regional-script text may require manual review.' : undefined };
  } catch (error) {
    const unsupported = error instanceof DocumentTooLarge || error instanceof UnexpectedDocument;
    return { ...record, sha256, previousSha256, outcome: unsupported ? 'unsupported' : 'failed', format: 'unknown', evidence: [],
      note: error instanceof DocumentTooLarge ? 'PDF exceeds the 4 MiB download limit.'
        : error instanceof UnexpectedDocument ? 'Source did not return a PDF.'
        : 'The source could not be fetched or inspected within this run.' };
  }
}

function deduplicateDocuments(documents: PlanningDocument[]): PlanningDocument[] {
  const unique = new Map<string, PlanningDocument>();
  for (const document of documents) {
    const key = document.sha256 ?? document.url;
    const known = unique.get(key);
    if (!known) unique.set(key, document);
    else {
      const [primary, alias] = document.outcome === 'extracted' && known.outcome !== 'extracted'
        ? [document, known] : [known, document];
      unique.set(key, { ...primary, alternateUrls: [...(known.alternateUrls ?? []), alias.url] });
    }
  }
  return [...unique.values()];
}

async function compileArea(key: PlanCityKey, batch: number): Promise<PlanCompilation> {
  const registry = planAuthorities[key];
  const signal = AbortSignal.timeout(24_000);
  const discovered = new Map<string, DocumentSource>();
  let indexChecked = true;
  for (const index of registry.indexes) {
    try {
      const html = new TextDecoder().decode(await fetchDocumentBytes(index.url, INDEX_LIMIT, signal, index.indexTimeoutMs));
      for (const source of discoverDocuments(html, index)) discovered.set(source.url, source);
    } catch {
      indexChecked = false;
    }
  }

  const start = (batch - 1) * DOCUMENT_LIMIT;
  const sources = [...discovered.values()].slice(start, start + DOCUMENT_LIMIT);
  const processed: PlanningDocument[] = [];
  // Cache callers share one bounded compilation. At most two PDF workers run at once.
  for (let index = 0; index < sources.length; index += 2) {
    processed.push(...await Promise.all(sources.slice(index, index + 2).map((source) => inspectDocument(source, key, signal))));
  }
  const documents = deduplicateDocuments(processed);
  return {
    area: planCities[key].name,
    coverage: documents.some(({ outcome }) => outcome === 'extracted') ? 'partial'
      : !indexChecked || documents.some(({ outcome }) => outcome === 'failed') ? 'failed' : 'unknown',
    compiledAt: new Date().toISOString(),
    indexChecked,
    batch,
    discoveredCount: discovered.size,
    hasMore: batch < MAX_DOCUMENT_BATCH && start + DOCUMENT_LIMIT < discovered.size,
    documents,
    note: `${planCities[key].collection}. PDF evidence has unverified geometry.`,
  };
}

export async function compilePlanDocuments(input: string, batch: number): Promise<PlanCompilation> {
  const key = resolvePlanArea(input);
  if (!key) {
    return { area: null, coverage: 'unsupported', compiledAt: new Date().toISOString(), indexChecked: false, documents: [],
      note: 'Coverage unknown for this area. Choose Bengaluru, Delhi, Mumbai, or Hyderabad.' };
  }
  try {
    return await cache.getOrLoad(`${key}:${batch}`, async () => {
      if (compiling) throw new CompilationBusy();
      compiling = true;
      try {
        return await compileArea(key, batch);
      } finally {
        compiling = false;
      }
    }, ({ coverage }) => coverage === 'partial' ? 15 * 60 * 1_000 : 60_000);
  } catch (error) {
    if (!(error instanceof CompilationBusy)) throw error;
    return { area: planCities[key].name, coverage: 'failed', compiledAt: new Date().toISOString(), indexChecked: false,
      batch, documents: [], note: 'Another document batch is compiling. Try this batch again shortly.' };
  }
}
