'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { PlanDocumentPanel } from './PlanDocumentPanel';
import { bengaluruRecords, bengaluruStatuses, type BengaluruRecord, type BengaluruStatus } from '@/domain/bengaluruPilot';

const Map = dynamic(() => import('./CityPlanMap').then((module) => module.CityPlanMap), {
  ssr: false,
  loading: () => <p role="status" className="p-4 text-sm text-slate-300">Loading map…</p>,
});

const filters = ['all', 'built', 'proposed', 'unknown'] as const;
const dateFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});
const sourceLink = 'text-cyan-200 underline underline-offset-4 hover:text-white';

function StatusSymbol({ status }: { status: BengaluruStatus }) {
  return <span aria-hidden="true" className="bengaluru-pin" data-status={status} style={{ color: bengaluruStatuses[status].color }} />;
}

function RecordDetails({ record }: { record: BengaluruRecord }) {
  const { release, point } = record;

  return (
    <section aria-labelledby="bengaluru-record-title" className="border-t border-slate-700 px-4 py-4 sm:px-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Evidence details</p>
      <div aria-live="polite" aria-atomic="true">
        <h2 id="bengaluru-record-title" className="mt-2 text-lg font-semibold">{record.title}</h2>
        <p className="mt-1 text-sm font-medium" style={{ color: bengaluruStatuses[record.status].color }}>{bengaluruStatuses[record.status].label}</p>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">{record.summary}</p>
      </div>
      <dl className="mt-4 space-y-3 text-sm leading-relaxed">
        <div>
          <dt className="font-medium text-slate-100">Official source</dt>
          <dd className="text-slate-300">
            {release ? <>
              <a className={sourceLink} href={release.href} target="_blank" rel="noreferrer">{release.title} (new tab)</a>
              <span className="block">{release.publisher}</span>
              <span>Published <time dateTime={release.publishedAt}>{dateFormat.format(new Date(release.publishedAt))}</time></span>
            </> : 'No official source or publication date available in this pilot.'}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-100">Map location</dt>
          <dd className="text-slate-300">
            {point ? <>
              Approximate pin near {point.label}. Corridor alignments are outside this pilot’s coverage.
              {' '}<a className={sourceLink} href={point.href} target="_blank" rel="noreferrer">Wikidata coordinates (new tab)</a>
            </> : 'Unmapped. No parcel geometry available.'}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function BengaluruPilot() {
  const [pdfCoverage, setPdfCoverage] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof filters)[number]>('all');
  const [selectedId, setSelectedId] = useState(bengaluruRecords[0].id);
  const records = bengaluruRecords.filter((record) => filter === 'all' || record.status === filter);
  const selected = records.find((record) => record.id === selectedId) ?? records[0];
  const hasPins = records.some((record) => record.point);

  function chooseFilter(status: (typeof filters)[number]) {
    setFilter(status);
    if (status !== 'all' && selected.status !== status) {
      const nextRecord = bengaluruRecords.find((record) => record.status === status);
      if (nextRecord) setSelectedId(nextRecord.id);
    }
  }

  return (
    <div className="mt-5 space-y-3">
      <div role="group" aria-label="Evidence status" className="flex flex-wrap gap-2">
        {filters.map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={filter === status}
            onClick={() => chooseFilter(status)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm font-medium text-slate-200 hover:border-slate-500 aria-pressed:border-cyan-300 aria-pressed:bg-cyan-950 aria-pressed:text-white"
          >
            {status !== 'all' && <StatusSymbol status={status} />}
            {status === 'all' ? 'All records' : bengaluruStatuses[status].label}
          </button>
        ))}
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]">
        <section aria-label="Bengaluru evidence map" className="relative isolate h-[340px] overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 sm:h-[480px] lg:h-[min(640px,75dvh)] lg:min-h-[480px]">
          <Map city="bengaluru" filter={filter} selectedId={selected.id} onSelect={setSelectedId} />
          {pdfCoverage && <p className="pointer-events-none absolute bottom-6 left-3 z-[500] rounded-full border border-amber-300/30 bg-slate-950/95 px-3 py-1 text-xs font-semibold text-amber-100">
            {pdfCoverage}
          </p>}
          {!hasPins && (
            <p role="status" className="pointer-events-none absolute left-3 top-3 z-[500] max-w-[calc(100%-4.25rem)] rounded-lg border border-slate-600 bg-slate-950/95 px-3 py-2 text-sm text-slate-200">
              Unknown evidence has no mappable location in this pilot.
            </p>
          )}
        </section>
        <aside aria-label="Pilot evidence" className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900/75">
          <ul aria-label="Evidence records" className="space-y-1 p-2">
            {records.map((record) => (
              <li key={record.id}>
                <button
                  type="button"
                  aria-pressed={selected.id === record.id}
                  onClick={() => setSelectedId(record.id)}
                  className="flex w-full items-start gap-2.5 rounded-xl border border-transparent px-3 py-2.5 text-left text-sm hover:bg-slate-800 aria-pressed:border-slate-600 aria-pressed:bg-slate-800"
                >
                  <span className="mt-1 inline-flex"><StatusSymbol status={record.status} /></span>
                  <span>
                    <span className="block font-medium">{record.title}</span>
                    <span className="mt-0.5 block text-xs text-slate-300">
                      {bengaluruStatuses[record.status].label} · {record.point ? record.point.label : 'Unmapped'}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <PlanDocumentPanel city="bengaluru" onCoverage={setPdfCoverage} />
          <RecordDetails record={selected} />
        </aside>
      </div>
    </div>
  );
}
