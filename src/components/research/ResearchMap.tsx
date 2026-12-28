'use client';

import { useEffect } from 'react';
import type L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { AreaSelection, GeoPosition, ResearchFeature } from '@/types/research';
import { BoundaryEditor } from './BoundaryEditor';
import { useBoundaryKeyboardPan } from './useBoundaryKeyboardPan';
import { drawResearchMarkers, drawSketch } from './researchMapLayers';
import { useResearchMapViewport } from './useResearchMapViewport';
import { ResearchMapTools } from './ResearchMapTools';
import { useMapMeasurement } from './useMapMeasurement';

interface ResearchMapProps {
  area: AreaSelection | null;
  location?: { coordinates: GeoPosition } | null;
  queryFailure?: string | null;
  locateRequest?: { feature: ResearchFeature; sequence: number } | null;
  features: readonly ResearchFeature[];
  selectedFeatureId: string | null;
  selectedFeatureLayerId?: ResearchFeature['layerId'] | null;
  onSelectFeature: (feature: ResearchFeature) => void;
  isEditingBoundary: boolean;
  isRefining?: boolean;
  isFreeDraw?: boolean;
  draftBoundary: readonly GeoPosition[];
  showDraftPreview: boolean;
  isSavingBoundary: boolean;
  onUndoBoundaryPoint: () => void;
  onShowDraftPreviewChange: (show: boolean) => void;
  onBoundaryPoint: (point: GeoPosition) => void;
  onFinishBoundary: () => void;
  onCancelBoundary: () => void;
}

export function ResearchMap({
  area,
  location,
  queryFailure,
  locateRequest,
  features,
  selectedFeatureId,
  selectedFeatureLayerId,
  onSelectFeature,
  isEditingBoundary,
  isRefining,
  isFreeDraw,
  draftBoundary,
  showDraftPreview,
  isSavingBoundary,
  onBoundaryPoint,
  onUndoBoundaryPoint,
  onShowDraftPreviewChange,
  onFinishBoundary,
  onCancelBoundary,
}: ResearchMapProps) {
  const { containerRef, mapRef, layersRef, tilesFailed, recenter } = useResearchMapViewport({ area, location, locateRequest });
  const { mode: measurementMode, points: measurementPoints, active: isMeasuring, addPoint: measurePoint, chooseMode: chooseMeasurement, undo, clear } = useMapMeasurement(layersRef, isEditingBoundary);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handleMapClick = ({ latlng }: L.LeafletMouseEvent) => {
      const point: GeoPosition = [latlng.lng, latlng.lat];
      if (isEditingBoundary) onBoundaryPoint(point);
      else if (isMeasuring) measurePoint(point);
    };
    map.on('click', handleMapClick);
    return () => { map.off('click', handleMapClick); };
  }, [mapRef, isEditingBoundary, isMeasuring, measurePoint, onBoundaryPoint]);

  useBoundaryKeyboardPan(mapRef, isEditingBoundary);

  useEffect(() => {
    const layer = layersRef.current?.draft;
    const coordinates = isEditingBoundary && showDraftPreview ? draftBoundary : [];
    if (layer) drawSketch(layer, coordinates, { polygon: true, color: '#fbbf24', weight: 3, dashArray: '6 5', radius: 5, pointFillOpacity: 0.9 });
  }, [layersRef, area, draftBoundary, isEditingBoundary, showDraftPreview]);

  useEffect(() => {
    const layer = layersRef.current?.research;
    if (layer) drawResearchMarkers(layer, { features, selectedId: selectedFeatureId, selectedLayerId: selectedFeatureLayerId,
      interactive: !measurementMode && !isEditingBoundary, onSelect: onSelectFeature });
  }, [layersRef, features, onSelectFeature, selectedFeatureId, selectedFeatureLayerId, measurementMode, isEditingBoundary]);

  return (
    <section aria-label="Research map" className="relative h-[480px] overflow-hidden bg-slate-950 lg:h-full lg:min-h-0">
      <div ref={containerRef} className="absolute inset-0 z-0" />
      {!isEditingBoundary && <ResearchMapTools features={features} hasArea={Boolean(area)}
        measurementMode={measurementMode} measurementPoints={measurementPoints} onMode={chooseMeasurement}
        onUndo={undo} onClear={clear} onRecenter={recenter} />}
      {!area && !isEditingBoundary ? (
        <div className="pointer-events-none absolute inset-x-0 top-28 m-5 max-w-sm rounded-xl border border-white/10 bg-slate-950/85 p-4 shadow-2xl backdrop-blur">
          <p className="text-sm font-semibold text-slate-100">Select and confirm an area</p>
          <p className="mt-1 text-xs leading-5 text-slate-400">The map will draw only boundaries and research evidence returned for your confirmed scope.</p>
        </div>
      ) : null}
      {isEditingBoundary ? (
        <BoundaryEditor mapRef={mapRef} draftBoundary={draftBoundary} showDraftPreview={showDraftPreview}
          isSavingBoundary={isSavingBoundary} onBoundaryPoint={onBoundaryPoint} onShowDraftPreviewChange={onShowDraftPreviewChange}
          onFinishBoundary={onFinishBoundary} onUndoBoundaryPoint={onUndoBoundaryPoint} onCancelBoundary={onCancelBoundary}
          title={isRefining ? 'Refine returned evidence' : 'Edit boundary'} finishLabel={isRefining ? 'Confirm refinement' : isFreeDraw || !area || area.id === 'local:session' ? 'Confirm temporary area' : 'Finish boundary'} />

      ) : null}
      {area && !isEditingBoundary ? (
        <div className="pointer-events-none absolute bottom-0 left-0 m-5 max-w-xs rounded-lg border border-cyan-300/20 bg-slate-950/85 px-3 py-2 shadow-xl backdrop-blur">
          <p className="text-[10px] font-bold tracking-[0.18em] text-cyan-200 uppercase">Boundary source</p>
          <p className="mt-1 text-xs text-slate-200">{area.boundary?.sourceType === 'official' ? 'Official' : area.boundary?.sourceType === 'user' ? 'User-drawn' : 'Community'} boundary · {area.boundary?.confidence ?? 'medium'} confidence</p>
        </div>
      ) : null}
      {queryFailure && <p role="status" className="pointer-events-none absolute bottom-24 left-3 right-3 mx-auto w-fit max-w-lg rounded-lg border border-rose-300/40 bg-slate-950/95 px-3 py-2 text-xs text-rose-100">Latest layer request failed. Any markers shown are from a previous response; retry the selected layers.</p>}
      {tilesFailed && (
        <p role="status" className="pointer-events-none absolute inset-x-3 bottom-28 ml-auto w-fit max-w-[calc(100%-1.5rem)] rounded-lg border border-slate-600 bg-slate-950/95 px-3 py-2 text-sm text-slate-200">
          Some basemap tiles are unavailable. You can still use the research tools.
        </p>
      )}
    </section>
  );
}
