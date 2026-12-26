'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { planCities, resolvePlanArea, type PlanCityKey } from '@/domain/planArea.mjs';
import { FileText, Layers, MapPinOff, ScanLine } from 'lucide-react';
import type { DocumentFormat, MilestoneStatus, PlanCompilation, PlanningDocument } from '@/domain/planDocuments';

const coverageLabels: Record<PlanCompilation['coverage'], string> = {
  partial: 'Partial coverage', unsupported: 'Coverage unknown', failed: 'Source check failed', unknown: 'Evidence unknown',
};

function coverageSummary(coverage: PlanCompilation['coverage']): string {
  return coverage === 'partial' ? 'PDF evidence · unmapped' : coverageLabels[coverage];
}

const outcomeLabels: Record<PlanningDocument['outcome'], string> = {
  extracted: 'Pages matched', unknown: 'Evidence unknown', unsupported: 'Needs review', failed: 'Source failed',
};

const stageLabels: Record<MilestoneStatus, string> = {
  proposed: 'Proposal', consultation: 'Consultation', approved: 'Approval reported', tendered: 'Tender reported',
  construction: 'Construction reported', completed: 'Completion reported', cancelled: 'Cancellation reported', unknown: 'Stage unknown',
};

const formatLabels: Record<DocumentFormat, string> = {
  'text-pdf': 'Text PDF', 'pdf-needs-ocr': 'OCR needed', 'vector-sheet': 'Vector drawing', 'raster-sheet': 'Raster drawing',
  'mixed-sheet': 'Mixed drawing', 'pdf-sheet-unclassified': 'Sheet format unverified', 'image-sheet': 'Image sheet', unknown: 'Format unknown',
};

const linkClass = 'shrink-0 text-xs font-semibold text-cyan-200 underline underline-offset-4 hover:text-white';

function isCompilation(value: unknown): value is PlanCompilation {
  if (!value || typeof value !== 'object') return false;
  const data = value as Record<string, unknown>;
  if (!['partial', 'unsupported', 'failed', 'unknown'].includes(String(data.coverage)) ||
      typeof data.note !== 'string' || !Array.isArray(data.documents) ||
      (data.batch !== undefined && (!Number.isInteger(data.batch) || Number(data.batch) < 1)) ||
      (data.hasMore !== undefined && typeof data.hasMore !== 'boolean') ||
      (data.discoveredCount !== undefined && typeof data.discoveredCount !== 'number') ||
      (data.indexChecked !== undefined && typeof data.indexChecked !== 'boolean')) return false;
  return data.documents.every((document: unknown) => {
    if (!document || typeof document !== 'object') return false;
    const item = document as Record<string, unknown>;
    if (typeof item.url !== 'string' || typeof item.title !== 'string' || typeof item.publisher !== 'string' ||
        typeof item.outcome !== 'string' || !Object.hasOwn(outcomeLabels, item.outcome) ||
        typeof item.format !== 'string' || !Object.hasOwn(formatLabels, item.format) || !Array.isArray(item.evidence) ||
        (item.alternateUrls !== undefined && (!Array.isArray(item.alternateUrls) || !item.alternateUrls.every((url: unknown) => typeof url === 'string'))) ||
        ['note', 'publishedOn', 'sha256', 'previousSha256', 'indexUrl'].some(key => item[key] !== undefined && typeof item[key] !== 'string') ||
        ['totalPages', 'inspectedPages'].some(key => item[key] !== undefined && typeof item[key] !== 'number')) return false;
    try { new URL(item.url); } catch { return false; }
    return item.evidence.every((entry: unknown) => {
      if (!entry || typeof entry !== 'object') return false;
      const evidence = entry as Record<string, unknown>;
      return Number.isInteger(evidence.page) && typeof evidence.title === 'string' &&
        typeof evidence.status === 'string' && Object.hasOwn(stageLabels, evidence.status) &&
        (evidence.dateMention === undefined || typeof evidence.dateMention === 'string') &&
        (evidence.sheetFormat === undefined || (typeof evidence.sheetFormat === 'string' && Object.hasOwn(formatLabels, evidence.sheetFormat))) &&
        ['locations', 'extent', 'references'].every(key => Array.isArray(evidence[key]) && (evidence[key] as unknown[]).every(part => typeof part === 'string'));
    });
  });
}

function pageLink(url: string, page: number) {
  const location = new URL(url);
  location.hash = `page=${page}`;
  return location.href;
}

