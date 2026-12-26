import type { RefObject } from 'react';
import type L from 'leaflet';
import type { GeoPosition } from '@/types/research';
import { isValidAreaGeometry } from '@/utils/researchGeometry';

type Props = {
  title?: string; finishLabel?: string;
  mapRef: RefObject<L.Map | null>; draftBoundary: readonly GeoPosition[]; showDraftPreview: boolean;
  isSavingBoundary: boolean; onBoundaryPoint: (point: GeoPosition) => void;
  onShowDraftPreviewChange: (show: boolean) => void; onFinishBoundary: () => void;
  onUndoBoundaryPoint: () => void; onCancelBoundary: () => void;
};
function cannotFinish(points: readonly GeoPosition[], saving: boolean): boolean {
  if (saving) return true;
  if (points.length < 3) return true;
  return !isValidAreaGeometry({type:'Polygon', coordinates:[[...points, points[0]]]});
}
export function BoundaryEditor({ title = 'Edit boundary', finishLabel = 'Finish boundary', mapRef, draftBoundary, showDraftPreview, isSavingBoundary, onBoundaryPoint, onShowDraftPreviewChange, onFinishBoundary, onUndoBoundaryPoint, onCancelBoundary }: Props) {
  const addCenter = () => {
    const center = mapRef.current?.getCenter();
    if (center) onBoundaryPoint([center.lng, center.lat]);
  };
  return (
        <>
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 text-2xl font-bold text-amber-300">+</div>
        <div className="pointer-events-auto absolute inset-x-0 top-0 m-5 max-w-sm rounded-xl border border-amber-300/30 bg-slate-950/90 p-4 shadow-2xl backdrop-blur">
          <p className="text-sm font-semibold text-amber-100">{title}</p>
          <p className="mt-1 text-xs leading-5 text-slate-300">Click the map or pan it and add a point at the center crosshair. The boundary closes automatically once you add three points.</p>
          <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 text-xs font-semibold text-slate-200">
            <input type="checkbox" checked={showDraftPreview} onChange={(event) => onShowDraftPreviewChange(event.target.checked)} className="accent-amber-300" />
            Show draft preview
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={isSavingBoundary} onClick={addCenter} className="rounded-md border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 enabled:hover:bg-white/5 disabled:opacity-40">Add point at map center</button>
            <button type="button" onClick={onFinishBoundary} disabled={cannotFinish(draftBoundary, isSavingBoundary)} className="rounded-md bg-amber-300 px-3 py-2 text-xs font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40">{finishLabel}</button>
            <button type="button" onClick={onUndoBoundaryPoint} disabled={draftBoundary.length === 0 || isSavingBoundary} className="rounded-md border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 enabled:hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40">Undo last point</button>
            <button type="button" onClick={onCancelBoundary} className="rounded-md border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/5">Cancel</button>
          </div>
        </div>
        </>
  );
}
