import { afterEach, describe, expect, it, vi } from "vitest";
import { buildOverpassQuery, clearOverpassConnectorCacheForTests, isSupportedLayerId, queryOverpassLayer, type CurrentOsmLayerId } from "@/server/connectors/overpass";
import { readJsonWithByteLimit } from "@/server/http";
import type { AreaSelection } from "@/types/research";

const originalFetch = global.fetch;

const area: AreaSelection = {
  id: "osm:relation/1",
  name: "Test area",
  displayName: "Test area, India",
  source: { name: "OpenStreetMap Nominatim", url: "https://www.openstreetmap.org/relation/1" },
  geometry: {
    type: "Polygon",
    coordinates: [[[77, 28], [78, 28], [78, 29], [77, 29], [77, 28]]],
  },
  bbox: [77, 28, 78, 29],
};

afterEach(() => {
  global.fetch = originalFetch;
  clearOverpassConnectorCacheForTests();
  vi.restoreAllMocks();
});

const expectedLayers = {
  transport: {
    selectors: [
      '["public_transport"]',
      '["railway"~"^(station|halt)$"]',
      '["railway"="subway_entrance"]',
      '["highway"="bus_stop"]',
      '["amenity"~"^(ferry_terminal|taxi)$"]',
      '["aeroway"~"^(aerodrome|terminal)$"]',
    ],
    categoryKeys: ["public_transport", "railway", "highway", "amenity", "aeroway"],
  },
  roads: {
    selectors: ['["highway"]'],
    categoryKeys: ["highway"],
  },
  healthcare: {
    selectors: [
      '["healthcare"]',
      '["amenity"~"^(hospital|clinic|doctors|dentist|pharmacy)$"]',
    ],
    categoryKeys: ["healthcare", "amenity"],
  },
  education: {
    selectors: ['["amenity"~"^(school|college|university|kindergarten)$"]'],
    categoryKeys: ["amenity"],
  },
  daily_needs: {
    selectors: [
      '["shop"~"^(supermarket|convenience|department_store|mall)$"]',
      '["amenity"="marketplace"]',
    ],
    categoryKeys: ["shop", "amenity"],
  },
  emergency: {
    selectors: [
      '["amenity"~"^(police|fire_station)$"]',
      '["emergency"="ambulance_station"]',
      '["amenity"="hospital"]["emergency"="yes"]',
    ],
    categoryKeys: ["emergency", "amenity"],
  },
  parks: {
    selectors: ['["leisure"~"^(park|garden|playground|dog_park)$"]'],
    categoryKeys: ["leisure"],
  },
  recreation: {
    selectors: [
      '["leisure"~"^(sports_centre|stadium|swimming_pool|pitch|fitness_centre|golf_course)$"]',
      '["landuse"="recreation_ground"]',
    ],
    categoryKeys: ["leisure", "landuse"],
  },
  civic: {
    selectors: ['["amenity"~"^(community_centre|townhall|library|post_office|courthouse)$"]'],
    categoryKeys: ["amenity"],
  },
  utilities: {
    selectors: [
      '["power"~"^(substation|plant)$"]',
      '["construction:power"~"^(substation|plant)$"]',
      '["man_made"~"^(water_works|water_tower|pumping_station)$"]',
    ],
    categoryKeys: ["power", "construction:power", "man_made"],
  },
  water: {
    selectors: ['["natural"~"^(water|wetland)$"]', '["waterway"]', '["landuse"="reservoir"]'],
    categoryKeys: ["natural", "waterway", "landuse"],
  },
  land_use: {
    selectors: ['["landuse"]'],
    categoryKeys: ["landuse"],
  },
  industrial_waste: {
    selectors: [
      '["landuse"~"^(industrial|landfill)$"]',
      '["amenity"~"^(waste_transfer_station|waste_disposal|waste_dump_site)$"]',
      '["man_made"~"^(works|wastewater_plant)$"]',
    ],
    categoryKeys: ["landuse", "amenity", "man_made", "industrial"],
  },
} satisfies Record<CurrentOsmLayerId, {
  selectors: readonly string[];
  categoryKeys: readonly string[];
}>;

const layerCases = (Object.keys(expectedLayers) as CurrentOsmLayerId[])
  .map((layerId) => ({ layerId, ...expectedLayers[layerId] }));

