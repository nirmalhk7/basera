import type { AreaSelection, LayerId, ResearchFeature, ResearchMode } from '@/types/research';
import type { LayerCoverageView } from '@/components/research/LayerCatalog';
import type { PlanningSummary } from '@/domain/planningSummary';
import { RESEARCH_LAYERS } from '@/config/researchLayers';

const FRESHNESS_MS = 30_000;
export function observationFreshness(coverage: LayerCoverageView | undefined, features: readonly ResearchFeature[], now = Date.now()): 'fresh' | 'stale' | 'unknown' {
  const values = [coverage?.generatedAt, ...features.map((feature) => feature.source.fetchedAt)];
  const times = values.map((value) => value ? Date.parse(value) : NaN);
  if (!times.length || times.some((time) => !Number.isFinite(time))) return 'unknown';
  return times.some((time) => now - time >= FRESHNESS_MS || time > now + 60_000) ? 'stale' : 'fresh';
}

/** Metadata-only export: no source text, feature attributes, or geometry is republished. */
export function evidenceExport({ area, mode, layerIds, coverage, features, planning }: { area: AreaSelection; mode: ResearchMode; layerIds: readonly LayerId[]; coverage: Record<string, LayerCoverageView>; features: readonly ResearchFeature[]; planning?: PlanningSummary }) {
  return {
    format: 'basera-source-summary-v1',
    generatedAt: new Date().toISOString(),
    scope: { area: area.displayName, boundarySource: area.source, boundaryConfidence: area.boundary?.confidence ?? 'medium', mode },
    attribution: 'OpenStreetMap data © OpenStreetMap contributors, https://www.openstreetmap.org/copyright',
    planning: planning ? { scope: 'Bengaluru city context; parcel fit unverified', ...planning } : undefined,
    limitations: 'Coverage can be incomplete. This summary is not a parcel match or survey. It excludes feature text and geometry.',
    layers: layerIds.map((id) => {
      const sources = features.filter((feature) => feature.layerId === id).map(({ source }) => ({ name: source.name, url: source.url, sourceType: source.sourceType, fetchedAt: source.fetchedAt }));
      const layerFeatures = features.filter((feature) => feature.layerId === id);
      const state = coverage[id];
      const outcome = state?.level === 'failed' || state?.level === 'unavailable' ? state.level : state?.truncated ? 'capped-partial' : state?.sourcesSucceeded?.length && layerFeatures.length === 0 ? 'successful-empty' : layerFeatures.length ? 'returned' : 'unknown';
      return { id, name: RESEARCH_LAYERS.find((layer) => layer.id === id)?.name ?? id, coverage: { level: coverage[id]?.level ?? 'unknown', outcome, freshness: observationFreshness(state, layerFeatures), truncated: coverage[id]?.truncated, generatedAt: coverage[id]?.generatedAt, sourcesChecked: coverage[id]?.sourcesChecked, sourcesSucceeded: coverage[id]?.sourcesSucceeded }, sources: Array.from(new Map(sources.map((source) => [JSON.stringify(source), source])).values()) };
    }),
  };
}
