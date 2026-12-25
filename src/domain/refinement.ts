import { classifyGeometryContainment, positionsAndSegmentsStrictlyInside } from '@/server/geo';
import { canMapFeature } from '@/domain/neighborhoodEvidence';
import { validateEditableAreaGeometry } from '@/utils/researchGeometry';
import type { AreaGeometry, ResearchFeature } from '@/types/research';

/** Strict containment also rejects a child enclosing a parent hole. */
export function validateRefinement(geometry: AreaGeometry, parent: AreaGeometry): boolean {
  const validation = validateEditableAreaGeometry(geometry);
  if (!validation.valid || geometry.type !== 'Polygon') return false;
  return positionsAndSegmentsStrictlyInside(geometry.coordinates[0], parent) &&
    classifyGeometryContainment(geometry, parent) === 'inside';
}

/** Filter only returned geometry; retain crossing lines and polygons with explicit relation. */
export function refineFeatures(features: readonly ResearchFeature[], geometry: AreaGeometry): ResearchFeature[] {
  return features.flatMap((feature) => {
    if (!feature.geometry || !canMapFeature(feature)) return [];
    const relation = classifyGeometryContainment(feature.geometry, geometry);
    if (relation === 'outside' || (relation === 'intersects' && feature.geometry.type === 'Point')) return [];
    return [{ ...feature, containment: relation }];
  });
}
