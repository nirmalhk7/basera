import type { AreaSelection, GeoPosition } from '@/types/research';
import { validateEditableAreaGeometry } from '@/utils/researchGeometry';

export function prepareBoundary(points: readonly GeoPosition[]) {
  if (points.length < 3) return {valid:false, error:'Add at least three boundary points before finishing.'} as const;
  const geometry = {type:'Polygon' as const, coordinates:[[...points, points[0]]]};
  if (!validateEditableAreaGeometry(geometry).valid) return {valid:false, error:'Boundary is invalid. Adjust the points and try again.'} as const;
  return {valid:true, geometry} as const;
}

export async function saveBoundary(displayName: string, geometry: {type: 'Polygon'; coordinates: GeoPosition[][]}, signal: AbortSignal): Promise<AreaSelection> {
  const response = await fetch('/api/areas/boundary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName, geometry }),
    signal,
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || !payload || typeof payload !== 'object' || !('area' in payload)) {
    throw new Error(payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
      ? (payload as { error: string }).error
      : 'Boundary could not be saved.');
  }
  return (payload as { area: AreaSelection }).area;
}
