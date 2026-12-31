import type { AreaSelection, LayerId, LayerQueryRequest, LayerQueryResponse, LayerResult } from '@/types/research';
import { checkLayerArea, hasSameBoundary } from './areaResponse';

const CACHE_TTL_MS = 30_000;
const MAX_CACHED_LAYERS = 20;

type CachedLayer = {
  area: AreaSelection;
  result: LayerResult;
  expiresAt: number;
};

function layerKey(request: LayerQueryRequest, layerId: LayerId) {
  return `${request.areaId}|${request.mode}|${layerId}`;
}

async function fetchLayers(request: LayerQueryRequest, signal: AbortSignal): Promise<LayerQueryResponse> {
  signal.throwIfAborted();
  const response = await fetch('/api/layers/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    if (payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string') {
      throw new Error(payload.error);
    }
    throw new Error('Layer research request failed.');
  }
  const payload = await response.json() as LayerQueryResponse;
  signal.throwIfAborted();
  checkLayerArea(payload, request);
  const received = new Set(payload.layers.map(layer => layer.layerId));
  const coverageMatches = payload.layers.every(layer => layer.coverage.layerId === layer.layerId);
  if (!coverageMatches || payload.layers.length !== request.layerIds.length || request.layerIds.some(id => !received.has(id))) {
    throw new Error('Layer response does not match the requested layers.');
  }
  return payload;
}

function bySelection(layerIds: readonly LayerId[], results: LayerResult[]): LayerResult[] {
  return results.sort((a, b) => layerIds.indexOf(a.layerId) - layerIds.indexOf(b.layerId));
}

export class ResearchLayerCache {
  private readonly entries = new Map<string, CachedLayer>();

  clear() {
    this.entries.clear();
  }

  async query(request: LayerQueryRequest, signal: AbortSignal) {
    const cached: CachedLayer[] = [];
    const missing: LayerId[] = [];
    for (const id of request.layerIds) {
      const key = layerKey(request, id);
      const entry = this.entries.get(key);
      if (entry && entry.expiresAt > Date.now()) cached.push(entry);
      else {
        this.entries.delete(key);
        missing.push(id);
      }
    }
    if (missing.length === 0) {
      return { area: cached[0]?.area, layers: cached.map(entry => entry.result), fetched: [] };
    }

    let payload = await fetchLayers({ ...request, layerIds: missing }, signal);
    signal.throwIfAborted();
    const sameBoundary = cached.every(entry => hasSameBoundary(entry.area, payload.area));
    // A failed follow-up must not leave results for the superseded boundary reusable.
    if (!sameBoundary) this.clear();
    const canCombine = sameBoundary && cached.every(entry => entry.expiresAt > Date.now());
    if (!canCombine) payload = await fetchLayers(request, signal);
    const retained = canCombine ? cached.map(entry => entry.result) : [];
    const layers = bySelection(request.layerIds, [...retained, ...payload.layers]);
    return { area: payload.area, layers, fetched: payload.layers };
  }

  store(request: LayerQueryRequest, area: AreaSelection, layers: readonly LayerResult[]) {
    const expiresAt = Date.now() + CACHE_TTL_MS;
    for (const result of layers) {
      const key = layerKey(request, result.layerId);
      this.entries.delete(key);
      if (result.coverage.retryable) continue;
      if (this.entries.size >= MAX_CACHED_LAYERS) {
        const oldest = this.entries.keys().next();
        if (!oldest.done) this.entries.delete(oldest.value);
      }
      this.entries.set(key, { area, result, expiresAt });
    }
  }
}
