import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import L from 'leaflet';
import type { AreaSelection, GeoPosition, ResearchFeature } from '@/types/research';

const INDIA_BOUNDS: L.LatLngBoundsExpression = [[6.5, 68], [37.6, 97.5]];
const INDIA_CENTER: L.LatLngExpression = [22.3511, 78.6677];

type Viewport = {
  area: AreaSelection | null;
  location?: { coordinates: GeoPosition } | null;
  locateRequest?: { feature: ResearchFeature; sequence: number } | null;
};

function fitResearchArea(map: L.Map, area: AreaSelection | null) {
  if (area) {
    const [west, south, east, north] = area.bbox;
    map.fitBounds([[south, west], [north, east]], { padding: [36, 36], maxZoom: 12, animate: false });
  } else {
    map.fitBounds(INDIA_BOUNDS, { padding: [28, 28], animate: false });
  }
}

export function useResearchMapViewport({ area, location, locateRequest }: Viewport) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<{ boundary: L.FeatureGroup; research: L.FeatureGroup; draft: L.FeatureGroup; measurement: L.FeatureGroup } | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: INDIA_CENTER,
      zoom: 5,
      minZoom: 4.5,
      maxBounds: INDIA_BOUNDS,
      maxBoundsViscosity: 0.8,
      zoomControl: false,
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
    layersRef.current = {
      boundary: L.featureGroup().addTo(map),
      research: L.featureGroup().addTo(map),
      draft: L.featureGroup().addTo(map),
      measurement: L.featureGroup().addTo(map),
    };
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  const recenter = useCallback(() => {
    const map = mapRef.current;
    if (map) fitResearchArea(map, area);
  }, [area]);

  useEffect(() => {
    const boundary = layersRef.current?.boundary;
    if (!boundary) return;
    boundary.clearLayers();
    if (area) {
      L.geoJSON(area.geometry as unknown as GeoJSON.GeoJsonObject, {
        style: { color: '#67e8f9', weight: 2.5, fillColor: '#22d3ee', fillOpacity: 0.08, dashArray: '6 5' },
      }).addTo(boundary);
    }
    recenter();
  }, [area, recenter]);

  useFocusRequests({ mapRef, containerRef, location, locateRequest });
  return { containerRef, mapRef, layersRef, tilesFailed, recenter };
}

function useFocusRequests({ mapRef, containerRef, location, locateRequest }: Pick<Viewport, 'location' | 'locateRequest'> & {
  mapRef: RefObject<L.Map | null>;
  containerRef: RefObject<HTMLDivElement | null>;
}) {
  useEffect(() => {
    if (!location) return;
    const [longitude, latitude] = location.coordinates;
    mapRef.current?.setView([latitude, longitude], 14);
  }, [location, mapRef]);

  useEffect(() => {
    const map = mapRef.current;
    const geometry = locateRequest?.feature.geometry;
    if (geometry && map) {
      const bounds = L.geoJSON(geometry as unknown as GeoJSON.GeoJsonObject).getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16, animate: false });
        containerRef.current?.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [locateRequest, containerRef, mapRef]);
}
