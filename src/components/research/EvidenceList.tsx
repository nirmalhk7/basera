'use client';

import { useState } from 'react';
import { RESEARCH_LAYERS } from '@/config/researchLayers';
import { canMapFeature } from '@/domain/neighborhoodEvidence';
import type { LayerId, ResearchFeature } from '@/types/research';

interface EvidenceListProps {
  features: readonly ResearchFeature[];
  layerIds?: readonly LayerId[];
  coverage?: Record<string, { level: string; message?: string }>;
  selectedFeature: ResearchFeature | null;
  onSelect: (feature: ResearchFeature) => void;
}

export function evidenceRowId(feature: ResearchFeature): string {
  return `evidence-row-${encodeURIComponent(feature.layerId)}-${encodeURIComponent(feature.id)}`;
}

function layerName(feature: ResearchFeature): string {
  return RESEARCH_LAYERS.find((layer) => layer.id === feature.layerId)?.name ?? feature.layerId;
}

/** Browse only records already returned for the selected layers and stage. */
export function EvidenceList({ features, layerIds = [], coverage = {}, selectedFeature, onSelect }: EvidenceListProps) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase();
  const matches = features.filter((feature) =>
    [feature.title, layerName(feature), feature.layerId.replaceAll('_', ' '), feature.source.name]
      .some((value) => value.toLocaleLowerCase().includes(term))
  );

  if (!features.length && !layerIds.length) return null;

  return (
    <section aria-labelledby="returned-evidence-title" className="border-b border-white/10 px-5 py-4">
      <h2 id="returned-evidence-title" className="text-sm font-semibold text-white">Returned evidence</h2>
      <p className="mt-1 text-xs leading-5 text-slate-400">Browse the layer features returned for the selected layers. Coverage may be incomplete; check each layer’s status.</p>
      {layerIds.length > 0 && <ul aria-label="Selected layer coverage" className="mt-2 space-y-1">{layerIds.map((id) => <li key={id} className="text-xs text-slate-300"><span className="font-semibold">{RESEARCH_LAYERS.find((layer) => layer.id === id)?.name ?? id}</span>: {coverage[id]?.level ?? 'pending'}{coverage[id]?.message ? ` · ${coverage[id].message}` : ''}</li>)}</ul>}
      {features.length === 0 && <p className="mt-2 text-xs text-slate-400">No layer features to display; see coverage above.</p>}
      {features.length > 0 && <><label htmlFor="evidence-filter" className="mt-3 block text-xs font-medium text-slate-300">Filter returned layer features</label>
      <input id="evidence-filter" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, layer or source" className="mt-1 w-full rounded-md border border-white/15 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500" />
      <p role="status" className="mt-2 text-xs text-slate-400">{matches.length} of {features.length} returned layer features</p>
      {matches.length ? (
        <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
          {matches.map((feature) => (
            <li key={`${feature.layerId}:${feature.id}`}>
              <button id={evidenceRowId(feature)} type="button" aria-pressed={selectedFeature?.id === feature.id && selectedFeature.layerId === feature.layerId} onClick={() => onSelect(feature)} className="w-full rounded-md border border-white/10 px-3 py-2 text-left text-xs hover:bg-white/5 aria-pressed:border-cyan-300/50 aria-pressed:bg-cyan-300/10">
                <span className="block font-semibold text-slate-100">{feature.title}</span>
                <span className="mt-1 block text-slate-400">{layerName(feature)} · {feature.source.name} · {canMapFeature(feature) ? 'On map' : 'Off map'} · {feature.confidence.geography}{feature.containment === 'intersects' ? ' · intersects boundary' : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-xs text-slate-400">No returned layer features match this filter.</p>}</>}
    </section>
  );
}