function DocumentCard({ document }: { document: PlanningDocument }) {
  return (
    <details className="group rounded-xl border border-slate-700 bg-slate-950/55">
      <summary className="flex cursor-pointer list-none items-start gap-2.5 rounded-xl p-3 text-sm focus-visible:outline-2 focus-visible:outline-cyan-300 [&::-webkit-details-marker]:hidden">
        <FileText aria-hidden="true" size={17} className="mt-0.5 shrink-0 text-cyan-300" />
        <span className="min-w-0 flex-1 break-words">
          <span className="block font-medium">{document.title}</span>
          <span className="mt-1 block text-xs text-slate-400">{outcomeLabels[document.outcome]} · {formatLabels[document.format]}</span>
        </span>
        <span aria-hidden="true" className="text-slate-400 group-open:rotate-45">+</span>
      </summary>
      <div className="space-y-3 border-t border-slate-800 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-300">{document.publisher}</p>
          <a className={linkClass} href={document.url} target="_blank" rel="noreferrer">Source document</a>
        </div>
        {document.publishedOn && <p className="text-xs text-slate-300">Published <time>{document.publishedOn}</time></p>}
        {document.note && <p className="text-xs text-slate-300">{document.note}</p>}
        {!!document.evidence.length && <ul aria-label="Cited pages" className="space-y-2">
          {document.evidence.map((evidence, index) => (
            <li key={`${evidence.page}-${index}`} className="rounded-lg border border-slate-800 bg-slate-900 p-2.5">
              <div className="flex items-start justify-between gap-3">
                <p className="break-words text-sm font-medium">{evidence.title}</p>
                <a className={linkClass} href={pageLink(document.url, evidence.page)} target="_blank" rel="noreferrer">PDF p. {evidence.page}</a>
              </div>
              <p className="mt-1 text-xs text-amber-200">
                {stageLabels[evidence.status]}{evidence.dateMention ? ` · Date cited ${evidence.dateMention}` : ''}
              </p>
              {evidence.locations.length > 0 && <p className="mt-1 break-words text-xs text-slate-300">Places cited · {evidence.locations.join(' · ')}</p>}
              {evidence.extent.length > 0 && <p className="mt-1 text-xs text-slate-300">Measures cited · {evidence.extent.join(' · ')}</p>}
              {evidence.references.length > 0 && <p className="mt-1 break-words text-xs text-slate-300">References · {evidence.references.join(' · ')}</p>}
              <p className="mt-1 text-xs text-slate-400">
                {evidence.sheetFormat ? `${formatLabels[evidence.sheetFormat]} · ` : ''}
                {evidence.table ? 'Possible table · ' : ''}Geometry unverified
              </p>
            </li>
          ))}
        </ul>}
        {document.sha256 && <details className="text-xs text-slate-400">
          <summary className="cursor-pointer">File provenance</summary>
          {document.indexUrl && <p className="mt-1"><a className={linkClass} href={document.indexUrl} target="_blank" rel="noreferrer">Authority index</a></p>}
          {document.totalPages !== undefined && <p className="mt-1">Inspected {document.inspectedPages} of {document.totalPages} PDF pages</p>}
          <p className="mt-1 break-all font-mono">SHA-256 {document.sha256}</p>
          {document.previousSha256 && <p className="mt-1 break-all font-mono">Previous SHA-256 {document.previousSha256}</p>}
          {document.alternateUrls?.map((url) => <p className="mt-1 break-all" key={url}><a className={linkClass} href={url} target="_blank" rel="noreferrer">Duplicate source</a></p>)}
        </details>}
      </div>
    </details>
  );
}

