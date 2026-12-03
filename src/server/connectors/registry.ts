import { isSupportedLayerId, queryOverpassLayer } from "@/server/connectors/overpass";
import type { AreaSelection, ConnectorResult, LayerCoverage, LayerId, ProviderOutcome, ResearchMode, SourceReference } from "@/types/research";

const OVERPASS: SourceReference = { name: "OpenStreetMap", url: "https://www.openstreetmap.org/" };
const PROVIDER_ID = "openstreetmap-overpass";
const CACHE_TTL_MS = 15_000;
const OVERALL_TIMEOUT_MS = 20_000;
const PROVIDER_TIMEOUT_MS = 16_000;
const LAYER_QUERY_BATCH_SIZE = 4;

export interface ConnectorSupport {
  readonly layerId: LayerId;
  readonly mode: ResearchMode;
  readonly providerId: string;
  readonly provider: SourceReference;
  readonly available: boolean;
  readonly health: 'unknown' | 'healthy' | 'degraded' | 'rate_limited' | 'disabled';
  readonly checkedAt: string;
  readonly limitation?: string;
}

type RegisteredConnector = {
  readonly id: string;
  readonly provider: SourceReference;
  supports(layerId: LayerId, mode: ResearchMode): boolean;
  probe(layerId: LayerId, mode: ResearchMode): Promise<ConnectorSupport>;
  query(area: AreaSelection, layerId: LayerId, signal: AbortSignal): Promise<ConnectorResult>;
};

function coverage(layerId: LayerId, features: number, truncated: boolean, timestamp?: string): LayerCoverage {
  const timestampText = timestamp ? ` OSM base timestamp: ${timestamp}.` : "";
  return {
    layerId,
    level: 'partial',
    message: features === 0
      ? (truncated ? `The capped OpenStreetMap query returned no retained features.${timestampText}`
        : `OpenStreetMap query succeeded but found nothing mapped for this layer inside the selected area.${timestampText}`)
      : `Live OpenStreetMap query completed with ${features} feature${features === 1 ? '' : 's'}. Results are community-sourced${truncated ? ' and capped' : ''}; crossing lines and polygons are labelled intersects.${timestampText}`,
    sourcesChecked: [OVERPASS], sourcesSucceeded: [OVERPASS], generatedAt: new Date().toISOString(), truncated, retryable: false,
  };
}

const overpassConnector: RegisteredConnector = {
  id: PROVIDER_ID,
  provider: OVERPASS,
  supports: (layerId, mode) => mode === 'current' && isSupportedLayerId(layerId),
  async probe(layerId, mode) {
    const available = this.supports(layerId, mode);
    return { layerId, mode, providerId: PROVIDER_ID, provider: OVERPASS, available, health: available ? 'unknown' : 'disabled', checkedAt: new Date().toISOString(), limitation: available ? 'OpenStreetMap is community-sourced, capped, and may be sparse for this area.' : undefined };
  },
  async query(area, layerId, signal) {
    if (!isSupportedLayerId(layerId)) throw new Error('Layer is not supported by OpenStreetMap.');
    const result = await queryOverpassLayer(area, layerId, fetch, signal);
    return { features: result.features, coverage: coverage(layerId, result.features.length, result.truncated, result.osmBaseTimestamp), nonSpatialEvidence: [] };
  },
};

const connectors: readonly RegisteredConnector[] = [overpassConnector];
const supportCache = new Map<string, { expiresAt: number; value: readonly ConnectorSupport[] }>();

export async function probeConnectorSupport(mode: ResearchMode, layerId: LayerId): Promise<readonly ConnectorSupport[]> {
  const key = `${mode}:${layerId}`;
  const cached = supportCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const value = await Promise.all(connectors.filter((connector) => connector.supports(layerId, mode)).map((connector) => connector.probe(layerId, mode)));
  supportCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

export function invalidateConnectorSupportCache(): void { supportCache.clear(); }

function unavailableResult(layerId: LayerId, mode: ResearchMode): ConnectorResult {
  return { features: [], nonSpatialEvidence: [], coverage: { layerId, level: 'unavailable', message: `No live ${mode} source adapter is configured for this layer; no features were generated.`, sourcesChecked: [], sourcesSucceeded: [], generatedAt: new Date().toISOString(), truncated: false, retryable: false } };
}

function timeoutSignal(parent: AbortSignal, timeout: number): AbortSignal {
  return AbortSignal.any([parent, AbortSignal.timeout(timeout)]);
}

type LayerQueryResult = { readonly layerId: LayerId; readonly result: ConnectorResult };

interface LayerQueryDispatch {
  readonly layers: readonly LayerQueryResult[];
  readonly providerOutcomes: readonly ProviderOutcome[];
}

export async function orchestrateLayerQueries(
  area: AreaSelection,
  mode: ResearchMode,
  layerIds: readonly LayerId[],
  signal: AbortSignal,
): Promise<LayerQueryDispatch> {
  const uniqueLayerIds = [...new Set(layerIds)];
  const overallSignal = timeoutSignal(signal, OVERALL_TIMEOUT_MS);
  // Provider outcomes follow completion order. Layer results follow request order.
  const providerOutcomes: ProviderOutcome[] = [];

  async function queryLayer(layerId: LayerId): Promise<LayerQueryResult> {
    const connector = connectors.find((candidate) => candidate.supports(layerId, mode));
    if (!connector) return { layerId, result: unavailableResult(layerId, mode) };

    const providerSignal = timeoutSignal(overallSignal, PROVIDER_TIMEOUT_MS);
    try {
      const result = await connector.query(area, layerId, providerSignal);
      providerOutcomes.push({
        providerId: connector.id, provider: connector.provider, layerId,
        status: 'succeeded', message: 'Provider query completed.', retryable: false,
      });
      return { layerId, result };
    } catch {
      const retryable = !signal.aborted;
      const status = signal.aborted ? 'aborted' : providerSignal.aborted ? 'timed_out' : 'failed';
      providerOutcomes.push({
        providerId: connector.id, provider: connector.provider, layerId,
        status, message: 'Provider query could not be completed.', retryable,
      });
      const unavailable = unavailableResult(layerId, mode);
      return {
        layerId,
        result: {
          ...unavailable,
          coverage: {
            ...unavailable.coverage,
            level: 'failed',
            message: 'A configured provider could not complete this layer. No fallback features were generated.',
            sourcesChecked: [connector.provider],
            retryable,
          },
        },
      };
    }
  }

  const layers: LayerQueryResult[] = [];
  for (let start = 0; start < uniqueLayerIds.length; start += LAYER_QUERY_BATCH_SIZE) {
    const batch = uniqueLayerIds.slice(start, start + LAYER_QUERY_BATCH_SIZE);
    layers.push(...await Promise.all(batch.map(queryLayer)));
  }
  return { layers, providerOutcomes };
}
