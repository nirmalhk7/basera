import { isReturnedArea } from './areaResponse';
import type { AreaSelection, GeoPosition } from '@/types/research';
import { validateEditableAreaGeometry } from '@/utils/researchGeometry';

export function prepareBoundary(points: readonly GeoPosition[]) {
  if (points.length < 3) return {valid:false, error:'Add at least three boundary points before finishing.'} as const;
  const geometry = {type:'Polygon' as const, coordinates:[[...points, points[0]]]};
  const validation = validateEditableAreaGeometry(geometry);
  if (!validation.valid) return {valid:false, error:'Boundary is invalid. Adjust the points and try again.'} as const;
  return {valid:true, geometry, bbox:validation.bbox} as const;
}

export async function saveBoundary(displayName: string, geometry: {type: 'Polygon'; coordinates: GeoPosition[][]}, signal: AbortSignal): Promise<AreaSelection> {
  const response = await fetch('/api/areas/boundary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName, geometry }),
    signal,
  });
  const payload: unknown = await response.json().catch(() => null);
  if (payload && typeof payload === 'object') {
    if (response.ok && 'area' in payload && isReturnedArea(payload.area)) return payload.area;
    if ('error' in payload && typeof payload.error === 'string') throw new Error(payload.error);
  }
  throw new Error('Boundary could not be saved.');
}
