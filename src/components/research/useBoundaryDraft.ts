import { useCallback, useEffect, useRef, useState } from 'react';
import { validateRefinement } from '@/domain/refinement';
import type { AreaSelection, GeoPosition } from '@/types/research';
import { prepareBoundary, saveBoundary } from './saveBoundary';

export type BoundaryEditMode = 'edit' | 'draw' | 'refine';
type ValidBoundary = Extract<ReturnType<typeof prepareBoundary>, { valid: true }>;

type BoundaryCommit = { area: AreaSelection; kind: 'saved' | 'temporary' | 'refinement' };
type BoundaryResult = BoundaryCommit | { error: string };

const userBoundary = { sourceType: 'user', confidence: 'low', editable: true } as const;

function localBoundary({ geometry, bbox }: ValidBoundary, parent: AreaSelection | null): BoundaryResult {
  const geometryData = { geometry, bbox, boundary: userBoundary };
  if (parent) {
    if (!validateRefinement(geometry, parent.geometry)) {
      return { error: 'The refinement must be valid and strictly inside the parent boundary, including its holes.' } as const;
    }
    const area: AreaSelection = { ...parent, ...geometryData, id: 'local:refinement', name: 'Temporary refinement', displayName: `Temporary refinement of ${parent.displayName}` };
    return { area, kind: 'refinement' } as const;
  }
  const area: AreaSelection = {
    ...geometryData, id: 'local:session', name: 'Temporary drawn area', displayName: 'Temporary drawn area', countryCode: 'in',
    source: { name: 'User-drawn boundary', url: 'https://github.com/nirmalhk7/basera' },
  };
  return { area, kind: 'temporary' } as const;
}

function draftTarget(mode: BoundaryEditMode, area: AreaSelection | null) {
  if (mode === 'refine') return { kind: 'local', parent: area } as const;
  if (mode === 'edit' && area && area.id !== 'local:session') return { kind: 'remote', area } as const;
  return { kind: 'local', parent: null } as const;
}

function useBoundarySave() {
  const [saving, setSaving] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  const cancelSave = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
    setSaving(false);
  }, []);

  async function save(area: AreaSelection, { geometry }: ValidBoundary): Promise<BoundaryResult | null> {
    const request = new AbortController();
    pending.current = request;
    setSaving(true);
    try {
      const saved = await saveBoundary(area.displayName, geometry, request.signal);
      return request.signal.aborted ? null : { area: saved, kind: 'saved' } as const;
    } catch (error) {
      return request.signal.aborted ? null : { error: error instanceof Error ? error.message : 'Boundary could not be saved.' };
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setSaving(false);
      }
    }
  }

  return { pending, saving, cancelSave, save };
}

export function useBoundaryDraft(area: AreaSelection | null, onCommit: (result: BoundaryCommit) => void) {
  const [mode, setMode] = useState<BoundaryEditMode | null>(null);
  const [points, setPoints] = useState<readonly GeoPosition[]>([]);
  const [preview, setPreview] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { pending, saving, cancelSave, save } = useBoundarySave();

  const cancel = useCallback(() => {
    cancelSave();
    setMode(null);
    setPoints([]);
    setPreview(true);
    setError(null);
  }, [cancelSave]);

  function start(nextMode: BoundaryEditMode) {
    if (mode) return;
    setPoints([]);
    setError(null);
    setMode(nextMode);
  }

  const updatePoints = useCallback((update: (previous: readonly GeoPosition[]) => readonly GeoPosition[]) => {
    if (!pending.current) {
      setPoints(update);
      setError(null);
    }
  }, [pending]);

  async function finish() {
    if (!mode || pending.current) return;
    const prepared = prepareBoundary(points);
    if (!prepared.valid) {
      setError(prepared.error);
      return;
    }
    setError(null);
    const target = draftTarget(mode, area);
    const result = target.kind === 'remote' ? await save(target.area, prepared) : localBoundary(prepared, target.parent);
    if (!result) return;
    if ('area' in result) {
      onCommit(result);
      cancel();
    } else {
      setError(result.error);
    }
  }

  const addPoint = useCallback((point: GeoPosition) => updatePoints((previous) => [...previous, point]), [updatePoints]);
  const undoPoint = useCallback(() => updatePoints((previous) => previous.slice(0, -1)), [updatePoints]);

  return { mode, points, preview, setPreview, error, saving, finish, cancel, start, addPoint, undoPoint };
}
