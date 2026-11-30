// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AreaSelection } from "@/types/research";
import {
  clearNominatimConnectorCacheForTests,
  resolveNominatimArea,
  searchNominatimAreas,
} from "./nominatim";
import { clearOverpassConnectorCacheForTests, queryOverpassLayer } from "./overpass";

const hour = 3_600_000;
const fiveMinutes = 300_000;
const areaId = "osm:relation/901";
const geometry: AreaSelection["geometry"] = {
  type: "Polygon",
  coordinates: [[[77.5, 12.8], [77.6, 12.8], [77.6, 12.9], [77.5, 12.9], [77.5, 12.8]]],
};
const area: Pick<AreaSelection, "bbox" | "geometry"> = { geometry, bbox: [77.5, 12.8, 77.6, 12.9] };
const nominatimResult = {
  osm_type: "relation",
  osm_id: 901,
  display_name: "Fixture District, India",
  address: { country_code: "in" },
  geojson: geometry,
};
const overpassResult = {
  elements: [{ type: "node", id: 901, lon: 77.55, lat: 12.85, tags: { name: "Fixture Park", leisure: "park" } }],
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(0);
  vi.stubEnv("NOMINATIM_BASE_URL", "http://127.0.0.1:1");
});

afterEach(() => {
  clearNominatimConnectorCacheForTests();
  clearOverpassConnectorCacheForTests();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("Nominatim connector caches", () => {
  it("shares normalized searches and seeds the positive area cache for one hour", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json([nominatimResult]));
    vi.stubGlobal("fetch", fetcher);

    const first = searchNominatimAreas(" Fixture District ");
    const second = searchNominatimAreas("fixture district");
    const [result, shared] = await Promise.all([first, second]);
    expect(result.areas[0].id).toBe(areaId);
    expect(shared).toBe(result);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(String(fetcher.mock.calls[0][0])).toContain("/search?");

    vi.setSystemTime(hour - 1);
    await expect(searchNominatimAreas("FIXTURE DISTRICT")).resolves.toBe(result);
    await expect(resolveNominatimArea(areaId)).resolves.toBe(result.areas[0]);
    expect(fetcher).toHaveBeenCalledOnce();

    vi.setSystemTime(hour);
    await expect(searchNominatimAreas("fixture district")).resolves.not.toBe(result);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("shares a cold lookup, keeps positive lookups for an hour, and caches unresolved areas for five minutes", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input));
      expect(url.pathname).toBe("/lookup");
      return Response.json(url.searchParams.get("osm_ids") === "R901" ? [nominatimResult] : []);
    });
    vi.stubGlobal("fetch", fetcher);

    const [result, shared] = await Promise.all([resolveNominatimArea(areaId), resolveNominatimArea(areaId)]);
    expect(result?.id).toBe(areaId);
    expect(shared).toBe(result);
    expect(fetcher).toHaveBeenCalledOnce();

    const unresolvedId = "osm:relation/902";
    vi.setSystemTime(1_000);
    await expect(resolveNominatimArea(unresolvedId)).resolves.toBeNull();
    vi.setSystemTime(1_000 + fiveMinutes - 1);
    await expect(resolveNominatimArea(unresolvedId)).resolves.toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);

    vi.setSystemTime(1_000 + fiveMinutes);
    await expect(resolveNominatimArea(unresolvedId)).resolves.toBeNull();
    vi.setSystemTime(hour - 1);
    await expect(resolveNominatimArea(areaId)).resolves.toBe(result);
    expect(fetcher).toHaveBeenCalledTimes(3);

    vi.setSystemTime(hour);
    await expect(resolveNominatimArea(areaId)).resolves.not.toBe(result);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("lets injected fetches bypass existing results and avoid populating either cache or the rate queue", async () => {
    const defaultFetch = vi.fn<typeof fetch>().mockImplementation(async () => Response.json([nominatimResult]));
    const injected = vi.fn<typeof fetch>().mockImplementation(async () => Response.json([]));
    vi.stubGlobal("fetch", defaultFetch);
    const seeded = await searchNominatimAreas("fixture district");

    await expect(searchNominatimAreas("fixture district", injected)).resolves.toMatchObject({ areas: [] });
    await expect(resolveNominatimArea(areaId, injected)).resolves.toBeNull();
    for (let attempt = 0; attempt < 3; attempt++) {
      await expect(resolveNominatimArea("osm:relation/902", injected)).resolves.toBeNull();
    }
    expect(injected).toHaveBeenCalledTimes(5);
    await expect(searchNominatimAreas("fixture district")).resolves.toBe(seeded);
    await expect(resolveNominatimArea(areaId)).resolves.toBe(seeded.areas[0]);

    const cold = resolveNominatimArea("osm:relation/902");
    await vi.advanceTimersByTimeAsync(999);
    expect(defaultFetch).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    await expect(cold).resolves.toBeNull();
    expect(defaultFetch).toHaveBeenCalledTimes(2);
  });
});

describe("Overpass connector cache", () => {
  it("shares no-signal requests by geometry and layer, and expires them at 30 seconds", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(overpassResult));
    vi.stubGlobal("fetch", fetcher);
    const [result, shared] = await Promise.all([queryOverpassLayer(area, "parks"), queryOverpassLayer(area, "parks")]);
    expect(result.features[0].id).toBe("osm:node/901");
    expect(shared).toBe(result);
    expect(fetcher).toHaveBeenCalledOnce();

    vi.setSystemTime(29_999);
    await expect(queryOverpassLayer(area, "parks")).resolves.toBe(result);
    await queryOverpassLayer(area, "education");
    await queryOverpassLayer({
      ...area,
      geometry: { type: "Polygon", coordinates: [[[77.5, 12.8], [77.6, 12.8], [77.6, 12.9], [77.5, 12.8]]] },
    }, "parks");
    expect(fetcher).toHaveBeenCalledTimes(3);

    vi.setSystemTime(30_000);
    await expect(queryOverpassLayer(area, "parks")).resolves.not.toBe(result);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("bypasses an existing entry with an injected fetch or signal and preserves aborts", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce(async () => Response.json(overpassResult))
      .mockImplementation(async () => Response.json({ elements: [] }));
    const injected = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ elements: [] }));
    vi.stubGlobal("fetch", fetcher);
    const cached = await queryOverpassLayer(area, "parks");

    const controller = new AbortController();
    await expect(queryOverpassLayer(area, "parks", fetch, controller.signal)).resolves.toMatchObject({ features: [] });
    expect(fetcher.mock.calls[1][1]?.signal).toBeInstanceOf(AbortSignal);
    controller.abort();
    await expect(queryOverpassLayer(area, "parks", fetch, controller.signal)).rejects.toBe(controller.signal.reason);

    await expect(queryOverpassLayer(area, "parks", injected)).resolves.toMatchObject({ features: [] });
    await expect(queryOverpassLayer(area, "parks")).resolves.toBe(cached);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(injected).toHaveBeenCalledOnce();
  });
});
