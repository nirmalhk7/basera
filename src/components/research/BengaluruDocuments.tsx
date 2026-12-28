'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { planningSummary, type PlanningSummary } from '@/domain/planningSummary';
import type { PlanCompilation, PlanPageEvidence } from '@/domain/planDocuments';

type OffMapDocumentRecord = { documentTitle: string; publisher: string; url: string; publishedOn?: string; page: PlanPageEvidence };

function DocumentCitations({ records }: { records: readonly OffMapDocumentRecord[] }) {
  return records.length === 0 ? <p className="mt-2">No cited pages returned in this batch. This does not establish that no plans exist.</p> : <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">{records.map(({ documentTitle, publisher, url, publishedOn, page }, index) => <li key={`${url}:${page.page}:${index}`} className="rounded border border-white/10 p-2">
        <p className="font-semibold text-slate-100">{page.title}</p><p className="mt-1">{documentTitle} · {publisher}{publishedOn ? ` · published ${publishedOn}` : ''}</p>
        <p className="mt-1">Reported stage: {page.status}{page.dateMention ? ` · date cited ${page.dateMention}` : ''} · geometry and parcel fit unverified</p>
        <a className="mt-1 inline-block text-cyan-200 underline" href={`${url.split('#')[0]}#page=${page.page}`} target="_blank" rel="noreferrer">Source PDF, page {page.page}</a>
      </li>)}</ul>;
}

function DocumentPagination({ batch, hasMore, loading, onBatch }: { batch: number; hasMore: boolean; loading: boolean; onBatch: (batch: number) => void }) {
  return <nav aria-label="BMRCL document batches" className="mt-2 flex flex-wrap items-center gap-2">
    <button type="button" disabled={loading || batch <= 1} onClick={() => onBatch(batch - 1)} className="rounded border border-white/20 px-2 py-1 disabled:opacity-40">Previous batch</button>
    <span>Batch {batch}</span>
    <button type="button" disabled={loading || !hasMore} onClick={() => onBatch(batch + 1)} className="rounded border border-white/20 px-2 py-1 disabled:opacity-40">Next batch</button>
  </nav>;
}

function DocumentResult({ result, loading, onBatch }: { result: PlanCompilation; loading: boolean; onBatch: (batch: number) => void }) {
  const records: OffMapDocumentRecord[] = result.documents.flatMap((document) => document.evidence.map((page) => ({ documentTitle: document.title, publisher: document.publisher, url: document.url, publishedOn: document.publishedOn, page })));
  const batch = result.batch ?? 1;
  const hasMore = result.hasMore ?? false;
  const showPagination = hasMore || batch > 1;
  return <div className="mt-3 text-xs text-slate-300">
      <p role="status" className="font-semibold text-amber-200">Coverage: {result.coverage} · checked {result.compiledAt}</p>
      <p className="mt-1">{result.note}</p>
      <DocumentCitations records={records} />
      {showPagination && <DocumentPagination batch={batch} hasMore={hasMore} loading={loading} onBatch={onBatch} />}
      {hasMore && <p className="mt-2">You can also use the <Link href="/city-plans/bengaluru" className="text-cyan-200 underline">Bengaluru document workspace</Link>.</p>}
    </div>;
}

async function fetchCompilation(batch: number, signal: AbortSignal): Promise<PlanCompilation> {
  const response = await fetch(`/api/plans/documents?area=Bengaluru&batch=${batch}`, { signal });
  if (!response.ok) throw new Error('Compilation failed');
  const data = await response.json() as PlanCompilation;
  if (data.coverage === 'failed') throw new Error('Compilation failed');
  return data;
}

function FailedBatch({ batch, previous, loading, onRetry }: { batch: number; previous: PlanCompilation | null; loading: boolean; onRetry: () => void }) {
  return <div role="alert" className="mt-2 text-xs text-rose-200">
    <p>Batch {batch} failed. {previous ? `Showing the last successful batch ${previous.batch ?? 1}; its citations remain available.` : 'No successful result is available.'}</p>
    <button type="button" disabled={loading} onClick={onRetry} className="mt-1 underline disabled:opacity-40">Retry batch {batch}</button>
  </div>;
}

/** City-level document context; it is never treated as a parcel match or mapped geometry. */
export function BengaluruDocuments({ onSummary }: { onSummary?: (summary: PlanningSummary) => void }) {
  const [result, setResult] = useState<PlanCompilation | null>(null);
  const [loading, setLoading] = useState(false);
  const [failedBatch, setFailedBatch] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function compile(batch: number) {
    if (loading) return;
    const request = new AbortController();
    controller.current = request;
    setLoading(true);
    setFailedBatch(null);
    const previousSummary = result ? planningSummary(result) : null;
    onSummary?.({ ...(previousSummary ?? { status: 'checking', citations: [] }), lastAttempt: { batch, status: 'checking' } });
    try {
      const data = await fetchCompilation(batch, request.signal);
      if (!request.signal.aborted) { setResult(data); onSummary?.(planningSummary(data)); }
    } catch {
      if (!request.signal.aborted) { setFailedBatch(batch); onSummary?.({ ...(previousSummary ?? { status: 'failed', citations: [] }), lastAttempt: { batch, status: 'failed' } }); }
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }

  return <section aria-labelledby="bmrcl-documents" className="border-b border-white/10 px-5 py-4">
    <h2 id="bmrcl-documents" className="text-sm font-semibold text-white">Bengaluru planning documents</h2>
    <p className="mt-1 text-xs leading-5 text-slate-400">BMRCL Phase 3 documents are city-level context. Locations and parcel fit are unverified; all records stay off the map.</p>
    <button type="button" disabled={loading} onClick={() => void compile(1)} className="mt-3 rounded border border-cyan-300/30 px-3 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-40">{loading ? 'Checking documents…' : 'Check BMRCL documents'}</button>
    {failedBatch !== null && <FailedBatch batch={failedBatch} previous={result} loading={loading} onRetry={() => void compile(failedBatch)} />}
    {result && <DocumentResult result={result} loading={loading} onBatch={compile} />}
  </section>;
}