describe("OSM layer configuration", () => {
  it.each(layerCases)("preserves selectors and the POST body for $layerId", async ({ layerId, selectors }) => {
    expect(isSupportedLayerId(layerId)).toBe(true);
    const bbox = "(28,77,29,78)";
    const expectedQuery = [
      "[out:json][timeout:20][maxsize:67108864];",
      "(",
      ...selectors.flatMap((selector) => ["  node" + selector + bbox + ";", "  way" + selector + bbox + ";"]),
      ");",
      "out body geom qt 900;",
      "(",
      ...selectors.map((selector) => "  relation" + selector + bbox + ";"),
      ");",
      "out body center qt 100;",
    ].join("\n");
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ elements: [] }));

    await queryOverpassLayer(area, layerId, fetchMock);

    expect(buildOverpassQuery(layerId, area.bbox)).toBe(expectedQuery);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("https://overpass-api.de/api/interpreter", expect.objectContaining({
      method: "POST",
      body: "data=" + encodeURIComponent(expectedQuery),
    }));
  });

  it.each(layerCases)("preserves category precedence and fallbacks for $layerId", async ({ layerId, categoryKeys }) => {
    const point = { type: "node", lat: 28.5, lon: 77.5 };
    const elements = [
      ...categoryKeys.map((key, index) => ({
        ...point,
        id: index + 1,
        tags: {
          name: " ",
          ...Object.fromEntries(categoryKeys.map((tag, precedence) => [
            tag,
            precedence < index ? " \t " : " " + tag + "_value ",
          ])),
        },
      })),
      { ...point, id: 91 },
      { ...point, id: 92, tags: Object.fromEntries(categoryKeys.map((key) => [key, " "])) },
      { ...point, id: 93, tags: { [categoryKeys[0]]: 42, name: "  Named feature  " } },
    ];
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ elements }));

    const result = await queryOverpassLayer(area, layerId, fetchMock);

    expect(result.features.map(({ title, explanation }) => [title, explanation])).toEqual([
      ...categoryKeys.map((tag, index) => {
        const category = tag.replace(/_/g, " ") + " value";
        return [category + " (node " + (index + 1) + ")", "OpenStreetMap records this " + category + " inside the selected area."];
      }),
      ["feature (node 91)", "OpenStreetMap records this feature inside the selected area."],
      ["feature (node 92)", "OpenStreetMap records this feature inside the selected area."],
      ["Named feature", "OpenStreetMap records this feature inside the selected area."],
    ]);
  });

  it.each(["unknown", "Healthcare", " parks ", "", "constructor", "toString", "__proto__", null, undefined, 42, ["roads"]])(
    "rejects unsupported layer ID %j",
    (value) => expect(isSupportedLayerId(value)).toBe(false),
  );
});

