import type { AreaSelection, GeoPosition } from '@/types/research';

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

