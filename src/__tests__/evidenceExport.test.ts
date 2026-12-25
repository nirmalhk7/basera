import { expect, it } from 'vitest';
import { evidenceExport } from '@/domain/evidenceExport';
import type { AreaSelection, ResearchFeature } from '@/types/research';

it('exports scoped source and coverage metadata without feature text or geometry', () => {
  const area: AreaSelection = { id: 'osm:relation/1', name: 'Fixture', displayName: 'Fixture', source: { name: 'OSM', url: 'https://www.openstreetmap.org/relation/1' }, bbox: [73,18,74,19], geometry: { type: 'Polygon', coordinates: [[[73,18],[74,18],[74,19],[73,18]]] } };
  const feature: ResearchFeature = { id: 'node/1', layerId: 'healthcare', title: 'PROTECTED TITLE', explanation: 'PROTECTED SNIPPET', mode: 'current', status: 'operational', impact: 'unclear', source: { name: 'OSM', url: 'https://www.openstreetmap.org/node/1', sourceType: 'community', fetchedAt: '2026-01-01' }, confidence: { evidence: 'medium', geography: 'exact' } };
  const result = evidenceExport(area, 'current', ['healthcare'], { healthcare: { level: 'partial', message: 'SECRET MESSAGE', truncated: true, sourcesChecked: [{ name: 'OSM', url: 'https://www.openstreetmap.org/' }] } }, [feature]);
  expect(result.layers[0].coverage).toMatchObject({ level: 'partial', truncated: true });
  expect(result.layers[0].sources[0].url).toBe(feature.source.url);
  expect(JSON.stringify(result)).not.toMatch(/PROTECTED|SECRET|coordinates/);
});
