import type { AreaSelection, LayerId, ResearchFeature, ResearchMode } from '@/types/research';
import type { LayerCoverageView } from '@/components/research/LayerCatalog';
import { RESEARCH_LAYERS } from '@/config/researchLayers';

/** Metadata-only export: no source text, feature attributes, or geometry is republished. */
export function evidenceExport(area: AreaSelection, mode: ResearchMode, layerIds: readonly LayerId[], coverage: Record<string, LayerCoverageView>, features: readonly ResearchFeature[]) {
  return {
    format: 'basera-source-summary-v1',
    generatedAt: new Date().toISOString(),
    scope: { area: area.displayName, boundarySource: area.source, boundaryConfidence: area.boundary?.confidence ?? 'medium', mode },
    attribution: 'OpenStreetMap data © OpenStreetMap contributors, https://www.openstreetmap.org/copyright',
    limitations: 'Coverage can be incomplete. This summary is not a parcel match or survey. It excludes feature text and geometry.',
    layers: layerIds.map((id) => {
      const sources = features.filter((feature) => feature.layerId === id).map(({ source }) => ({ name: source.name, url: source.url, sourceType: source.sourceType, fetchedAt: source.fetchedAt }));
      return { id, name: RESEARCH_LAYERS.find((layer) => layer.id === id)?.name ?? id, coverage: { level: coverage[id]?.level ?? 'unknown', truncated: coverage[id]?.truncated, generatedAt: coverage[id]?.generatedAt, sourcesChecked: coverage[id]?.sourcesChecked, sourcesSucceeded: coverage[id]?.sourcesSucceeded }, sources: Array.from(new Map(sources.map((source) => [JSON.stringify(source), source])).values()) };
    }),
  };
}
