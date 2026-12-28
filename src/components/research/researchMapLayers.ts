import L from 'leaflet';
import type { GeoPosition, ResearchFeature } from '@/types/research';

const DEFAULT_LAYER_COLOR = '#22d3ee';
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
  government_plans: '#f97316',
};

export function researchLayerColor(id: string) {
  return layerColors[id] ?? DEFAULT_LAYER_COLOR;
}

function outlinePattern(feature: ResearchFeature) {
  if (feature.containment === 'intersects') return '2 5';
  if (feature.confidence.geography === 'approximate') return '7 4';
  const proposed = feature.status === 'proposed' || feature.status === 'consultation';
  return proposed || feature.development?.stage === 'rule-potential' ? '7 5' : undefined;
}

type Markers = {
  features: readonly ResearchFeature[];
  selectedId: string | null;
  selectedLayerId?: ResearchFeature['layerId'] | null;
  interactive: boolean;
  onSelect: (feature: ResearchFeature) => void;
};

export function drawResearchMarkers(layer: L.FeatureGroup, markers: Markers) {
  layer.clearLayers();
  for (const feature of markers.features) {
    if (!feature.geometry) continue;
    const selected = feature.id === markers.selectedId && feature.layerId === markers.selectedLayerId;
    const color = researchLayerColor(feature.layerId);
    const style: L.PathOptions = {
      color, weight: selected ? 4 : 2, opacity: 0.95, fillColor: color,
      fillOpacity: selected ? 0.34 : 0.16, dashArray: outlinePattern(feature),
    };
    L.geoJSON(feature.geometry as unknown as GeoJSON.GeoJsonObject, {
      interactive: markers.interactive,
      style,
      pointToLayer: (_, latLng) => L.circleMarker(latLng, {
        ...style, interactive: markers.interactive, radius: selected ? 8 : 5, fillOpacity: 0.86,
      }),
      onEachFeature: (_, renderedLayer) => {
        renderedLayer.on('click', () => markers.onSelect(feature));
        renderedLayer.bindTooltip(feature.title, { direction: 'top', opacity: 0.9, sticky: true });
      },
    }).addTo(layer);
  }
}

type SketchStyle = { polygon: boolean; color: string; weight: number; dashArray: string; radius: number; pointFillOpacity: number; pointDashArray?: string };

export function drawSketch(layer: L.FeatureGroup, coordinates: readonly GeoPosition[], options: SketchStyle) {
  layer.clearLayers();
  const points = coordinates.map(([longitude, latitude]): L.LatLngTuple => [latitude, longitude]);
  const { color, weight, dashArray } = options;
  const style = { color, weight, dashArray, interactive: false };
  if (options.polygon && points.length >= 3) L.polygon(points, { ...style, fillOpacity: 0.12 }).addTo(layer);
  else if (points.length >= 2) L.polyline(points, style).addTo(layer);
  for (const point of points) {
    L.circleMarker(point, { color, interactive: false, radius: options.radius, fillColor: color, fillOpacity: options.pointFillOpacity, dashArray: options.pointDashArray }).addTo(layer);
  }
}
