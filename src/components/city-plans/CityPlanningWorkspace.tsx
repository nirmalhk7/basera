'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { planCities, type PlanCityKey } from '@/domain/planArea.mjs';
import { PlanDocumentPanel } from './PlanDocumentPanel';

const Map = dynamic(() => import('./CityPlanMap').then((module) => module.CityPlanMap), {
  ssr: false,
  loading: () => <p role="status" className="p-4 text-sm text-slate-300">Loading map…</p>,
});

export function CityPlanningWorkspace({ city }: { city: Exclude<PlanCityKey, 'bengaluru'> }) {
  const [coverage, setCoverage] = useState<string | null>(null);

  return (
    <div className="mt-5 grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]">
      <section aria-label={`${planCities[city].name} evidence map`} className="relative isolate h-[340px] overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 sm:h-[480px] lg:h-[min(640px,75dvh)] lg:min-h-[480px]">
        <Map city={city} />
        {coverage && <p className="pointer-events-none absolute bottom-6 left-3 z-[500] rounded-full border border-amber-300/30 bg-slate-950/95 px-3 py-1 text-xs font-semibold text-amber-100">
          {coverage}
        </p>}
      </section>
      <aside aria-label="City evidence" className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900/75">
        <PlanDocumentPanel city={city} onCoverage={setCoverage} />
      </aside>
    </div>
  );
}