describe("Overpass connector", () => {
  it("uses real OSM selectors and preserves only complete geometry strictly inside the selected area", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      osm3s: { timestamp_osm_base: "2026-07-26T12:00:00Z" },
      elements: [
        { type: "node", id: 10, lat: 28.5, lon: 77.5, tags: { amenity: "hospital", name: "Recorded Hospital" } },
        { type: "node", id: 11, lat: 29.2, lon: 77.5, tags: { amenity: "hospital" } },
        { type: "way", id: 12, tags: { amenity: "hospital" } },
        { type: "node", id: 14, lat: 28.5, lon: 77, tags: { amenity: "hospital" } },
        { type: "relation", id: 13, geometry: [{ lat: 28.5, lon: 77.5 }], tags: { amenity: "hospital" } },
      ],
    }), { status: 200 }));
    global.fetch = fetchMock as typeof fetch;

    const result = await queryOverpassLayer(area, "healthcare");

    expect(result.features).toHaveLength(1);
    expect(result.features[0]).toMatchObject({
      id: "osm:node/10",
      title: "Recorded Hospital",
      mode: "current",
      status: "reported",
      impact: "unclear",
      source: {
        name: "OpenStreetMap",
        url: "https://www.openstreetmap.org/node/10",
        sourceType: "community",
        datasetUpdatedAt: "2026-07-26T12:00:00Z",
      },
    });
    expect(buildOverpassQuery("transport", area.bbox)).toContain('["railway"~"^(station|halt)$"]');
    expect(buildOverpassQuery("land_use", area.bbox)).toContain('["landuse"]');
    expect(buildOverpassQuery("daily_needs", area.bbox)).toContain('["amenity"="marketplace"]');
    expect(buildOverpassQuery("industrial_waste", area.bbox)).toContain('["landuse"~"^(industrial|landfill)$"]');
    expect(buildOverpassQuery("daily_needs", area.bbox)).toContain("out body center qt 100");
  });

  it("keeps relation-backed facilities as approximate points and exposes selected source tags", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      elements: [{
        type: "relation",
        id: 31,
        center: { lat: 28.5, lon: 77.5 },
        tags: {
          amenity: "marketplace",
          name: "Recorded Market",
          operator: "Municipal market board",
          opening_hours: "Mo-Sa 08:00-20:00",
        },
      }],
    }), { status: 200 }));

    const result = await queryOverpassLayer(area, "daily_needs", fetchMock as typeof fetch);

    expect(result.features).toHaveLength(1);
    expect(result.features[0]).toMatchObject({
      id: "osm:relation/31",
      title: "Recorded Market",
      geometry: { type: "Point", coordinates: [77.5, 28.5] },
      confidence: { geography: "approximate" },
      attributes: [
        { label: "Amenity", value: "marketplace" },
        { label: "Operator", value: "Municipal market board" },
        { label: "Opening hours", value: "Mo-Sa 08:00-20:00" },
      ],
    });
  });

  it("labels construction lifecycle tags without treating them as operational", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      elements: [{
        type: "node",
        id: 32,
        lat: 28.5,
        lon: 77.5,
        tags: {
          "construction:power": "substation",
          operator: "Recorded grid operator",
          voltage: "220000",
        },
      }],
    }), { status: 200 }));

    const result = await queryOverpassLayer(area, "utilities", fetchMock as typeof fetch);

    expect(result.features[0]).toMatchObject({
      status: "construction",
      attributes: [
        { label: "Construction power", value: "substation" },
        { label: "Operator", value: "Recorded grid operator" },
        { label: "Voltage", value: "220000" },
      ],
    });
  });

  it("retains a way that crosses a selected-area hole with an intersects label", async () => {
    const areaWithHole: AreaSelection = {
      ...area,
      geometry: {
        type: "Polygon",
        coordinates: [
          [[77, 28], [78, 28], [78, 29], [77, 29], [77, 28]],
          [[77.4, 28.4], [77.6, 28.4], [77.6, 28.6], [77.4, 28.6], [77.4, 28.4]],
        ],
      },
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      elements: [{
        type: "way", id: 22, tags: { highway: "residential" },
        geometry: [{ lat: 28.5, lon: 77.2 }, { lat: 28.5, lon: 77.8 }],
      }],
    }), { status: 200 }));
    global.fetch = fetchMock as typeof fetch;

    const result = await queryOverpassLayer(areaWithHole, "roads");

    expect(result.features).toHaveLength(1);
    expect(result.features[0].containment).toBe("intersects");
  });

  it("keeps a closed road as a line while honoring explicit highway areas", async () => {
    const geometry = [
      { lat: 28.2, lon: 77.2 }, { lat: 28.2, lon: 77.4 },
      { lat: 28.4, lon: 77.4 }, { lat: 28.2, lon: 77.2 },
    ];
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      elements: [
        { type: "way", id: 41, geometry, tags: { highway: "residential", junction: "roundabout" } },
        { type: "way", id: 42, geometry, tags: { highway: "pedestrian", area: "yes" } },
      ],
    }), { status: 200 }));

    const result = await queryOverpassLayer(area, "roads", fetchMock as typeof fetch);
    expect(result.features.map(({ id, geometry }) => [id, geometry?.type])).toEqual([
      ["osm:way/41", "LineString"], ["osm:way/42", "Polygon"],
    ]);
  });

  it("keeps holes, crossing ways and source details distinct across boundary queries", async () => {
    const withHole: AreaSelection = {
      ...area,
      geometry: {
        type: "Polygon",
        coordinates: [
          [[77, 28], [78, 28], [78, 29], [77, 29], [77, 28]],
          [[77.4, 28.4], [77.6, 28.4], [77.6, 28.6], [77.4, 28.6], [77.4, 28.4]],
        ],
      },
    };
    const fetcher = async () => Response.json({
      elements: [
        { type: "node", id: 1, lon: 77.5, lat: 28.5 },
        { type: "way", id: 2, geometry: [{ lon: 77.2, lat: 28.5 }, { lon: 77.8, lat: 28.5 }] },
        { type: "node", id: 3, lon: 77.4, lat: 28.5 },
      ],
    });

    const first = await queryOverpassLayer(withHole, "roads", fetcher);
    expect(first.features).toMatchObject([{
      id: "osm:way/2",
      containment: "intersects",
      source: { url: "https://www.openstreetmap.org/way/2", sourceType: "community" },
    }]);
    const second = await queryOverpassLayer(area, "roads", fetcher);
    expect(second.features.map((feature) => feature.containment)).toEqual(["inside", "inside", "inside"]);
  });

  it("marks an exact configured output cap as truncated", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      elements: Array.from({ length: 1_000 }, (_, index) => ({
        type: "node",
        id: index + 1,
        lat: 28.5,
        lon: 77.5,
        tags: { highway: "residential" },
      })),
    }), { status: 200 }));

    const result = await queryOverpassLayer(area, "roads", fetchMock as typeof fetch);

    expect(result.truncated).toBe(true);
  });

  it("limits distinct live layer requests to two concurrent transports", async () => {
    let active = 0;
    let maximumActive = 0;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      setTimeout(() => {
        active -= 1;
        resolve(new Response(JSON.stringify({ elements: [] }), { status: 200 }));
      }, 10);
    }));

    await Promise.all([
      queryOverpassLayer(area, "transport", fetchMock as typeof fetch),
      queryOverpassLayer(area, "roads", fetchMock as typeof fetch),
      queryOverpassLayer(area, "healthcare", fetchMock as typeof fetch),
      queryOverpassLayer(area, "education", fetchMock as typeof fetch),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(maximumActive).toBeLessThanOrEqual(2);
  });

  it("caps streamed upstream bytes even without a Content-Length header", async () => {
    const response = new Response('{"elements":[{"id":1}]}');
    expect(response.headers.get("content-length")).toBeNull();

    await expect(readJsonWithByteLimit(response, 8)).rejects.toThrow("JSON body exceeds the safe size");
  });
});
