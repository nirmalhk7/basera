import { describe, expect, it } from 'vitest';
import { POST as createBoundary } from '@/app/api/areas/boundary/route';
import { GET as getCatalog } from '@/app/api/areas/catalog/route';
import { buildAreaCatalog } from '@/server/catalog';
import { classifyGeometryContainment } from '@/server/geo';
import type { AreaGeometry, AreaSelection, ResearchGeometry } from '@/types/research';
import { validateEditableAreaGeometry } from '@/utils/researchGeometry';

const area: AreaSelection = {
  id: 'osm:relation/1',
  name: 'Test area',
  displayName: 'Test area, India',
  countryCode: 'in',
  source: { name: 'OpenStreetMap Nominatim', url: 'https://www.openstreetmap.org/relation/1' },
  geometry: {
    type: 'Polygon',
    coordinates: [[[77, 28], [78, 28], [78, 29], [77, 29], [77, 28]]],
  },
  bbox: [77, 28, 78, 29],
};

const square: AreaGeometry = {
  type: 'Polygon',
  coordinates: [[[77, 28], [78, 28], [78, 29], [77, 29], [77, 28]]],
};

function request(body: unknown): Request {
  return new Request('http://localhost/api/areas/boundary', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('Phase 1 contracts', () => {
  it('accepts a finite, closed India polygon and rejects a self-intersecting polygon', () => {
    expect(validateEditableAreaGeometry(square)).toMatchObject({ valid: true, vertexCount: 5 });
    expect(validateEditableAreaGeometry({
      type: 'Polygon',
      coordinates: [[[77, 28], [78, 29], [78, 28], [77, 29], [77, 28]]],
    })).toMatchObject({ valid: false, reason: 'self-intersection' });
  });

  it('labels crossing lines and polygons as intersects while excluding outside geometry', () => {
    const crossingLine: ResearchGeometry = {
      type: 'LineString',
      coordinates: [[76.5, 28.5], [77.5, 28.5]],
    };
    const crossingPolygon: ResearchGeometry = {
      type: 'Polygon',
      coordinates: [[[76.5, 28.5], [77.5, 28.5], [77.5, 29.5], [76.5, 29.5], [76.5, 28.5]]],
    };
    const outsidePoint: ResearchGeometry = { type: 'Point', coordinates: [76.5, 28.5] };

    expect(classifyGeometryContainment(crossingLine, square)).toBe('intersects');
    expect(classifyGeometryContainment(crossingPolygon, square)).toBe('intersects');
    expect(classifyGeometryContainment(outsidePoint, square)).toBe('outside');
  });

  it('returns an input error for an incomplete boundary geometry', async () => {
    const response = await createBoundary(request({ geometry: { type: 'Polygon', coordinates: null } }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ reason: 'invalid-geometry' });
  });

  it('labels a polygon that encloses the selected area as intersects', () => {
    const enclosingPolygon: ResearchGeometry = {
      type: 'Polygon',
      coordinates: [[[76, 27], [79, 27], [79, 30], [76, 30], [76, 27]]],
    };

    expect(classifyGeometryContainment(enclosingPolygon, square)).toBe('intersects');
  });

  it('labels a filled polygon that surrounds an excluded area as intersects', () => {
    const hole = [[77.4, 28.4], [77.6, 28.4], [77.6, 28.6], [77.4, 28.6], [77.4, 28.4]] as const;
    const areaWithHole: AreaGeometry = { type: 'Polygon', coordinates: [...square.coordinates, hole] };
    const exterior = [[77.2, 28.2], [77.8, 28.2], [77.8, 28.8], [77.2, 28.8], [77.2, 28.2]] as const;
    const largerHole = [[77.3, 28.3], [77.7, 28.3], [77.7, 28.7], [77.3, 28.7], [77.3, 28.3]] as const;

    expect(classifyGeometryContainment({ type: 'Polygon', coordinates: [exterior] }, areaWithHole)).toBe('intersects');
    expect(classifyGeometryContainment({ type: 'Polygon', coordinates: [exterior, largerHole] }, areaWithHole)).toBe('inside');
  });

  it('labels multipart features with inside and outside components as intersects', () => {
    expect(classifyGeometryContainment({
      type: 'MultiLineString',
      coordinates: [[[77.2, 28.2], [77.4, 28.4]], [[79, 28], [79, 29]]],
    }, square)).toBe('intersects');
    expect(classifyGeometryContainment({
      type: 'MultiPolygon',
      coordinates: [
        [[[77.2, 28.2], [77.4, 28.2], [77.4, 28.4], [77.2, 28.2]]],
        [[[79.2, 28.2], [79.4, 28.2], [79.4, 28.4], [79.2, 28.2]]],
      ],
    }, square)).toBe('intersects');
  });

  it('builds a per-area catalog with canonical availability states', async () => {
    const current = await buildAreaCatalog(area, 'current');
    const future = await buildAreaCatalog(area, 'future');

    expect(current.find((entry) => entry.layerId === 'roads')).toMatchObject({
      availability: 'available',
      providers: [{ name: 'OpenStreetMap' }],
      sourceHealth: 'unknown',
    });
    expect(future.find((entry) => entry.layerId === 'government_plans')).toMatchObject({
      availability: 'unavailable',
      limitation: expect.stringContaining('adapter'),
    });
  });

  it('distinguishes configured availability from observed source health and age', async () => {
    const catalog = await buildAreaCatalog(area, 'current');
    const roads = catalog.find((entry) => entry.layerId === 'roads');

    expect(roads).toMatchObject({
      availability: 'available',
      sourceHealth: 'unknown',
      providers: [expect.objectContaining({ name: 'OpenStreetMap' })],
    });
    expect(roads?.limitation).toContain('community-sourced');
    expect(roads?.sourceAge).toBeUndefined();
  });

  it('creates a short-lived user boundary reference without a profile or permanent store', async () => {
    const response = await createBoundary(request({
      displayName: 'Edited test area',
      geometry: square,
    }));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(body.area).toMatchObject({
      displayName: 'Edited test area',
      geometry: square,
      boundary: {
        sourceType: 'user',
        confidence: 'low',
        editable: true,
      },
    });
    expect(body.area.id).toMatch(/^user:boundary\//);

    const catalogResponse = await getCatalog(new Request(
      'http://localhost/api/areas/catalog?areaId=' + encodeURIComponent(body.area.id) + '&mode=current',
    ));
    const catalogBody = await catalogResponse.json();
    expect(catalogResponse.status).toBe(200);
    expect(catalogResponse.headers.get('cache-control')).toBe('private, no-store');
    expect(catalogBody.layers).toEqual(expect.arrayContaining([
      expect.objectContaining({ layerId: 'roads', availability: 'available' }),
    ]));
  });
});
