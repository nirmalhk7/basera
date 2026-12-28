import { afterEach, describe, expect, it, vi } from "vitest";
import { BodyTooLargeError } from "@/server/http";
import {
  clearNominatimConnectorCacheForTests,
  resolveNominatimArea,
  searchNominatimAreas,
} from "@/server/connectors/nominatim";

const areaId = "osm:relation/901";
const baseUrl = "https://provider.example.test/proxy";
const polygon = {
  type: "Polygon",
  coordinates: [[[77.5, 12.8], [77.6, 12.8], [77.6, 12.9], [77.5, 12.8]]],
};
const area = {
  osm_type: "relation",
  osm_id: 901,
  display_name: "Fixture District, India",
  address: { county: "Fixture District", country_code: "in" },
  geojson: polygon,
};

afterEach(() => {
  clearNominatimConnectorCacheForTests();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe.each([
  { endpoint: "search", request: (fetcher: typeof fetch) => searchNominatimAreas("Fixture District", fetcher) },
  { endpoint: "lookup", request: (fetcher: typeof fetch) => resolveNominatimArea(areaId, fetcher) },
])("Nominatim $endpoint transport", ({ endpoint, request }) => {
  it("uses shared headers, no-store and an eight-second timeout with the configured base path", async () => {
    vi.stubEnv("NOMINATIM_BASE_URL", baseUrl + "/");
    const signal = new AbortController().signal;
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(signal);
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json([]));

    await request(fetcher);
    await request(fetcher);

    expect(fetcher).toHaveBeenCalledTimes(2);
    const [url, options] = fetcher.mock.calls[0];
    expect(String(url).split("?")[0]).toBe(baseUrl + "/" + endpoint);
    expect(options).toEqual({
      headers: {
        Accept: "application/json",
        "Accept-Language": "en",
        "User-Agent": "Basera/0.1 (geospatial research; https://github.com/nirmalhk7/basera)",
      },
      cache: "no-store",
      signal,
    });
    expect(timeout.mock.calls).toEqual([[8_000], [8_000]]);
  });

  it("preserves the HTTP status error", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 503 }));

    await expect(request(fetcher)).rejects.toThrow("Nominatim request failed (503)");
  });

  it("rejects a JSON object", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ results: [] }));

    await expect(request(fetcher)).rejects.toThrow("Nominatim response has an invalid shape");
  });

  it("enforces the 2 MB limit without Content-Length", async () => {
    const withinLimit = "[" + " ".repeat(1_999_998) + "]";
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(withinLimit))
      .mockResolvedValueOnce(new Response(withinLimit + " "));

    await expect(request(fetcher)).resolves.toBeDefined();
    await expect(request(fetcher)).rejects.toThrow(BodyTooLargeError);
  });
});

describe("Nominatim endpoint behavior", () => {
  it("slices search results before filtering and retains query parameters and attribution", async () => {
    vi.stubEnv("NOMINATIM_BASE_URL", baseUrl);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json([
      { ...area, address: { country_code: "np" } },
      { ...area, geojson: { type: "Point", coordinates: [77.5, 12.8] } },
      area,
      null,
      null,
      { ...area, osm_id: 902 },
    ]));

    const result = await searchNominatimAreas("Fixture & District", fetcher);

    expect(result.areas.map(({ id }) => id)).toEqual([areaId]);
    expect(result.areas[0].source.url).toBe("https://www.openstreetmap.org/relation/901");
    expect(result.source).toEqual({
      name: "OpenStreetMap Nominatim",
      url: baseUrl + "/",
      attribution: "Search data © OpenStreetMap contributors, via Nominatim",
    });
    expect(Object.fromEntries(new URL(String(fetcher.mock.calls[0][0])).searchParams)).toEqual({
      q: "Fixture & District",
      countrycodes: "in",
      format: "jsonv2",
      addressdetails: "1",
      polygon_geojson: "1",
      bounded: "1",
      viewbox: "68.1,37.1,97.5,6",
      limit: "5",
    });
  });

  it.each([
    { type: "node", prefix: "N" },
    { type: "way", prefix: "W" },
    { type: "relation", prefix: "R" },
  ])("matches normalized $type identities beyond the first five lookup records", async ({ type, prefix }) => {
    const mismatches = Array.from({ length: 5 }, (_, index) => ({
      ...area, osm_type: type, osm_id: 910 + index,
    }));
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json([...mismatches, { ...area, osm_type: " " + type + " ", osm_id: "901" }]))
      .mockResolvedValueOnce(Response.json(mismatches));
    const id = "osm:" + type + "/901";

    await expect(resolveNominatimArea(id, fetcher)).resolves.toMatchObject({ id, name: "Fixture District" });
    await expect(resolveNominatimArea(id, fetcher)).resolves.toBeNull();
    expect(Object.fromEntries(new URL(String(fetcher.mock.calls[0][0])).searchParams)).toEqual({
      osm_ids: prefix + "901",
      format: "jsonv2",
      addressdetails: "1",
      polygon_geojson: "1",
    });
  });

  it("shares the default request queue and keeps injected fetches out of it", async () => {
    vi.useFakeTimers();
    const defaultFetch = vi.fn<typeof fetch>().mockImplementation(async () => Response.json([]));
    const injectedFetch = vi.fn<typeof fetch>().mockImplementation(async () => Response.json([]));
    vi.stubGlobal("fetch", defaultFetch);

    await searchNominatimAreas("First Fixture");
    const pendingLookup = resolveNominatimArea(areaId);
    const duplicateLookup = resolveNominatimArea(areaId);
    const pendingSearch = searchNominatimAreas("Second Fixture");
    await expect(searchNominatimAreas("Third Fixture")).rejects.toThrow("Nominatim rate limit queue is busy; retry shortly");
    await expect(resolveNominatimArea(areaId, injectedFetch)).resolves.toBeNull();
    expect(injectedFetch).toHaveBeenCalledOnce();
    expect(defaultFetch).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(999);
    expect(defaultFetch).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    await expect(Promise.all([pendingLookup, duplicateLookup])).resolves.toEqual([null, null]);
    expect(defaultFetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_000);
    await pendingSearch;
    expect(defaultFetch).toHaveBeenCalledTimes(3);
  });
});

it('returns point-only Indian search results as locations, never as confirmed boundaries', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json([
    { osm_type: 'node', osm_id: 20, display_name: 'Synthetic place, India', lat: '18.5', lon: '73.8', address: { country_code: 'in' }, geojson: { type: 'Point', coordinates: [73.8, 18.5] } },
    { osm_type: 'node', osm_id: 21, display_name: 'Outside', lat: '50', lon: '73', address: { country_code: 'in' } },
  ]));
  const result = await searchNominatimAreas('Synthetic place', fetcher);
  expect(result.areas).toEqual([]);
  expect(result.locations).toEqual([{ id: 'osm:node/20', displayName: 'Synthetic place, India', coordinates: [73.8, 18.5] }]);
});
