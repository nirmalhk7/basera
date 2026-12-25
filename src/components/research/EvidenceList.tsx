'use client';

import { useState } from 'react';
import { canMapFeature } from '@/domain/neighborhoodEvidence';
import type { ResearchFeature } from '@/types/research';

interface EvidenceListProps {
  features: readonly ResearchFeature[];
  selectedFeature: ResearchFeature | null;
  onSelect: (feature: ResearchFeature) => void;
}

/** Browse only records already returned for the selected layers and stage. */
export function EvidenceList({ features, selectedFeature, onSelect }: EvidenceListProps) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase();
  const matches = features.filter((feature) =>
    [feature.title, feature.layerId.replaceAll('_', ' '), feature.source.name]
      .some((value) => value.toLocaleLowerCase().includes(term))
  );

  if (!features.length) return null;

  return (
    <section aria-labelledby="returned-evidence-title" className="border-b border-white/10 px-5 py-4">
      <h2 id="returned-evidence-title" className="text-sm font-semibold text-white">Returned evidence</h2>
      <p className="mt-1 text-xs leading-5 text-slate-400">Browse the records returned for the selected layers. Coverage may be incomplete; check each layer’s status.</p>
      <label htmlFor="evidence-filter" className="mt-3 block text-xs font-medium text-slate-300">Filter returned records</label>
      <input id="evidence-filter" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, layer or source" className="mt-1 w-full rounded-md border border-white/15 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500" />
      <p role="status" className="mt-2 text-xs text-slate-400">{matches.length} of {features.length} returned records</p>
      {matches.length ? (
        <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
          {matches.map((feature) => (
            <li key={`${feature.layerId}:${feature.id}`}>
              <button type="button" aria-pressed={selectedFeature?.id === feature.id && selectedFeature.layerId === feature.layerId} onClick={() => onSelect(feature)} className="w-full rounded-md border border-white/10 px-3 py-2 text-left text-xs hover:bg-white/5 aria-pressed:border-cyan-300/50 aria-pressed:bg-cyan-300/10">
                <span className="block font-semibold text-slate-100">{feature.title}</span>
                <span className="mt-1 block text-slate-400">{feature.layerId.replaceAll('_', ' ')} · {feature.source.name} · {canMapFeature(feature) ? 'On map' : 'Off map'}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-xs text-slate-400">No returned records match this filter.</p>}
    </section>
  );
}
