'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { parseSearchIntent, type SearchKind, type SearchLocation } from '@/server/boundaries';
import type {
  AreaSearchResult,
  AreaCatalogEntry,
  AreaSelection,
  GeoPosition,
  LayerCoverage,
  LayerId,
  LayerQueryRequest,
  LayerQueryResponse,
  ResearchFeature,
  ResearchMode
} from '@/types/research';
import { AreaSearch, type AreaSearchSource } from './AreaSearch';
import { EvidencePanel } from './EvidencePanel';
import { EvidenceList, evidenceRowId } from './EvidenceList';
import { LayerCatalog, type LayerCoverageView } from './LayerCatalog';
import { DevelopmentEvidenceControls } from './DevelopmentEvidenceControls';
import type { PlanningSummary } from '@/domain/planningSummary';
import { BengaluruDocuments } from './BengaluruDocuments';
import { resolvePlanArea } from '@/domain/planArea.mjs';
import { refineFeatures, validateRefinement } from '@/domain/refinement';
import { evidenceExport, observationFreshness } from '@/domain/evidenceExport';
import { validateEditableAreaGeometry } from '@/utils/researchGeometry';
import { canMapFeature, developmentStages, evidenceForStage, type DevelopmentStage } from '@/domain/neighborhoodEvidence';

const ResearchMap = dynamic(() => import('./ResearchMap').then((module) => module.ResearchMap), {
  ssr: false,
  loading: () => <div className="min-h-[480px] bg-slate-950" aria-label="Loading research map" />
});

type ModeData<T> = Record<ResearchMode, T>;

const initialFeatures: ModeData<readonly ResearchFeature[]> = { current: [], future: [] };
const initialCoverage: ModeData<Record<string, LayerCoverageView>> = { current: {}, future: {} };
const initialCatalog: ModeData<Record<string, AreaCatalogEntry>> = { current: {}, future: {} };
type CachedLayerData = {
  readonly features: readonly ResearchFeature[];
  readonly coverage: Record<string, LayerCoverageView>;
  readonly expiresAt: number;
};

interface AreaSearchResponse {
  readonly results: AreaSearchResult[];
  readonly source: AreaSearchSource | null;
  readonly locations: SearchLocation[];
}

