import { useMemo } from 'react';
import type { AreaSelection, LayerId, ResearchFeature } from '@/types/research';
import { canMapFeature, evidenceForStage, type DevelopmentStage } from '@/domain/neighborhoodEvidence';
import { refineFeatures } from '@/domain/refinement';

// Leaflet rebuilds the marker layer whenever the map feature array changes identity.
export function useWorkspaceEvidence(
  modeFeatures: readonly ResearchFeature[],
  activeLayers: readonly LayerId[],
  refinement: AreaSelection | null,
  stage: DevelopmentStage | null,
) {
  return useMemo(() => {
    const parentFeatures = modeFeatures.filter(({ layerId }) => activeLayers.includes(layerId));
    const activeFeatures = refinement ? refineFeatures(parentFeatures, refinement.geometry) : parentFeatures;
    const stageEvidence = stage ? evidenceForStage(activeFeatures, stage) : null;
    return {
      parentFeatures, activeFeatures, stageEvidence,
      featuresOnMap: stageEvidence?.onMap ?? activeFeatures.filter(canMapFeature),
      visibleFeatures: stageEvidence ? [...stageEvidence.onMap, ...stageEvidence.offMap] : activeFeatures,
    };
  }, [modeFeatures, activeLayers, refinement, stage]);
}
