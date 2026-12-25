import type { GeoPosition } from '@/types/research';
import { validateEditableAreaGeometry } from '@/utils/researchGeometry';

const EARTH_RADIUS_METRES = 6371008.8;
const radians = (degrees: number) => degrees * Math.PI / 180;

/** Approximate spherical distance, in metres. */
export function measureDistance(points: readonly GeoPosition[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [lon1, lat1] = points[i - 1];
    const [lon2, lat2] = points[i];
    const dLat = radians(lat2 - lat1);
    const dLon = radians(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
    total += 2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  return total;
}

/** Approximate spherical polygon area, in square metres; closes the ring. */
export function measureArea(points: readonly GeoPosition[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [lon1, lat1] = points[i];
    const [lon2, lat2] = points[(i + 1) % points.length];
    sum += radians(lon2 - lon1) * (2 + Math.sin(radians(lat1)) + Math.sin(radians(lat2)));
  }
  return Math.abs(sum * EARTH_RADIUS_METRES ** 2 / 2);
}

/** Validate a measurement ring before computing an area; no result for invalid sketches. */
export function validMeasurementArea(points: readonly GeoPosition[]): boolean {
  if (points.length < 3 || new Set(points.map(([lon, lat]) => `${lon},${lat}`)).size !== points.length) return false;
  return validateEditableAreaGeometry({ type: 'Polygon', coordinates: [[...points, points[0]]] }).valid;
}

export function formatDistance(metres: number): string {
  return metres < 1000 ? `${metres.toFixed(1)} m` : `${(metres / 1000).toFixed(2)} km`;
}
