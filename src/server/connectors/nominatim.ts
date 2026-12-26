import { bboxForGeometry, canonicalAreaGeometry, INDIA_BBOX, isAreaGeometry } from "@/server/geo";
import { readJsonWithByteLimit } from "@/server/http";
import { toBoundaryCandidate, type BoundaryProvider, type SearchLocation } from "@/server/boundaries";
import { TtlCache } from "@/server/ttl-cache";
import type { AreaSearchResult } from "@/types/research";

const DEFAULT_NOMINATIM_BASE_URL = "https://nominatim.openstreetmap.org";
const TIMEOUT_MS = 8_000;
const MAX_RESULTS = 5;
const MAX_RESPONSE_BYTES = 2_000_000;
const CACHE_TTL_MS = 60 * 60 * 1_000;
const NEGATIVE_CACHE_TTL_MS = 5 * 60 * 1_000;
const MAX_CACHE_ENTRIES = 200;
const MAX_RATE_QUEUE_MS = 2_000;

const cache = new TtlCache<string, NominatimSearchResponse>(MAX_CACHE_ENTRIES);
const areaCache = new TtlCache<string, AreaSearchResult | null>(MAX_CACHE_ENTRIES);
let nextDefaultRequestAt = 0;

export type NominatimSearchResponse = {
  areas: AreaSearchResult[];
  locations: SearchLocation[];
  source: { name: string; url: string; attribution: string };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function nominatimBaseUrl(): string {
  const configured = process.env.NOMINATIM_BASE_URL?.trim();
  if (!configured) return DEFAULT_NOMINATIM_BASE_URL;
  try {
    const parsed = new URL(configured);
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      !parsed.hostname || parsed.username || parsed.password || parsed.search || parsed.hash
    ) return DEFAULT_NOMINATIM_BASE_URL;
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return DEFAULT_NOMINATIM_BASE_URL;
  }
}

type NominatimOsmType = "node" | "way" | "relation";

type NominatimAreaIdentifier = {
  id: string;
  osmId: string;
  osmType: NominatimOsmType;
};

function parseNominatimAreaId(value: string): NominatimAreaIdentifier | null {
  const match = /^osm:(node|way|relation)\/([1-9]\d*)$/.exec(value);
  if (!match) return null;
  const [, osmType, osmId] = match;
  return { id: value, osmType: osmType as NominatimOsmType, osmId };
}

function normalizeNominatimAreaIdentifier(osmType: unknown, osmId: unknown): NominatimAreaIdentifier | null {
  const rawType = optionalString(osmType);
  const rawId = typeof osmId === "number" || typeof osmId === "string" ? String(osmId) : "";
  return rawType ? parseNominatimAreaId(`osm:${rawType}/${rawId}`) : null;
}

function normalizeResult(value: unknown): AreaSearchResult | null {
  if (!isRecord(value) || !isAreaGeometry(value.geojson)) return null;
  const displayName = optionalString(value.display_name);
  const identifier = normalizeNominatimAreaIdentifier(value.osm_type, value.osm_id);
  if (!displayName || !identifier) return null;

  const address = isRecord(value.address) ? value.address : {};
  if (address.country_code !== "in") return null;
  const name = optionalString(value.name) ??
    optionalString(address.city) ?? optionalString(address.town) ?? optionalString(address.village) ??
    optionalString(address.county) ?? displayName.split(",")[0]?.trim();
  if (!name) return null;

  return {
    id: identifier.id,
    name,
    displayName,
    countryCode: "in",
    state: optionalString(address.state),
    district: optionalString(address.county) ?? optionalString(address.state_district),
    source: {
      name: "OpenStreetMap Nominatim",
      url: `https://www.openstreetmap.org/${identifier.osmType}/${identifier.osmId}`,
    },
    boundary: {
      sourceType: "community",
      confidence: "medium",
      editable: true,
    },
    geometry: canonicalAreaGeometry(value.geojson),
    bbox: bboxForGeometry(value.geojson),
  };
}

function normalizeLocation(value: unknown): SearchLocation | null {
  if (!isRecord(value) || isAreaGeometry(value.geojson) || !isRecord(value.address) || value.address.country_code !== 'in') return null;
  const id = normalizeNominatimAreaIdentifier(value.osm_type, value.osm_id);
  const displayName = optionalString(value.display_name);
  const latitude = Number(value.lat);
  const longitude = Number(value.lon);
  if (!id || !displayName || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      longitude < INDIA_BBOX[0] || longitude > INDIA_BBOX[2] || latitude < INDIA_BBOX[1] || latitude > INDIA_BBOX[3]) return null;
  return { id: id.id, displayName, coordinates: [longitude, latitude] };
}

function cacheKey(query: string): string {
  return query.trim().toLocaleLowerCase("en-US");
}

export async function waitForNominatimRateLimit(): Promise<void> {
  const now = Date.now();
  const scheduledAt = Math.max(now, nextDefaultRequestAt);
  const waitMs = scheduledAt - now;
  if (waitMs > MAX_RATE_QUEUE_MS) throw new Error("Nominatim rate limit queue is busy; retry shortly");
  nextDefaultRequestAt = scheduledAt + 1_000;
  if (waitMs > 0) await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
}

