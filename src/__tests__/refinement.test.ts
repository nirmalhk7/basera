import { describe, expect, it } from 'vitest';
import { refineFeatures, validateRefinement } from '@/domain/refinement';
import type { AreaGeometry, ResearchFeature } from '@/types/research';

const parent: AreaGeometry = { type: 'Polygon', coordinates: [
  [[73,18],[74,18],[74,19],[73,19],[73,18]],
  [[73.4,18.4],[73.6,18.4],[73.6,18.6],[73.4,18.6],[73.4,18.4]],
] };
const child: AreaGeometry = { type: 'Polygon', coordinates: [[[73.1,18.1],[73.3,18.1],[73.3,18.3],[73.1,18.3],[73.1,18.1]]] };
const base: ResearchFeature = { id: 'node/1', layerId: 'healthcare', title: 'Fixture', mode: 'current', status: 'operational', impact: 'unclear', explanation: 'Fixture', source: { name: 'Fixture', url: 'https://example.test', sourceType: 'community', fetchedAt: '2026-01-01' }, confidence: { evidence: 'medium', geography: 'exact' } };

describe('local refinement', () => {
  it('requires a valid polygon strictly inside the parent, including holes', () => {
    expect(validateRefinement(child, parent)).toBe(true);
    expect(validateRefinement({ type: 'Polygon', coordinates: [[[72.9,18.1],[73.3,18.1],[73.3,18.3],[72.9,18.1]]] }, parent)).toBe(false);
    expect(validateRefinement({ type: 'Polygon', coordinates: [[[73.2,18.2],[73.8,18.2],[73.8,18.8],[73.2,18.8],[73.2,18.2]]] }, parent)).toBe(false);
    expect(validateRefinement({ type: 'Polygon', coordinates: [[[73.1,18.1],[73.3,18.3],[73.1,18.3],[73.3,18.1],[73.1,18.1]]] }, parent)).toBe(false);
  });
  it('retains inside points and crossing lines and polygons, excluding outside, boundary points and nonspatial records', () => {
    const features: ResearchFeature[] = [
      { ...base, id: 'inside', geometry: { type: 'Point', coordinates: [73.2,18.2] } },
      { ...base, id: 'edge', geometry: { type: 'Point', coordinates: [73.1,18.2] } },
      { ...base, id: 'outside', geometry: { type: 'Point', coordinates: [73.5,18.5] } },
      { ...base, id: 'line', geometry: { type: 'LineString', coordinates: [[73.05,18.2],[73.2,18.2]] } },
      { ...base, id: 'polygon', geometry: { type: 'Polygon', coordinates: [[[73.2,18.2],[73.4,18.2],[73.4,18.4],[73.2,18.2]]] } },
      { ...base, id: 'off-map' },
    ];
    const result = refineFeatures(features, child);
    expect(result.map(({ id, containment }) => [id, containment])).toEqual([['inside','inside'],['line','intersects'],['polygon','intersects']]);
    expect(result[0].source).toEqual(base.source);
  });
});
