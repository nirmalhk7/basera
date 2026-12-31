import type { AreaSelection, LayerQueryRequest, LayerQueryResponse } from '@/types/research';
import { getAreaGeometryBounds } from '@/utils/researchGeometry';

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function hasIdentity(area: Partial<AreaSelection>): boolean {
  return hasText(area.id) && hasText(area.name) && hasText(area.displayName);
}

function hasBounds({ bbox, geometry }: Partial<AreaSelection>): boolean {
  if (!Array.isArray(bbox) || bbox.length !== 4 || !geometry) return false;
  const bounds = getAreaGeometryBounds(geometry);
  return !!bounds && bounds.every((value, index) => value === bbox[index]);
}

export function isReturnedArea(value: unknown): value is AreaSelection {
  if (!value || typeof value !== 'object') return false;
  const area = value as Partial<AreaSelection>;
  if (!hasText(area.source?.name) || !hasText(area.source?.url)) return false;
  return hasIdentity(area) && hasBounds(area);
}

export function checkLayerArea(payload: LayerQueryResponse, request: LayerQueryRequest): void {
  if (!isReturnedArea(payload.area) || payload.area.id !== request.areaId || payload.mode !== request.mode) {
    throw new Error('Layer response does not match the selected area or mode.');
  }
}

export function hasSameBoundary(left: AreaSelection, right: AreaSelection): boolean {
  return left.id === right.id &&
    left.bbox.every((coordinate, index) => coordinate === right.bbox[index]) &&
    left.geometry.type === right.geometry.type &&
    JSON.stringify(left.geometry.coordinates) === JSON.stringify(right.geometry.coordinates);
}
