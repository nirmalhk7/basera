import { useCallback, useEffect, useState, type RefObject } from 'react';
import type L from 'leaflet';
import type { GeoPosition } from '@/types/research';
import { drawSketch } from './researchMapLayers';
import type { MeasurementMode } from './ResearchMapTools';

type MeasurementLayer = RefObject<{ measurement: L.FeatureGroup } | null>;

export function useMapMeasurement(layers: MeasurementLayer, paused: boolean) {
  const [mode, setMode] = useState<MeasurementMode | null>(null);
  const [points, setPoints] = useState<readonly GeoPosition[]>([]);
  const active = Boolean(mode) && !paused;

  useEffect(() => {
    const layer = layers.current?.measurement;
    if (layer) drawSketch(layer, active ? points : [], { polygon: mode === 'area', color: '#f8fafc', weight: 3, dashArray: '4 4', radius: 4, pointFillOpacity: 1, pointDashArray: '4 4' });
  }, [layers, active, mode, points]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMode(null);
        setPoints([]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const addPoint = useCallback((point: GeoPosition) => {
    setPoints((previous) => previous.length < 200 ? [...previous, point] : previous);
  }, []);

  function chooseMode(candidate: MeasurementMode) {
    setMode((previous) => previous === candidate ? null : candidate);
    setPoints([]);
  }

  return { mode, points, active, addPoint, chooseMode, undo: () => setPoints((previous) => previous.slice(0, -1)), clear: () => setPoints([]) };
}