export function PlanDocumentPanel({ city, onCoverage }: { city: PlanCityKey; onCoverage: (coverage: string | null) => void }) {
  const [area, setArea] = useState<string>(planCities[city].name);
  const resolvedCity = resolvePlanArea(area);
  const otherCity = resolvedCity && resolvedCity !== city ? resolvedCity : null;
  const [submittedArea, setSubmittedArea] = useState('');
  const [result, setResult] = useState<PlanCompilation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!otherCity) void compile(1);
  }

  async function compile(batch: number, preserveBatch = false) {
    if (loading || !area.trim()) return;
    setLoading(true);
    setSubmittedArea(area.trim());
    setError(false);
    const keepPrevious = !!result && (preserveBatch || area.trim() === submittedArea);
    if (!keepPrevious) setResult(null);
    onCoverage('Checking planning documents');
    try {
      const params = new URLSearchParams({ area: area.trim(), batch: String(batch) });
      const response = await fetch(`/api/plans/documents?${params}`, {
        signal: AbortSignal.timeout(28_000),
      });
      if (!response.ok) throw new Error('Compilation unavailable');
      const compilation: unknown = await response.json();
      if (!isCompilation(compilation)) throw new Error('Invalid compilation');
      if (preserveBatch && compilation.coverage === 'failed' && compilation.documents.length === 0) {
        throw new Error('Requested batch unavailable');
      }
      setResult(compilation);
      onCoverage(coverageSummary(compilation.coverage));
    } catch {
      setError(true);
      onCoverage(keepPrevious && result ? coverageSummary(result.coverage) : coverageLabels.failed);
    } finally {
      setLoading(false);
    }
  }

  const extracted = result?.documents.filter(({ outcome }) => outcome === 'extracted').length ?? 0;
  return (
    <section aria-labelledby="planning-document-title" className="border-t border-slate-700 p-3 sm:p-4">
      <h2 id="planning-document-title" className="flex items-center gap-2 text-sm font-semibold">
        <Layers size={17} className="text-cyan-300" aria-hidden="true" /> Planning documents
      </h2>
      <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-32 flex-1 text-xs text-slate-300">
          Area
          <input className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white focus-visible:outline-2 focus-visible:outline-cyan-300"
            value={area} onChange={(event) => setArea(event.target.value)} maxLength={100} required disabled={loading} />
        </label>
        {otherCity ? (
          <Link href={`/city-plans/${otherCity}`} className="rounded-lg bg-cyan-300 px-2.5 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-200">
            Open {planCities[otherCity].name} map
          </Link>
        ) : <button type="submit" disabled={loading || !area.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-300 px-2.5 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-200 disabled:opacity-50">
          <ScanLine size={16} aria-hidden="true" /> Compile PDFs
        </button>}
      </form>
      {loading && <p role="status" className="mt-3 text-sm text-cyan-200">Checking the official index and reading PDFs…</p>}
      {error && <p role="alert" className="mt-3 text-sm text-rose-200">Planning documents could not be checked. Try again.</p>}
      {result && <>
        <p role="status" className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-300/10 px-2.5 py-1 text-xs text-amber-100">
          <MapPinOff size={14} aria-hidden="true" /> {coverageLabels[result.coverage]}
        </p>
        <p className="mt-2 text-xs text-slate-300">{result.note}</p>
        {result.documents.length > 0 && <>
          <ol aria-label="Compilation progress" className="my-3 grid grid-cols-3 gap-1.5 text-xs">
            <li className="rounded-lg border border-slate-700 p-2"><strong className="block text-sm text-cyan-200">{result.indexChecked ? 'Checked' : 'Incomplete'}</strong> Index</li>
            <li className="rounded-lg border border-slate-700 p-2"><strong className="block text-sm text-cyan-200">{result.discoveredCount}</strong> Indexed</li>
            <li className="rounded-lg border border-slate-700 p-2"><strong className="block text-sm text-cyan-200">{extracted}</strong> With citations</li>
          </ol>
          <div className="max-h-[26rem] space-y-2 overflow-y-auto overscroll-contain rounded-xl px-0.5 py-1">
            {result.documents.map((document) => <DocumentCard key={document.url} document={document} />)}
          </div>
        </>}
        {result.batch && (result.batch > 1 || result.hasMore) && (
          <nav aria-label="Document batches" className="mt-3 flex items-center justify-between gap-1 text-xs text-slate-300">
            <button type="button" disabled={loading || result.batch === 1 || area.trim() !== submittedArea} onClick={() => void compile((result.batch ?? 1) - 1, true)}
              className="rounded-md border border-slate-700 px-2 py-1.5 hover:bg-slate-800 disabled:opacity-35">Previous batch</button>
            <span>Batch {result.batch}</span>
            <button type="button" disabled={loading || !result.hasMore || area.trim() !== submittedArea} onClick={() => void compile((result.batch ?? 1) + 1, true)}
              className="rounded-md border border-slate-700 px-2 py-1.5 hover:bg-slate-800 disabled:opacity-35">Next batch</button>
          </nav>
        )}
      </>}
    </section>
  );
}
