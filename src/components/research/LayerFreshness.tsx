import { useEffect, useState } from 'react';
import { observationFreshness } from '@/domain/evidenceExport';
import type { LayerId, ResearchFeature } from '@/types/research';
import type { LayerCoverageView } from './LayerCatalog';

interface LayerFreshnessProps {
  layerIds: readonly LayerId[];
  coverage: Record<string, LayerCoverageView>;
  features: readonly ResearchFeature[];
  queryFailed: boolean;
  refreshDisabled: boolean;
  onRefresh: () => void;
}

export function LayerFreshness({ layerIds, coverage, features, queryFailed, refreshDisabled, onRefresh }: LayerFreshnessProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);

  const observations = layerIds.map((id) => observationFreshness(coverage[id], features.filter((feature) => feature.layerId === id), now));
  const freshness = observations.includes('stale') ? 'stale' : observations.includes('unknown') ? 'unknown' : 'within 30 seconds';

  return <div className="px-5 pb-3">
    <p role="status" className="text-xs text-slate-300">
      {queryFailed ? 'Latest layer request failed; any displayed markers and coverage are from a previous response. ' : ''}
      Observation freshness: {freshness}. Source timestamps remain in the summary.
    </p>
    <button type="button" disabled={refreshDisabled} onClick={onRefresh} className="mt-1 text-xs text-cyan-200 underline disabled:opacity-40">Refresh selected layers</button>
  </div>;
}
