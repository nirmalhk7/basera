'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { AreaSelection, GeoPosition, ResearchFeature } from '@/types/research';
import { RESEARCH_LAYERS } from '@/config/researchLayers';
import { formatDistance, measureArea, measureDistance, validMeasurementArea } from '@/utils/measurements';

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

const INDIA_BOUNDS: L.LatLngBoundsExpression = [[6.5, 68], [37.6, 97.5]];
const INDIA_CENTER: L.LatLngExpression = [22.3511, 78.6677];

const layerColors: Record<string, string> = {
  transport: '#38bdf8',
  roads: '#fbbf24',
  healthcare: '#fb7185',
  education: '#a78bfa',
  daily_needs: '#facc15',
  emergency: '#f43f5e',
  parks: '#4ade80',
  recreation: '#2dd4bf',
  civic: '#22d3ee',
  utilities: '#e879f9',
  water: '#60a5fa',
  land_use: '#f59e0b',
  industrial_waste: '#f97316',
  flood: '#06b6d4',
  air_quality: '#c084fc',
  environmental_clearances: '#84cc16',
  government_plans: '#f97316'
};

function featureStyle(feature: ResearchFeature, selected: boolean): L.PathOptions {
  const color = layerColors[feature.layerId] ?? '#22d3ee';
  return {
    color,
    weight: selected ? 4 : 2,
    opacity: 0.95,
    fillColor: color,
    fillOpacity: selected ? 0.34 : 0.16,
    dashArray: feature.containment === 'intersects' ? '2 5' : feature.confidence.geography === 'approximate' ? '7 4' : feature.status === 'proposed' || feature.status === 'consultation' || feature.development?.stage === 'rule-potential' ? '7 5' : undefined
  };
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const boundaryLayerRef = useRef<L.FeatureGroup | null>(null);
  const draftLayerRef = useRef<L.FeatureGroup | null>(null);
  const researchLayerRef = useRef<L.FeatureGroup | null>(null);
  const measurementLayerRef = useRef<L.FeatureGroup | null>(null);
  const [measurementMode, setMeasurementMode] = useState<'distance' | 'area' | null>(null);
  const [measurementPoints, setMeasurementPoints] = useState<readonly GeoPosition[]>([]);
  const [tilesFailed, setTilesFailed] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: INDIA_CENTER,
      zoom: 5,
      minZoom: 4.5,
      maxBounds: INDIA_BOUNDS,
      maxBoundsViscosity: 0.8,
      zoomControl: false
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
    let tileErrors = 0;
    tiles.on('loading', () => { tileErrors = 0; });
    tiles.on('tileerror', () => { tileErrors += 1; });
    tiles.on('load', () => setTilesFailed(tileErrors > 0));
    tiles.addTo(map);

    boundaryLayerRef.current = L.featureGroup().addTo(map);
    researchLayerRef.current = L.featureGroup().addTo(map);
    draftLayerRef.current = L.featureGroup().addTo(map);
    measurementLayerRef.current = L.featureGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      boundaryLayerRef.current = null;
      researchLayerRef.current = null;
      draftLayerRef.current = null;
      measurementLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handleMapClick = (event: L.LeafletMouseEvent) => {
      if (isEditingBoundary) onBoundaryPoint([event.latlng.lng, event.latlng.lat]);
      else if (measurementMode) setMeasurementPoints((points) => points.length < 200 ? [...points, [event.latlng.lng, event.latlng.lat]] : points);
    };
    map.on('click', handleMapClick);
    return () => {
      map.off('click', handleMapClick);
    };
  }, [isEditingBoundary, measurementMode, onBoundaryPoint]);

  useEffect(() => {
    const map = mapRef.current;
    const boundaryLayer = boundaryLayerRef.current;
    if (!map || !boundaryLayer) return;

    boundaryLayer.clearLayers();
    if (!area) {
      map.fitBounds(INDIA_BOUNDS, { padding: [28, 28], animate: false });
      return;
    }

    L.geoJSON(area.geometry as unknown as GeoJSON.GeoJsonObject, {
      style: {
        color: '#67e8f9',
        weight: 2.5,
        fillColor: '#22d3ee',
        fillOpacity: 0.08,
        dashArray: '6 5'
      }
    }).addTo(boundaryLayer);

    const [west, south, east, north] = area.bbox;
    map.fitBounds([[south, west], [north, east]], { padding: [36, 36], maxZoom: 12, animate: false });
  }, [area]);

  useEffect(() => {
    if (!location || !mapRef.current) return;
    mapRef.current.setView([location.coordinates[1], location.coordinates[0]], 14);
  }, [location]);

  useEffect(() => {
    if (!locateRequest?.feature.geometry || !mapRef.current) return;
    const bounds = L.geoJSON(locateRequest.feature.geometry as unknown as GeoJSON.GeoJsonObject).getBounds();
    if (bounds.isValid()) {
      mapRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 16, animate: false });
      containerRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [locateRequest]);

  useEffect(() => {
    const draftLayer = draftLayerRef.current;
    if (!draftLayer) return;

    draftLayer.clearLayers();
    if (!isEditingBoundary || !showDraftPreview) return;

    const points = draftBoundary.map(([longitude, latitude]): L.LatLngTuple => [latitude, longitude]);
    const style = { color: '#fbbf24', weight: 3, dashArray: '6 5', interactive: false };
    if (points.length >= 3) {
      L.polygon(points, { ...style, fillOpacity: 0.12 }).addTo(draftLayer);
    } else if (points.length === 2) {
      L.polyline(points, style).addTo(draftLayer);
    }
    points.forEach((point) => {
      L.circleMarker(point, {
        radius: 5,
        color: style.color,
        fillColor: style.color,
        fillOpacity: 0.9,
        interactive: false,
      }).addTo(draftLayer);
    });
  }, [area, draftBoundary, isEditingBoundary, showDraftPreview]);

  useEffect(() => {
    const layer = measurementLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!measurementMode || isEditingBoundary) return;
    const points = measurementPoints.map(([lon, lat]): L.LatLngTuple => [lat, lon]);
    const style = { color: '#f8fafc', weight: 3, dashArray: '4 4', interactive: false };
    if (measurementMode === 'area' && points.length >= 3) L.polygon(points, { ...style, fillOpacity: 0.12 }).addTo(layer);
    else if (points.length >= 2) L.polyline(points, style).addTo(layer);
    points.forEach((point) => L.circleMarker(point, { ...style, radius: 4, fillOpacity: 1 }).addTo(layer));
  }, [measurementMode, measurementPoints, isEditingBoundary]);

  useEffect(() => {
    const layer = researchLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    features.forEach((feature) => {
      if (!feature.geometry) return;
      const selected = feature.id === selectedFeatureId && feature.layerId === selectedFeatureLayerId;
      const geoLayer = L.geoJSON(feature.geometry as unknown as GeoJSON.GeoJsonObject, {
        interactive: !measurementMode && !isEditingBoundary,
        style: () => featureStyle(feature, selected),
        pointToLayer: (_, latLng) => L.circleMarker(latLng, {
          ...featureStyle(feature, selected),
          interactive: !measurementMode && !isEditingBoundary,
          radius: selected ? 8 : 5,
          fillOpacity: 0.86
        }),
        onEachFeature: (_, renderedLayer) => {
          renderedLayer.on('click', () => onSelectFeature(feature));
          renderedLayer.bindTooltip(feature.title, { direction: 'top', opacity: 0.9, sticky: true });
        }
      });
      geoLayer.addTo(layer);
    });
  }, [features, onSelectFeature, selectedFeatureId, selectedFeatureLayerId, measurementMode, isEditingBoundary]);

  useEffect(() => {
    if (!measurementMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMeasurementMode(null); setMeasurementPoints([]); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [measurementMode]);

  function recenter() {
    const map = mapRef.current;
    if (!map) return;
    if (!area) {
      map.fitBounds(INDIA_BOUNDS, { padding: [28, 28], animate: false });
      return;
    }
    const [west, south, east, north] = area.bbox;
    map.fitBounds([[south, west], [north, east]], { padding: [36, 36], maxZoom: 12, animate: false });
  }

  return (
    <section aria-label="Research map" className="relative h-[480px] overflow-hidden bg-slate-950 lg:h-full lg:min-h-0">
      <div ref={containerRef} className="absolute inset-0 z-0" />
      {!isEditingBoundary && <div className="absolute inset-x-3 top-3 rounded-lg border border-white/20 bg-slate-950/95 p-2 text-xs text-slate-200 shadow-lg">
        <div className="flex flex-wrap gap-1">
          {(['distance', 'area'] as const).map((mode) => <button key={mode} type="button" aria-pressed={measurementMode === mode} onClick={() => { setMeasurementMode(measurementMode === mode ? null : mode); setMeasurementPoints([]); }} className="rounded px-2 py-1 capitalize hover:bg-white/10 aria-pressed:bg-cyan-300 aria-pressed:text-slate-950">Measure {mode}</button>)}
          {measurementMode && <><button type="button" onClick={() => setMeasurementPoints((points) => points.slice(0, -1))} disabled={!measurementPoints.length} className="rounded px-2 py-1 hover:bg-white/10 disabled:opacity-40">Undo point</button><button type="button" onClick={() => setMeasurementPoints([])} className="rounded px-2 py-1 hover:bg-white/10">Clear</button></>}
          <button type="button" onClick={recenter} className="ml-auto rounded border border-white/20 px-2 py-1 font-semibold hover:bg-white/10">{area ? 'Recenter area' : 'Recenter India'}</button>
        </div>
        {features.length > 0 && <details className="mt-1"><summary className="cursor-pointer text-cyan-200">Map legend</summary><p className="mt-1 leading-5">Colours identify layers. Dashed outline: approximate geography; dotted outline: crosses or touches boundary. Proposed or consultation records use a dashed outline. Lists and details give exact labels.</p><ul className="mt-1 flex flex-wrap gap-x-3">{Array.from(new Set(features.map((feature) => feature.layerId))).map((id) => <li key={id} className="flex items-center gap-1"><span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: layerColors[id] ?? '#22d3ee' }} />{RESEARCH_LAYERS.find((layer) => layer.id === id)?.name ?? id}</li>)}</ul></details>}
        {measurementMode && <p role="status" className="mt-1 leading-5">{measurementPoints.length} points · {measurementMode === 'distance' ? (measurementPoints.length < 2 ? 'Add at least two points.' : `Approximate distance: ${formatDistance(measureDistance(measurementPoints))}.`) : (measurementPoints.length < 3 ? 'Add at least three points.' : validMeasurementArea(measurementPoints) ? `Approximate area: ${(measureArea(measurementPoints) / 10000).toFixed(2)} ha.` : 'Invalid area sketch. Remove crossing, duplicate or collinear points.')} Not a survey. Escape exits.</p>}
      </div>}
      {!area && !isEditingBoundary ? (
        <div className="pointer-events-none absolute inset-x-0 top-28 m-5 max-w-sm rounded-xl border border-white/10 bg-slate-950/85 p-4 shadow-2xl backdrop-blur">
          <p className="text-sm font-semibold text-slate-100">Select and confirm an area</p>
          <p className="mt-1 text-xs leading-5 text-slate-400">The map will draw only boundaries and research evidence returned for your confirmed scope.</p>
        </div>
      ) : null}
      {isEditingBoundary ? (
        <div className="pointer-events-auto absolute inset-x-0 top-0 m-5 max-w-sm rounded-xl border border-amber-300/30 bg-slate-950/90 p-4 shadow-2xl backdrop-blur">
          <p className="text-sm font-semibold text-amber-100">{isRefining ? 'Refine returned evidence' : 'Edit boundary'}</p>
          <p className="mt-1 text-xs leading-5 text-slate-300">Click the map to add points. The boundary closes automatically once you add three points.</p>
          <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 text-xs font-semibold text-slate-200">
            <input type="checkbox" checked={showDraftPreview} onChange={(event) => onShowDraftPreviewChange(event.target.checked)} className="accent-amber-300" />
            Show draft preview
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={onFinishBoundary} disabled={draftBoundary.length < 3 || isSavingBoundary} className="rounded-md bg-amber-300 px-3 py-2 text-xs font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40">{isRefining ? 'Confirm refinement' : isFreeDraw || !area || area.id === 'local:session' ? 'Confirm temporary area' : 'Finish boundary'}</button>
            <button type="button" onClick={onUndoBoundaryPoint} disabled={draftBoundary.length === 0 || isSavingBoundary} className="rounded-md border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 enabled:hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40">Undo last point</button>
            <button type="button" onClick={onCancelBoundary} className="rounded-md border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/5">Cancel</button>
          </div>
        </div>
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
