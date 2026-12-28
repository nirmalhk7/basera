'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import type { SearchLocation } from '@/server/boundaries';
import type {
  AreaSearchResult,
  AreaSelection,
  LayerCoverage,
  LayerId,
  LayerQueryRequest,
  LayerQueryResponse,
  ResearchFeature,
  ResearchMode
} from '@/types/research';
import { AreaSearch } from './AreaSearch';
import { EvidencePanel } from './EvidencePanel';
import { EvidenceList, evidenceRowId } from './EvidenceList';
import { LayerCatalog, type LayerCoverageView } from './LayerCatalog';
import { DevelopmentEvidenceControls } from './DevelopmentEvidenceControls';
import type { PlanningSummary } from '@/domain/planningSummary';
import { BengaluruDocuments } from './BengaluruDocuments';
import { resolvePlanArea } from '@/domain/planArea.mjs';
import { refineFeatures } from '@/domain/refinement';
import { evidenceExport } from '@/domain/evidenceExport';
import { canMapFeature, developmentStages, evidenceForStage, type DevelopmentStage } from '@/domain/neighborhoodEvidence';
import { useBoundaryDraft } from './useBoundaryDraft';
import { useWorkspaceSearch } from './useWorkspaceSearch';
import { useTemporaryScopeExpiry } from './useTemporaryScopeExpiry';
import { LayerFreshness } from './LayerFreshness';
import { useAreaLayerCatalog } from './useAreaLayerCatalog';
import { checkLayerArea } from './areaResponse';

const ResearchMap = dynamic(() => import('./ResearchMap').then((module) => module.ResearchMap), {
  ssr: false,
  loading: () => <div role="status" className="min-h-[480px] bg-slate-950" aria-label="Loading research map" />
});

const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverNotReady = () => false;

type ModeData<T> = Record<ResearchMode, T>;

