import { expect, it } from 'vitest';
import { evidenceExport, observationFreshness } from '@/domain/evidenceExport';
import type { AreaSelection, ResearchFeature } from '@/types/research';

it('exports scoped source and coverage metadata without feature text or geometry', () => {
  const area: AreaSelection = { id: 'osm:relation/1', name: 'Fixture', displayName: 'Fixture', source: { name: 'OSM', url: 'https://www.openstreetmap.org/relation/1' }, bbox: [73,18,74,19], geometry: { type: 'Polygon', coordinates: [[[73,18],[74,18],[74,19],[73,18]]] } };
  const feature: ResearchFeature = { id: 'node/1', layerId: 'healthcare', title: 'PROTECTED TITLE', explanation: 'PROTECTED SNIPPET', mode: 'current', status: 'operational', impact: 'unclear', source: { name: 'OSM', url: 'https://www.openstreetmap.org/node/1', sourceType: 'community', fetchedAt: '2026-01-01' }, confidence: { evidence: 'medium', geography: 'exact' } };
  const result = evidenceExport({ area, mode: 'current', layerIds: ['healthcare'], coverage: { healthcare: { level: 'partial', message: 'SECRET MESSAGE', truncated: true, sourcesChecked: [{ name: 'OSM', url: 'https://www.openstreetmap.org/' }] } }, features: [feature] });
  expect(result.layers[0].coverage).toMatchObject({ level: 'partial', truncated: true });
  expect(result.layers[0].sources[0].url).toBe(feature.source.url);
  expect(JSON.stringify(result)).not.toMatch(/PROTECTED|SECRET|coordinates/);
});


it('retains empty, capped and stale outcomes and exports citation metadata only', () => {
  const area: AreaSelection = { id: 'x', name: 'Fixture', displayName: 'Fixture', source: { name: 'OSM', url: 'https://example.test' }, bbox: [73,18,74,19], geometry: { type: 'Polygon', coordinates: [[[73,18],[74,18],[74,19],[73,18]]] } };
  const checked = [{ name: 'OSM', url: 'https://example.test' }];
  const coverage = { healthcare: { level: 'partial', generatedAt: '2026-01-01T00:00:00Z', truncated: false, sourcesSucceeded: checked }, roads: { level: 'partial', generatedAt: '2026-01-01T00:00:00Z', truncated: true, sourcesSucceeded: checked }, flood: { level: 'unavailable', generatedAt: '2026-01-01T00:00:00Z' }, water: { level: 'failed', generatedAt: '2026-01-01T00:00:00Z' } };
  const result = evidenceExport({ area, mode: 'future', layerIds: ['healthcare', 'roads', 'flood', 'water'], coverage, features: [], planning: { status: 'partial', compiledAt: '2026-01-01', citations: [{ url: 'https://example.test/report.pdf', publisher: 'Authority', page: 3, status: 'proposed', dateMention: '2025' }] } });
  expect(result.layers.map((layer) => layer.coverage.outcome)).toEqual(['successful-empty', 'capped-partial', 'unavailable', 'failed']);
  expect(observationFreshness(coverage.healthcare, [], Date.parse('2026-01-01T00:00:31Z'))).toBe('stale');
  expect(observationFreshness(coverage.healthcare, [], Date.parse('2026-01-01T00:00:10Z'))).toBe('fresh');
  expect(result.planning?.citations[0]).toMatchObject({ page: 3, status: 'proposed' });
});
