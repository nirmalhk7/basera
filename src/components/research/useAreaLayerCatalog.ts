import { useCallback, useEffect, useRef, useState } from 'react';
import type { AreaCatalogEntry, ResearchMode } from '@/types/research';

const emptyCatalog: Record<ResearchMode, Record<string, AreaCatalogEntry>> = { current: {}, future: {} };

async function readAreaLayerCatalog(areaId: string, mode: ResearchMode, signal: AbortSignal) {
  const response = await fetch(`/api/areas/catalog?areaId=${encodeURIComponent(areaId)}&mode=${mode}`, { signal });
  if (!response.ok) throw new Error('Area layer catalog is unavailable.');
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object') return null;
  const { layers } = payload as { layers?: unknown };
  return Array.isArray(layers) ? layers as AreaCatalogEntry[] : null;
}

export function useAreaLayerCatalog(areaId: string | undefined, mode: ResearchMode, confirmation: number, onError: (message: string) => void) {
  const [catalogByMode, setCatalog] = useState(emptyCatalog);
  const active = useRef<AbortController | null>(null);
  const abortCatalog = useCallback(() => active.current?.abort(), []);
  const clearCatalog = useCallback(() => setCatalog(emptyCatalog), []);

  useEffect(() => {
    abortCatalog();
    if (!areaId) return;
    const request = new AbortController();
    active.current = request;
    void readAreaLayerCatalog(areaId, mode, request.signal).then((layers) => {
      if (request.signal.aborted || !layers) return;
      setCatalog((previous) => ({ ...previous, [mode]: Object.fromEntries(layers.map((entry) => [entry.layerId, entry])) }));
    }).catch((error: unknown) => {
      if (!request.signal.aborted) onError(error instanceof Error ? error.message : 'Area layer catalog is unavailable.');
    });
    return () => request.abort();
  }, [areaId, mode, confirmation, onError, abortCatalog]);

  return { catalogByMode, abortCatalog, clearCatalog };
}