const initialFeatures: ModeData<readonly ResearchFeature[]> = { current: [], future: [] };
const initialCoverage: ModeData<Record<string, LayerCoverageView>> = { current: {}, future: {} };
type CachedLayerData = {
  readonly features: readonly ResearchFeature[];
  readonly coverage: Record<string, LayerCoverageView>;
  readonly expiresAt: number;
};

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
  const ready = useSyncExternalStore(subscribeToHydration, clientReady, serverNotReady);
  const { searchResults, locations, searchSource, hasSearched, isSearching, searchError, searchAreas } = useWorkspaceSearch();
  const [mapLocation, setMapLocation] = useState<SearchLocation | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [pendingArea, setPendingArea] = useState<AreaSearchResult | null>(null);
  const [confirmedArea, setConfirmedArea] = useState<AreaSelection | null>(null);
  const [areaConfirmation, setAreaConfirmation] = useState(0);
  const [resolverRevision, setResolverRevision] = useState(0);
  const [mode, setMode] = useState<ResearchMode>('current');
  const [stage, setStage] = useState<DevelopmentStage | null>(null);
  const [selectedLayerIds, setSelectedLayerIds] = useState<ModeData<readonly LayerId[]>>({ current: [], future: [] });
  const [loadingLayerIds, setLoadingLayerIds] = useState<readonly LayerId[]>([]);
  const [featuresByMode, setFeaturesByMode] = useState<ModeData<readonly ResearchFeature[]>>(initialFeatures);
  const [coverageByMode, setCoverageByMode] = useState<ModeData<Record<string, LayerCoverageView>>>(initialCoverage);
  const [queryRevision, setQueryRevision] = useState(0);
  const [queryFailure, setQueryFailure] = useState<string | null>(null);
  const [layerError, setLayerError] = useState<string | null>(null);
  const [planSummary, setPlanSummary] = useState<PlanningSummary>({ status: 'unchecked', citations: [] });
  const [refinement, setRefinement] = useState<AreaSelection | null>(null);
  const [locateRequest, setLocateRequest] = useState<{ feature: ResearchFeature; sequence: number } | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<ResearchFeature | null>(null);
  const layerAbortRef = useRef<AbortController | null>(null);
  const layerCacheRef = useRef(new Map<string, CachedLayerData>());
  const confirmedAreaId = confirmedArea?.id ?? null;
  const researchArea = confirmedAreaId === 'local:session' ? null : confirmedArea;

  const { catalogByMode, abortCatalog, clearCatalog } = useAreaLayerCatalog(researchArea?.id, mode, areaConfirmation, setLayerError);

  useEffect(() => () => {
    layerAbortRef.current?.abort();
    layerCacheRef.current.clear();
  }, []);

  const draft = useBoundaryDraft(confirmedArea, ({ area, kind }) => {
    setLocateRequest(null);
    setSelectedFeature(null);
    if (kind === 'refinement') {
      setRefinement(area);
    } else {
      layerAbortRef.current?.abort();
      setConfirmedArea(area);
      setRefinement(null);
      setPlanSummary({ status: 'unchecked', citations: [] });
      setQueryFailure(null);
      setSelectedLayerIds({ current: [], future: [] });
      setFeaturesByMode(initialFeatures);
      setCoverageByMode(initialCoverage);
      clearCatalog();
      layerCacheRef.current.clear();
      setLayerError(null);
      setLoadingLayerIds([]);
      if (kind === 'temporary') {
        abortCatalog();
        setLocalNotice('Temporary area confirmed for 15 minutes in this tab. No sources were queried for it; layer research is unavailable.');
      }
    }
  });
  const isEditingBoundary = draft.mode !== null;
  const cancelBoundaryDraft = draft.cancel;

  const confirmArea = useCallback(() => {
    if (!pendingArea) return;
    setPendingArea(null);
    setLocalNotice(null);
    setRefinement(null);
    setLocateRequest(null);
    cancelBoundaryDraft();
    if (confirmedArea && hasSameBoundary(confirmedArea, pendingArea)) return;
    setPlanSummary({ status: 'unchecked', citations: [] });
    setQueryFailure(null);

    layerAbortRef.current?.abort();
    abortCatalog();
    setConfirmedArea(pendingArea);
    setAreaConfirmation((confirmation) => confirmation + 1);
    setSelectedFeature(null);
    setFeaturesByMode(initialFeatures);
    setCoverageByMode(initialCoverage);
    clearCatalog();
    layerCacheRef.current.clear();
    setLayerError(null);
    setLoadingLayerIds(selectedLayerIds[mode]);
  }, [confirmedArea, mode, pendingArea, cancelBoundaryDraft, selectedLayerIds, abortCatalog, clearCatalog]);

  const toggleLayer = useCallback((layerId: LayerId) => {
    if (!researchArea) return;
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
  }, [researchArea, mode, queryFailure, selectedLayerIds]);

  const adoptLayerBoundary = useEffectEvent((area: AreaSelection) => {
    if (!confirmedArea || !hasSameBoundary(confirmedArea, area)) {
      // A resolver can revise the geometry without changing the area ID.
      layerCacheRef.current.clear();
      setFeaturesByMode(initialFeatures);
      setCoverageByMode(initialCoverage);
      setSelectedFeature(null);
      setLocateRequest(null);
      setRefinement(null);
      setPlanSummary({ status: 'unchecked', citations: [] });
      clearCatalog();
      setResolverRevision((value) => value + 1);
      setConfirmedArea(area);
    }
  });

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
        checkLayerArea(payload, request);
        const features = payload.layers.flatMap((layer) => layer.features);
        const coverage = coverageViews(payload.layers);
        setLayerError(null);
        setQueryFailure(null);
        adoptLayerBoundary(payload.area);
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
  }, [areaConfirmation, confirmedAreaId, mode, selectedLayerIds, queryRevision]);

  useTemporaryScopeExpiry(confirmedArea?.id === 'local:session' ? confirmedArea : null, () => {
    setConfirmedArea(null);
    setLocalNotice('Temporary area expired. Draw and confirm a new area to continue.');
  });
  useTemporaryScopeExpiry(refinement, () => {
    setRefinement(null);
    setSelectedFeature(null);
    setLocalNotice('Temporary refinement expired; showing parent evidence.');
  });

  const activeLayers = selectedLayerIds[mode];
  const coverage = coverageByMode[mode];
  const parentFeatures = featuresByMode[mode].filter(({ layerId }) => activeLayers.includes(layerId));
  const activeFeatures = refinement ? refineFeatures(parentFeatures, refinement.geometry) : parentFeatures;
  const stageEvidence = stage ? evidenceForStage(activeFeatures, stage) : null;
  const featuresOnMap = stageEvidence?.onMap ?? activeFeatures.filter(canMapFeature);
  const visibleFeatures = stageEvidence ? [...stageEvidence.onMap, ...stageEvidence.offMap] : activeFeatures;
  const bengaluruFuture = researchArea && mode === 'future' && resolvePlanArea(researchArea.name) === 'bengaluru';
  const planning = bengaluruFuture ? planSummary : undefined;
  const hasExportContent = activeLayers.length > 0 || Boolean(planning && planning.status !== 'unchecked');
  const hasCheckedLayer = activeLayers.some((id) => (coverage[id]?.sourcesSucceeded?.length ?? 0) > 0);
  const loadingLayers = loadingLayerIds.length > 0;
  const layersSettled = !loadingLayers && !layerError && !queryFailure;
  const canUseParentEvidence = Boolean(researchArea) && !isEditingBoundary && layersSettled;
  const canDownload = canUseParentEvidence && !refinement && hasExportContent;
  const canRefine = canUseParentEvidence && hasCheckedLayer;
  const canChooseLayer = Boolean(researchArea) && !isEditingBoundary && !refinement;
  const featureOnMap = selectedFeature && featuresOnMap.some((feature) => feature.id === selectedFeature.id && feature.layerId === selectedFeature.layerId);
  const canLocate = featureOnMap && !isEditingBoundary;

  function downloadSummary() {
    if (!researchArea || !canDownload) return;
    const data = evidenceExport({ area: researchArea, mode, layerIds: activeLayers, coverage, features: activeFeatures, planning });
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'basera-source-summary.json';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function refreshLayers() {
    layerCacheRef.current.clear();
    setSelectedFeature(null);
    setLoadingLayerIds(activeLayers);
    setQueryRevision((value) => value + 1);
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
            <div inert={!ready} className="flex rounded-lg border border-white/10 bg-white/[0.03] p-1 inert:opacity-50" aria-label="Research time mode">
              {(['current', 'future'] as const).map((candidate) => <button key={candidate} type="button" disabled={isEditingBoundary} onClick={() => { setStage(null); chooseMode(candidate); }} aria-pressed={mode === candidate} className={`rounded-md px-3 py-1.5 text-xs font-bold capitalize transition ${mode === candidate ? 'bg-cyan-400 text-slate-950' : 'text-slate-400 hover:text-white'}`}>{candidate}</button>)}
            </div>
          </div>
        </div>
      </div>

      {!ready && <p role="status" className="px-5 py-2 text-sm text-slate-300">Loading workspace controls…</p>}
      <div data-workspace-controls inert={!ready} aria-busy={!ready} className="grid min-h-[calc(100vh-105px)] grid-cols-1 lg:h-[calc(100vh-105px)] lg:min-h-0 lg:grid-cols-[300px_minmax(0,1fr)_280px] xl:grid-cols-[340px_minmax(0,1fr)_300px] inert:opacity-50">
        <aside className="order-2 border-r border-white/10 bg-slate-900/35 lg:order-1 lg:max-h-[calc(100vh-105px)] lg:overflow-y-auto">
          <AreaSearch locations={locations} onSelectLocation={(location) => { setMapLocation(location); setPendingArea(null); }} onDrawLocal={isEditingBoundary ? undefined : () => { if (mapLocation) setMapLocation({ ...mapLocation }); draft.start('draw'); }} results={searchResults} source={searchSource} isSearching={isSearching} error={searchError} selectedArea={pendingArea} confirmedArea={confirmedArea} hasSearched={hasSearched} onSearch={(query, kind) => { setPendingArea(null); void searchAreas(query, kind); }} onSelect={setPendingArea} onConfirm={confirmArea} onCancel={() => setPendingArea(null)} onEditBoundary={() => draft.start('edit')} />
          {bengaluruFuture && <BengaluruDocuments key={`${confirmedAreaId}:${areaConfirmation}:${resolverRevision}`} onSummary={setPlanSummary} />}
          <DevelopmentEvidenceControls stage={stage} onStage={chooseStage} onMap={stageEvidence?.onMap ?? []} offMap={stageEvidence?.offMap ?? []} onSelect={inspectStageRecord} confirmed={!!confirmedArea} />
          {researchArea && <div className="px-5 py-3"><button type="button" onClick={downloadSummary} disabled={!canDownload} className="rounded-md border border-cyan-300/30 px-3 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-40">Download source summary</button><p className="mt-1 text-xs text-slate-400">JSON contains source links and coverage, not feature text or geometry. Created in this tab.</p></div>}
          {canRefine && <div className="px-5 pb-3">{refinement ? <><p className="text-xs leading-5 text-amber-200">Filtered already-returned parent records only. Parent coverage and caps still apply; no new query. Records without geometry are excluded. Expires in 15 minutes.</p><button type="button" className="mt-2 text-xs text-cyan-200 underline" onClick={() => { setRefinement(null); setSelectedFeature(null); setLocateRequest(null); }}>Return to parent area</button></> : <button type="button" onClick={() => { draft.start('refine'); }} className="rounded border border-amber-300/40 px-3 py-2 text-xs font-semibold text-amber-100">Refine returned evidence</button>}</div>}
          {activeLayers.length > 0 && !isEditingBoundary && <LayerFreshness layerIds={activeLayers} coverage={coverage} features={parentFeatures} queryFailed={Boolean(queryFailure)} refreshDisabled={Boolean(refinement) || loadingLayers} onRefresh={refreshLayers} />}
          <EvidenceList coverage={coverage} layerIds={activeLayers} key={`${confirmedAreaId}:${mode}:${stage ?? 'all'}`} features={loadingLayers ? [] : visibleFeatures} selectedFeature={selectedFeature} onSelect={inspectStageRecord} />
          <LayerCatalog
            mode={mode}
            disabled={!canChooseLayer}
            selectedLayerIds={activeLayers}
            loadingLayerIds={loadingLayerIds}
            coverageByLayer={coverage}
            catalogByLayer={catalogByMode[mode]}
            onToggle={toggleLayer}
          />
          {localNotice && <p role="status" className="px-5 pb-3 text-sm text-amber-200">{localNotice}</p>}
          {draft.error ? <p role="alert" className="px-5 pb-3 text-sm text-rose-300">{draft.error}</p> : null}
          {layerError ? <p role="alert" className="px-5 pb-5 text-sm text-rose-300">{layerError}</p> : null}
        </aside>
        <div className="order-1 lg:order-2"><ResearchMap queryFailure={queryFailure} location={mapLocation} area={refinement ?? confirmedArea} locateRequest={locateRequest} features={featuresOnMap} selectedFeatureId={selectedFeature?.id ?? null} selectedFeatureLayerId={selectedFeature?.layerId ?? null} onSelectFeature={setSelectedFeature} isEditingBoundary={isEditingBoundary} isRefining={draft.mode === 'refine'} isFreeDraw={draft.mode === 'draw'} draftBoundary={draft.points} showDraftPreview={draft.preview} isSavingBoundary={draft.saving} onBoundaryPoint={draft.addPoint} onUndoBoundaryPoint={draft.undoPoint} onShowDraftPreviewChange={draft.setPreview} onFinishBoundary={draft.finish} onCancelBoundary={draft.cancel} /></div>
        <div id="selected-map-evidence" className="order-3"><EvidencePanel feature={selectedFeature} areaLabel={(refinement ?? confirmedArea)?.displayName} onLocate={selectedFeature && canLocate ? () => setLocateRequest((previous) => ({ feature: selectedFeature, sequence: (previous?.sequence ?? 0) + 1 })) : undefined} onReturn={selectedFeature ? () => (document.getElementById(evidenceRowId(selectedFeature)) ?? document.getElementById('evidence-filter'))?.focus() : undefined} /></div>
      </div>
    </main>
  );
}