function safeSearchSource(value: unknown): AreaSearchSource | null {
  if (!value || typeof value !== 'object') return null;
  const { name, url, attribution } = value as Record<string, unknown>;
  if (
    typeof name !== 'string' || !name.trim() ||
    typeof url !== 'string' || !url.trim() ||
    typeof attribution !== 'string' || !attribution.trim()
  ) return null;

  try {
    const parsedUrl = new URL(url);
    if (
      (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') ||
      parsedUrl.username || parsedUrl.password
    ) return null;
  } catch {
    return null;
  }

  return { name: name.trim(), url: url.trim(), attribution: attribution.trim() };
}

function searchResponseFrom(payload: unknown): AreaSearchResponse {
  if (Array.isArray(payload)) return { results: payload as AreaSearchResult[], source: null, locations: [] };
  if (payload && typeof payload === 'object' && Array.isArray((payload as { results?: unknown }).results)) {
    return {
      results: (payload as { results: AreaSearchResult[] }).results,
      locations: Array.isArray((payload as { locations?: unknown }).locations) ? (payload as { locations: SearchLocation[] }).locations : [],
      source: safeSearchSource((payload as { source?: unknown }).source)
    };
  }
  return { results: [], source: null, locations: [] };
}

function coverageViews(layers: readonly { coverage: LayerCoverage }[]): Record<string, LayerCoverageView> {
  return Object.fromEntries(layers.map((layer) => [layer.coverage.layerId, {
    level: layer.coverage.level,
    message: layer.coverage.message,
    truncated: layer.coverage.truncated, generatedAt: layer.coverage.generatedAt,
    sourcesChecked: layer.coverage.sourcesChecked, sourcesSucceeded: layer.coverage.sourcesSucceeded
  }]));
}

async function layerRequestError(response: Response): Promise<string> {
  const payload: unknown = await response.json().catch(() => null);
  if (payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string') {
    return (payload as { error: string }).error;
  }
  return 'Layer research request failed.';
}

function hasSameBoundary(left: AreaSelection, right: AreaSelection): boolean {
  return left.id === right.id &&
    left.bbox.every((coordinate, index) => coordinate === right.bbox[index]) &&
    left.geometry.type === right.geometry.type &&
    JSON.stringify(left.geometry.coordinates) === JSON.stringify(right.geometry.coordinates);
}

export function ResearchWorkspace() {
  const [searchResults, setSearchResults] = useState<AreaSearchResult[]>([]);
  const [locations, setLocations] = useState<SearchLocation[]>([]);
  const [mapLocation, setMapLocation] = useState<SearchLocation | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [searchSource, setSearchSource] = useState<AreaSearchSource | null>(null);
  const [pendingArea, setPendingArea] = useState<AreaSearchResult | null>(null);
  const [confirmedArea, setConfirmedArea] = useState<AreaSelection | null>(null);
  const [areaConfirmation, setAreaConfirmation] = useState(0);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [mode, setMode] = useState<ResearchMode>('current');
  const [stage, setStage] = useState<DevelopmentStage | null>(null);
  const [selectedLayerIds, setSelectedLayerIds] = useState<ModeData<readonly LayerId[]>>({ current: [], future: [] });
  const [loadingLayerIds, setLoadingLayerIds] = useState<readonly LayerId[]>([]);
  const [featuresByMode, setFeaturesByMode] = useState<ModeData<readonly ResearchFeature[]>>(initialFeatures);
  const [coverageByMode, setCoverageByMode] = useState<ModeData<Record<string, LayerCoverageView>>>(initialCoverage);
  const [catalogByMode, setCatalogByMode] = useState<ModeData<Record<string, AreaCatalogEntry>>>(initialCatalog);
  const [queryRevision, setQueryRevision] = useState(0);
  const [freshnessNow, setFreshnessNow] = useState(() => Date.now());
  const [queryFailure, setQueryFailure] = useState<string | null>(null);
  const [layerError, setLayerError] = useState<string | null>(null);
  const [planSummary, setPlanSummary] = useState<PlanningSummary>({ status: 'unchecked', citations: [] });
  const [refinement, setRefinement] = useState<AreaSelection | null>(null);
  const [isRefining, setIsRefining] = useState(false);
  const [isFreeDraw, setIsFreeDraw] = useState(false);
  const [locateRequest, setLocateRequest] = useState<{ feature: ResearchFeature; sequence: number } | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<ResearchFeature | null>(null);
  const [isEditingBoundary, setIsEditingBoundary] = useState(false);
  const [draftBoundary, setDraftBoundary] = useState<readonly GeoPosition[]>([]);
  const [showDraftPreview, setShowDraftPreview] = useState(true);
  const [isSavingBoundary, setIsSavingBoundary] = useState(false);
  const [boundaryError, setBoundaryError] = useState<string | null>(null);
  const boundarySaveRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const layerAbortRef = useRef<AbortController | null>(null);
  const catalogAbortRef = useRef<AbortController | null>(null);
  const layerCacheRef = useRef(new Map<string, CachedLayerData>());
  const confirmedAreaId = confirmedArea?.id ?? null;

  useEffect(() => () => {
    boundarySaveRef.current?.abort();
    searchAbortRef.current?.abort();
    layerAbortRef.current?.abort();
    catalogAbortRef.current?.abort();
    layerCacheRef.current.clear();
  }, []);

  const searchAreas = useCallback(async (query: string, kind?: SearchKind) => {
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setIsSearching(true);
    setSearchError(null);
    setHasSearched(true);
    setPendingArea(null);
    setSearchResults([]);
    setLocations([]);
    setSearchSource(null);
    const intent = parseSearchIntent(query, kind);
    if (intent.valid && intent.kind === 'coordinates' && intent.coordinates) {
      setLocations([{ id: 'local:coordinates', displayName: 'Entered coordinates', coordinates: intent.coordinates }]);
      setIsSearching(false);
      return;
    }
    if (!intent.valid) {
      setSearchError(intent.error);
      setIsSearching(false);
      return;
    }

    try {
      const params = new URLSearchParams({ q: query });
      if (kind) params.set('kind', kind);
      const response = await fetch(`/api/areas/search?${params}`, { signal: controller.signal });
      if (!response.ok) throw new Error('Area search was unavailable.');
      const payload: unknown = await response.json();
      if (!controller.signal.aborted) {
        const searchResponse = searchResponseFrom(payload);
        setSearchResults(searchResponse.results);
        setLocations(searchResponse.locations);
        setSearchSource(searchResponse.source);
      }
    } catch (error) {
      if (!controller.signal.aborted) setSearchError(error instanceof Error ? error.message : 'Area search failed.');
    } finally {
      if (!controller.signal.aborted) setIsSearching(false);
    }
  }, []);

  const resetBoundaryEdit = useCallback(() => {
    boundarySaveRef.current?.abort();
    boundarySaveRef.current = null;
    setIsSavingBoundary(false);
    setIsEditingBoundary(false);
    setIsRefining(false);
    setIsFreeDraw(false);
    setDraftBoundary([]);
    setShowDraftPreview(true);
    setBoundaryError(null);
  }, []);

  const confirmArea = useCallback(() => {
    if (!pendingArea) return;
    setPendingArea(null);
    setLocalNotice(null);
    setRefinement(null);
    setLocateRequest(null);
    resetBoundaryEdit();
    if (confirmedArea && hasSameBoundary(confirmedArea, pendingArea)) return;
    setPlanSummary({ status: 'unchecked', citations: [] });
    setQueryFailure(null);

    layerAbortRef.current?.abort();
    catalogAbortRef.current?.abort();
    setConfirmedArea(pendingArea);
    setAreaConfirmation((confirmation) => confirmation + 1);
    setSelectedFeature(null);
    setFeaturesByMode(initialFeatures);
    setCoverageByMode(initialCoverage);
    setCatalogByMode(initialCatalog);
    layerCacheRef.current.clear();
    setLayerError(null);
    setLoadingLayerIds(selectedLayerIds[mode]);
  }, [confirmedArea, mode, pendingArea, resetBoundaryEdit, selectedLayerIds]);

  const startBoundaryEdit = useCallback(() => {
    if (isEditingBoundary) return;
    setDraftBoundary([]);
    setBoundaryError(null);
    setIsEditingBoundary(true);
  }, [isEditingBoundary]);

  const addBoundaryPoint = useCallback((point: GeoPosition) => {
    if (boundarySaveRef.current) return;
    setDraftBoundary((previous) => [...previous, point]);
    setBoundaryError(null);
  }, []);

  const undoBoundaryPoint = useCallback(() => {
    if (boundarySaveRef.current) return;
    setDraftBoundary((previous) => previous.slice(0, -1));
    setBoundaryError(null);
  }, []);

  const finishBoundaryEdit = useCallback(async () => {
    if (boundarySaveRef.current) return;
    if (draftBoundary.length < 3) {
      setBoundaryError('Add at least three boundary points before finishing.');
      return;
    }
    const geometry = {
      type: 'Polygon' as const,
      coordinates: [[...draftBoundary, draftBoundary[0]]],
    };
    if (isRefining && confirmedArea) {
      if (!validateRefinement(geometry, confirmedArea.geometry)) {
        setBoundaryError('The refinement must be valid and strictly inside the parent boundary, including its holes.');
        return;
      }
      const validation = validateEditableAreaGeometry(geometry);
      if (!validation.valid) return;
      setRefinement({ ...confirmedArea, id: 'local:refinement', name: 'Temporary refinement', displayName: `Temporary refinement of ${confirmedArea.displayName}`, geometry, bbox: validation.bbox, boundary: { sourceType: 'user', confidence: 'low', editable: true } });
      setSelectedFeature(null); setLocateRequest(null);
      resetBoundaryEdit();
      return;
    }
    if (isFreeDraw || !confirmedArea || confirmedArea.id === 'local:session') {
      const validation = validateEditableAreaGeometry(geometry);
      if (!validation.valid) { setBoundaryError(`Boundary geometry is not acceptable: ${validation.reason}.`); return; }
      layerAbortRef.current?.abort();
      catalogAbortRef.current?.abort();
      setRefinement(null); setLocateRequest(null); setPlanSummary({ status: 'unchecked', citations: [] }); setQueryFailure(null);
      setConfirmedArea({ id: 'local:session', name: 'Temporary drawn area', displayName: 'Temporary drawn area', countryCode: 'in', source: { name: 'User-drawn boundary', url: 'https://github.com/nirmalhk7/basera' }, boundary: { sourceType: 'user', confidence: 'low', editable: true }, geometry, bbox: validation.bbox });
      setSelectedLayerIds({ current: [], future: [] });
      setFeaturesByMode(initialFeatures); setCoverageByMode(initialCoverage); setCatalogByMode(initialCatalog);
      layerCacheRef.current.clear(); setSelectedFeature(null); setLayerError(null); setLoadingLayerIds([]);
      setLocalNotice('Temporary area confirmed for 15 minutes in this tab. No sources were queried for it; layer research is unavailable.');
      resetBoundaryEdit();
      return;
    }
    const controller = new AbortController();
    boundarySaveRef.current = controller;
    setIsSavingBoundary(true);
    setBoundaryError(null);
    try {
      const response = await fetch('/api/areas/boundary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: confirmedArea.displayName, geometry }),
        signal: controller.signal,
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok || !payload || typeof payload !== 'object' || !('area' in payload)) {
        throw new Error(payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
          ? (payload as { error: string }).error
          : 'Boundary could not be saved.');
      }
      if (controller.signal.aborted) return;
      const nextArea = (payload as { area: AreaSelection }).area;
      setRefinement(null); setLocateRequest(null); setPlanSummary({ status: 'unchecked', citations: [] }); setQueryFailure(null);
      layerAbortRef.current?.abort();
      setConfirmedArea(nextArea);
      setSelectedLayerIds({ current: [], future: [] });
      setFeaturesByMode(initialFeatures);
      setCoverageByMode(initialCoverage);
      setCatalogByMode(initialCatalog);
      layerCacheRef.current.clear();
      setSelectedFeature(null);
      setLoadingLayerIds([]);
      setLayerError(null);
      resetBoundaryEdit();
    } catch (error) {
      if (!controller.signal.aborted) {
        setBoundaryError(error instanceof Error ? error.message : 'Boundary could not be saved.');
      }
    } finally {
      if (boundarySaveRef.current === controller) {
        boundarySaveRef.current = null;
        setIsSavingBoundary(false);
      }
    }
  }, [confirmedArea, draftBoundary, isFreeDraw, isRefining, resetBoundaryEdit]);

  useEffect(() => {
    if (!confirmedAreaId || confirmedAreaId === 'local:session') {
      catalogAbortRef.current?.abort();
      return;
    }
    catalogAbortRef.current?.abort();
    const controller = new AbortController();
    catalogAbortRef.current = controller;
    void (async () => {
      try {
        const response = await fetch(`/api/areas/catalog?areaId=${encodeURIComponent(confirmedAreaId)}&mode=${mode}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Area layer catalog is unavailable.');
        const payload: unknown = await response.json();
        if (!controller.signal.aborted && payload && typeof payload === 'object' && Array.isArray((payload as { layers?: unknown }).layers)) {
          const layers = (payload as { layers: AreaCatalogEntry[] }).layers;
          setCatalogByMode((previous) => ({
            ...previous,
            [mode]: Object.fromEntries(layers.map((entry) => [entry.layerId, entry])),
          }));
        }
      } catch (error) {
        if (!controller.signal.aborted) setLayerError(error instanceof Error ? error.message : 'Area layer catalog is unavailable.');
      }
    })();
    return () => controller.abort();
  }, [areaConfirmation, confirmedAreaId, mode]);

  const toggleLayer = useCallback((layerId: LayerId) => {
    if (!confirmedArea || confirmedArea.id === 'local:session') return;
    if (queryFailure) layerCacheRef.current.clear();
    const active = selectedLayerIds[mode];
    const next = active.includes(layerId) ? active.filter((id) => id !== layerId) : [...active, layerId];
    setSelectedFeature(null);
    setLoadingLayerIds(next);
    if (next.length === 0) {
      setFeaturesByMode((existing) => ({ ...existing, [mode]: [] }));
      setLayerError(null);
      setQueryFailure(null);
    }
    setSelectedLayerIds((previous) => ({ ...previous, [mode]: next }));
  }, [confirmedArea, mode, queryFailure, selectedLayerIds]);

  useEffect(() => {
    const layerIds = selectedLayerIds[mode];
    if (!confirmedAreaId || layerIds.length === 0) {
      layerAbortRef.current?.abort();
      return;
    }

    layerAbortRef.current?.abort();
    const controller = new AbortController();
    layerAbortRef.current = controller;
    const request: LayerQueryRequest = { areaId: confirmedAreaId, mode, layerIds };
    const cacheKey = [confirmedAreaId, mode, [...layerIds].sort().join(','), 'catalog-v1'].join('|');
    const cached = layerCacheRef.current.get(cacheKey);
    if (cached && cached.expiresAt <= Date.now()) layerCacheRef.current.delete(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      setFeaturesByMode((previous) => ({ ...previous, [mode]: cached.features }));
      setCoverageByMode((previous) => ({ ...previous, [mode]: cached.coverage }));
      setLayerError(null);
      setLoadingLayerIds([]);
      return () => controller.abort();
    }

    void (async () => {
      setLayerError(null);
      try {
        const response = await fetch('/api/layers/query', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
          signal: controller.signal
        });
        if (!response.ok) throw new Error(await layerRequestError(response));
        const payload = await response.json() as LayerQueryResponse;
        if (controller.signal.aborted) return;
        setLayerError(null);
        setQueryFailure(null);
        if (confirmedArea && !hasSameBoundary(confirmedArea, payload.area)) {
          setPlanSummary({ status: 'unchecked', citations: [] });
          setRefinement(null);
          setLocateRequest(null);
          setSelectedFeature(null);
          layerCacheRef.current.clear();
          setFeaturesByMode(initialFeatures);
          setCoverageByMode(initialCoverage);
          setCatalogByMode(initialCatalog);
          setAreaConfirmation((value) => value + 1);
        }
        setConfirmedArea((previous) => previous && hasSameBoundary(previous, payload.area) ? previous : payload.area);
        const features = payload.layers.flatMap((layer) => layer.features);
        const coverage = coverageViews(payload.layers);
        if (payload.layers.every(({ coverage: layerCoverage }) => !layerCoverage.retryable)) {
          if (layerCacheRef.current.size >= 20 && !layerCacheRef.current.has(cacheKey)) {
            const oldest = layerCacheRef.current.keys().next().value;
            if (oldest) layerCacheRef.current.delete(oldest);
          }
          layerCacheRef.current.set(cacheKey, { features, coverage, expiresAt: Date.now() + 30_000 });
        }
        setFeaturesByMode((previous) => ({ ...previous, [mode]: features }));
        setCoverageByMode((previous) => ({ ...previous, [mode]: coverage }));
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : 'Layer research request failed.';
          setLayerError(message);
          setQueryFailure(message);
        }
      } finally {
        if (!controller.signal.aborted) setLoadingLayerIds([]);
      }
    })();

    return () => controller.abort();
  }, [areaConfirmation, confirmedArea, confirmedAreaId, mode, selectedLayerIds, queryRevision]);

  useEffect(() => {
    if (confirmedArea?.id !== 'local:session') return;
    const expiresAt = Date.now() + 15 * 60 * 1000;
    const expire = () => {
      if (Date.now() < expiresAt) return;
      setConfirmedArea(null);
      setLocalNotice('Temporary area expired. Draw and confirm a new area to continue.');
    };
    const timer = window.setTimeout(expire, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', expire);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', expire); };
  }, [confirmedArea]);

  useEffect(() => {
    if (!refinement) return;
    const expiresAt = Date.now() + 15 * 60 * 1000;
    const expire = () => { if (Date.now() >= expiresAt) { setRefinement(null); setSelectedFeature(null); setLocalNotice('Temporary refinement expired; showing parent evidence.'); } };
    const timer = window.setTimeout(expire, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', expire);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', expire); };
  }, [refinement]);

  useEffect(() => {
    const timer = window.setInterval(() => setFreshnessNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);

  const activeLayers = selectedLayerIds[mode];
  const parentFeatures = featuresByMode[mode].filter(({ layerId }) => activeLayers.includes(layerId));
  const activeFeatures = refinement ? refineFeatures(parentFeatures, refinement.geometry) : parentFeatures;
  const stageEvidence = stage ? evidenceForStage(activeFeatures, stage) : null;
  const hasPlanningSummary = mode === 'future' && !!confirmedArea && resolvePlanArea(confirmedArea.name) === 'bengaluru' && planSummary.status !== 'unchecked';
  const canExport = activeLayers.length > 0 || hasPlanningSummary;

  function downloadSummary() {
    if (!confirmedArea || refinement || confirmedArea.id === 'local:session' || !canExport || loadingLayerIds.length || layerError || queryFailure) return;
    const planning = mode === 'future' && resolvePlanArea(confirmedArea.name) === 'bengaluru' ? planSummary : undefined;
    const data = evidenceExport(confirmedArea, mode, activeLayers, coverageByMode[mode], activeFeatures, planning);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'basera-source-summary.json';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function chooseMode(candidate: ResearchMode) {
    if (candidate === mode) return;
    setRefinement(null);
    setLocateRequest(null);
    setPlanSummary({ status: 'unchecked', citations: [] });
    setQueryFailure(null);
    setMode(candidate);
    setSelectedFeature(null);
    setLayerError(null);
    setLoadingLayerIds(confirmedArea ? selectedLayerIds[candidate] : []);
  }

  function inspectStageRecord(feature: ResearchFeature) {
    setSelectedFeature(feature);
    requestAnimationFrame(() => document.getElementById('evidence-title')?.focus());
  }

  function chooseStage(candidate: DevelopmentStage) {
    if (isEditingBoundary) return;
    const next = developmentStages.find(({ key }) => key === candidate);
    if (next) {
      if (candidate !== stage) setSelectedFeature(null);
      setStage(candidate);
      chooseMode(next.mode);
    }
  }

  return (
    <main className="h-dvh overflow-y-auto bg-slate-950 text-slate-100 lg:overflow-hidden">
      <div className="border-b border-white/10 bg-slate-950/90 px-5 py-4 backdrop-blur xl:px-7">
        <p className="text-[10px] font-bold tracking-[0.26em] text-cyan-300/80 uppercase">Basera · Phase 1</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="text-xl font-semibold tracking-tight text-white">Geospatial research workspace</h1><p className="mt-1 text-sm text-slate-400">Area-bound evidence, returned only by connected sources.</p></div>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/city-plans" className="text-sm font-medium text-cyan-300 underline underline-offset-4">City plans and property checks</Link>
            <div className="flex rounded-lg border border-white/10 bg-white/[0.03] p-1" aria-label="Research time mode">
              {(['current', 'future'] as const).map((candidate) => <button key={candidate} type="button" disabled={isEditingBoundary} onClick={() => { setStage(null); chooseMode(candidate); }} aria-pressed={mode === candidate} className={`rounded-md px-3 py-1.5 text-xs font-bold capitalize transition ${mode === candidate ? 'bg-cyan-400 text-slate-950' : 'text-slate-400 hover:text-white'}`}>{candidate}</button>)}
            </div>
          </div>
        </div>
      </div>

      <div className="grid min-h-[calc(100vh-105px)] grid-cols-1 lg:h-[calc(100vh-105px)] lg:min-h-0 lg:grid-cols-[300px_minmax(0,1fr)_280px] xl:grid-cols-[340px_minmax(0,1fr)_300px]">
        <aside className="order-2 border-r border-white/10 bg-slate-900/35 lg:order-1 lg:max-h-[calc(100vh-105px)] lg:overflow-y-auto">
          <AreaSearch locations={locations} onSelectLocation={(location) => { setMapLocation(location); setPendingArea(null); }} onDrawLocal={isEditingBoundary ? undefined : () => { if (mapLocation) setMapLocation({ ...mapLocation }); startBoundaryEdit(); setIsFreeDraw(true); }} results={searchResults} source={searchSource} isSearching={isSearching} error={searchError} selectedArea={pendingArea} confirmedArea={confirmedArea} hasSearched={hasSearched} onSearch={searchAreas} onSelect={setPendingArea} onConfirm={confirmArea} onCancel={() => setPendingArea(null)} onEditBoundary={startBoundaryEdit} />
          {mode === 'future' && confirmedArea && confirmedArea.id !== 'local:session' && resolvePlanArea(confirmedArea.name) === 'bengaluru' && <BengaluruDocuments key={`${confirmedArea.id}:${areaConfirmation}`} onSummary={setPlanSummary} />}
          <DevelopmentEvidenceControls stage={stage} onStage={chooseStage} onMap={stageEvidence?.onMap ?? []} offMap={stageEvidence?.offMap ?? []} onSelect={inspectStageRecord} confirmed={!!confirmedArea} />
          {confirmedArea && confirmedArea.id !== 'local:session' && <div className="px-5 py-3"><button type="button" onClick={downloadSummary} disabled={isEditingBoundary || !!refinement || !canExport || !!loadingLayerIds.length || !!layerError || !!queryFailure} className="rounded-md border border-cyan-300/30 px-3 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-40">Download source summary</button><p className="mt-1 text-xs text-slate-400">JSON contains source links and coverage, not feature text or geometry. Created in this tab.</p></div>}
          {confirmedArea && confirmedArea.id !== 'local:session' && activeLayers.some((id) => (coverageByMode[mode][id]?.sourcesSucceeded?.length ?? 0) > 0) && !isEditingBoundary && !loadingLayerIds.length && !layerError && !queryFailure && <div className="px-5 pb-3">{refinement ? <><p className="text-xs leading-5 text-amber-200">Filtered already-returned parent records only. Parent coverage and caps still apply; no new query. Records without geometry are excluded. Expires in 15 minutes.</p><button type="button" className="mt-2 text-xs text-cyan-200 underline" onClick={() => { setRefinement(null); setSelectedFeature(null); setLocateRequest(null); }}>Return to parent area</button></> : <button type="button" onClick={() => { startBoundaryEdit(); setIsRefining(true); }} className="rounded border border-amber-300/40 px-3 py-2 text-xs text-amber-100">Refine returned evidence</button>}</div>}
          {activeLayers.length > 0 && !isEditingBoundary && <div className="px-5 pb-3"><p role="status" className="text-xs text-slate-300">{queryFailure ? 'Latest layer request failed; any displayed markers and coverage are from a previous response. ' : ''}Observation freshness: {activeLayers.map((id) => observationFreshness(coverageByMode[mode][id], parentFeatures.filter((feature) => feature.layerId === id), freshnessNow)).includes('stale') ? 'stale' : activeLayers.some((id) => observationFreshness(coverageByMode[mode][id], parentFeatures.filter((feature) => feature.layerId === id), freshnessNow) === 'unknown') ? 'unknown' : 'within 30 seconds'}. Source timestamps remain in the summary.</p><button type="button" disabled={!!refinement || !!loadingLayerIds.length} onClick={() => { layerCacheRef.current.clear(); setSelectedFeature(null); setLoadingLayerIds(activeLayers); setQueryRevision((value) => value + 1); }} className="mt-1 text-xs text-cyan-200 underline disabled:opacity-40">Refresh selected layers</button></div>}
          <EvidenceList coverage={coverageByMode[mode]} layerIds={activeLayers} key={`${confirmedAreaId}:${mode}:${stage ?? 'all'}`} features={loadingLayerIds.length ? [] : stageEvidence ? [...stageEvidence.onMap, ...stageEvidence.offMap] : activeFeatures} selectedFeature={selectedFeature} onSelect={inspectStageRecord} />
          <LayerCatalog
            mode={mode}
            disabled={isEditingBoundary || !!refinement || !confirmedArea || confirmedArea.id === 'local:session'}
            selectedLayerIds={activeLayers}
            loadingLayerIds={loadingLayerIds}
            coverageByLayer={coverageByMode[mode]}
            catalogByLayer={catalogByMode[mode]}
            onToggle={toggleLayer}
          />
          {localNotice && <p role="status" className="px-5 pb-3 text-sm text-amber-200">{localNotice}</p>}
          {boundaryError ? <p role="alert" className="px-5 pb-3 text-sm text-rose-300">{boundaryError}</p> : null}
          {layerError ? <p role="alert" className="px-5 pb-5 text-sm text-rose-300">{layerError}</p> : null}
        </aside>
        <div className="order-1 lg:order-2"><ResearchMap queryFailure={queryFailure} location={mapLocation} area={refinement ?? confirmedArea} locateRequest={locateRequest} features={stageEvidence?.onMap ?? activeFeatures.filter(canMapFeature)} selectedFeatureId={selectedFeature?.id ?? null} selectedFeatureLayerId={selectedFeature?.layerId ?? null} onSelectFeature={setSelectedFeature} isEditingBoundary={isEditingBoundary} isRefining={isRefining} isFreeDraw={isFreeDraw} draftBoundary={draftBoundary} showDraftPreview={showDraftPreview} isSavingBoundary={isSavingBoundary} onBoundaryPoint={addBoundaryPoint} onUndoBoundaryPoint={undoBoundaryPoint} onShowDraftPreviewChange={setShowDraftPreview} onFinishBoundary={finishBoundaryEdit} onCancelBoundary={resetBoundaryEdit} /></div>
        <div id="selected-map-evidence" className="order-3"><EvidencePanel feature={selectedFeature} areaLabel={(refinement ?? confirmedArea)?.displayName} onLocate={selectedFeature && canMapFeature(selectedFeature) && !isEditingBoundary && (stageEvidence?.onMap ?? activeFeatures.filter(canMapFeature)).some((feature) => feature.id === selectedFeature.id && feature.layerId === selectedFeature.layerId) ? () => setLocateRequest((previous) => ({ feature: selectedFeature, sequence: (previous?.sequence ?? 0) + 1 })) : undefined} onReturn={selectedFeature ? () => (document.getElementById(evidenceRowId(selectedFeature)) ?? document.getElementById('evidence-filter'))?.focus() : undefined} /></div>
      </div>
    </main>
  );
}