async function requestNominatim(
  endpoint: "search" | "lookup",
  params: URLSearchParams,
  fetcher: typeof fetch,
  rateLimited: boolean,
): Promise<unknown[]> {
  if (rateLimited) await waitForNominatimRateLimit();
  const response = await fetcher(`${nominatimBaseUrl()}/${endpoint}?${params.toString()}`, {
    headers: {
      Accept: "application/json",
      "Accept-Language": "en",
      "User-Agent": "Basera/0.1 (geospatial research; https://github.com/nirmalhk7/basera)",
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Nominatim request failed (${response.status})`);
  const payload = await readJsonWithByteLimit(response, MAX_RESPONSE_BYTES);
  if (!Array.isArray(payload)) throw new Error("Nominatim response has an invalid shape");
  return payload;
}

async function requestNominatimAreas(query: string, fetcher: typeof fetch, rateLimited: boolean): Promise<NominatimSearchResponse> {
  const params = new URLSearchParams({
    q: query,
    countrycodes: "in",
    format: "jsonv2",
    addressdetails: "1",
    polygon_geojson: "1",
    bounded: "1",
    viewbox: `${INDIA_BBOX[0]},${INDIA_BBOX[3]},${INDIA_BBOX[2]},${INDIA_BBOX[1]}`,
    limit: String(MAX_RESULTS),
  });
  const payload = await requestNominatim("search", params, fetcher, rateLimited);
  const areas = payload.slice(0, MAX_RESULTS).map(normalizeResult).filter((area): area is AreaSearchResult => area !== null);
  return {
    areas,
    locations: payload.slice(0, MAX_RESULTS).map(normalizeLocation).filter((location): location is SearchLocation => location !== null),
    source: {
      name: "OpenStreetMap Nominatim",
      url: `${nominatimBaseUrl()}/`,
      attribution: "Search data © OpenStreetMap contributors, via Nominatim",
    },
  };
}

async function requestNominatimAreaLookup(
  identifier: NominatimAreaIdentifier,
  fetcher: typeof fetch,
  rateLimited: boolean,
): Promise<AreaSearchResult | null> {
  const osmPrefix = { node: "N", way: "W", relation: "R" }[identifier.osmType];
  const params = new URLSearchParams({
    osm_ids: `${osmPrefix}${identifier.osmId}`,
    format: "jsonv2",
    addressdetails: "1",
    polygon_geojson: "1",
  });
  const payload = await requestNominatim("lookup", params, fetcher, rateLimited);
  return payload.map(normalizeResult).find((area): area is AreaSearchResult => area?.id === identifier.id) ?? null;
}

export async function searchNominatimAreas(query: string, fetcher: typeof fetch = fetch): Promise<NominatimSearchResponse> {
  // Injected transports are used for deterministic replay tests and deliberately bypass process cache/rate state.
  if (fetcher !== fetch) return requestNominatimAreas(query, fetcher, false);
  return cache.getOrLoad(
    cacheKey(query),
    () => requestNominatimAreas(query, fetcher, true),
    CACHE_TTL_MS,
    ({ areas }) => {
      for (const area of areas) areaCache.set(area.id, area, CACHE_TTL_MS);
    },
  );
}

export async function resolveNominatimArea(areaId: string, fetcher: typeof fetch = fetch): Promise<AreaSearchResult | null> {
  const identifier = parseNominatimAreaId(areaId);
  if (!identifier) return null;

  // Injected transports are used for deterministic replay tests and deliberately bypass process cache/rate state.
  if (fetcher !== fetch) return requestNominatimAreaLookup(identifier, fetcher, false);
  return areaCache.getOrLoad(
    identifier.id,
    () => requestNominatimAreaLookup(identifier, fetcher, true),
    (area) => area === null ? NEGATIVE_CACHE_TTL_MS : CACHE_TTL_MS,
  );
}

export function clearNominatimConnectorCacheForTests(): void {
  cache.clear();
  areaCache.clear();
  nextDefaultRequestAt = 0;
}

/** Community fallback only; official providers are registered independently in the boundary layer. */
export function createNominatimBoundaryProvider(fetcher: typeof fetch = fetch): BoundaryProvider {
  return {
    metadata: {
      id: "nominatim",
      name: "OpenStreetMap Nominatim",
      provenance: "community",
      authority: "OpenStreetMap community data",
      termsUrl: "https://www.openstreetmap.org/copyright",
      health: "unknown",
      supportedSearchKinds: ["locality", "ward", "village", "town", "pin", "address", "project", "landmark"],
    },
    async search(intent) {
      if (!this.metadata.supportedSearchKinds.includes(intent.kind)) return [];
      const response = await searchNominatimAreas(intent.query, fetcher);
      return response.areas.map((area) => toBoundaryCandidate(area, "nominatim", intent.kind, true));
    },
    async searchLocations(intent) {
      if (!this.metadata.supportedSearchKinds.includes(intent.kind)) return [];
      return (await searchNominatimAreas(intent.query, fetcher)).locations;
    },
    async resolve(id) {
      const area = await resolveNominatimArea(id, fetcher);
      return area ? toBoundaryCandidate(area, "nominatim", "locality", true) : null;
    },
  };
}
