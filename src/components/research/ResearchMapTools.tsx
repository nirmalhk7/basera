import type { GeoPosition, ResearchFeature } from '@/types/research';
import { RESEARCH_LAYERS } from '@/config/researchLayers';
import { formatDistance, measureArea, measureDistance, validMeasurementArea } from '@/utils/measurements';
import { researchLayerColor } from './researchMapLayers';

export type MeasurementMode = 'distance' | 'area';

function measurementLabel(mode: MeasurementMode, points: readonly GeoPosition[]) {
  if (mode === 'distance') return points.length < 2 ? 'Add at least two points.' : `Approximate distance: ${formatDistance(measureDistance(points))}.`;
  if (points.length < 3) return 'Add at least three points.';
  return validMeasurementArea(points)
    ? `Approximate area: ${(measureArea(points) / 10000).toFixed(2)} ha.`
    : 'Invalid area sketch. Remove crossing, duplicate or collinear points.';
}

interface ResearchMapToolsProps {
  features: readonly ResearchFeature[];
  hasArea: boolean;
  measurementMode: MeasurementMode | null;
  measurementPoints: readonly GeoPosition[];
  onMode: (mode: MeasurementMode) => void;
  onUndo: () => void;
  onClear: () => void;
  onRecenter: () => void;
}

export function ResearchMapTools({ features, hasArea, measurementMode, measurementPoints, onMode, onUndo, onClear, onRecenter }: ResearchMapToolsProps) {
  return <div className="absolute inset-x-3 top-3 rounded-lg border border-white/20 bg-slate-950/95 p-2 text-xs text-slate-200 shadow-lg">
        <div className="flex flex-wrap gap-1">
          {(['distance', 'area'] as const).map((mode) => <button key={mode} type="button" aria-pressed={measurementMode === mode} onClick={() => onMode(mode)} className="rounded px-2 py-1 capitalize hover:bg-white/10 aria-pressed:bg-cyan-300 aria-pressed:text-slate-950">Measure {mode}</button>)}
          {measurementMode && <><button type="button" onClick={onUndo} disabled={!measurementPoints.length} className="rounded px-2 py-1 hover:bg-white/10 disabled:opacity-40">Undo point</button><button type="button" onClick={onClear} className="rounded px-2 py-1 hover:bg-white/10">Clear</button></>}
          <button type="button" onClick={onRecenter} className="ml-auto rounded border border-white/20 px-2 py-1 font-semibold hover:bg-white/10">{hasArea ? 'Recenter area' : 'Recenter India'}</button>
        </div>
        {features.length > 0 && <details className="mt-1"><summary className="cursor-pointer text-cyan-200">Map legend</summary><p className="mt-1 leading-5">Colours identify layers. Dashed outline: approximate geography; dotted outline: crosses or touches boundary. Proposed or consultation records use a dashed outline. Lists and details give exact labels.</p><ul className="mt-1 flex flex-wrap gap-x-3">{Array.from(new Set(features.map((feature) => feature.layerId))).map((id) => <li key={id} className="flex items-center gap-1"><span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: researchLayerColor(id) }} />{RESEARCH_LAYERS.find((layer) => layer.id === id)?.name ?? id}</li>)}</ul></details>}
        {measurementMode && <p role="status" className="mt-1 leading-5">{measurementPoints.length} points · {measurementLabel(measurementMode, measurementPoints)} Not a survey. Escape exits.</p>}
  </div>;
}
