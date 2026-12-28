const area = { id: 'synthetic', name: 'Bengaluru', displayName: 'Test area, India', source: { name: 'Fixture', url: 'https://example.com' }, geometry: { type: 'Polygon', coordinates: [[[73.7,18.4],[73.9,18.4],[73.9,18.6],[73.7,18.4]]] }, bbox: [73.7,18.4,73.9,18.6] };
const feature = { id: 'node/1', layerId: 'healthcare', title: 'Synthetic clinic', geometry: { type: 'Point', coordinates: [73.85,18.5] }, mode: 'current', status: 'operational', impact: 'unclear', explanation: 'Synthetic fixture', source: { name: 'Fixture source', url: 'https://example.com', sourceType: 'community', fetchedAt: '2026-01-01T00:00:00Z' }, confidence: { evidence: 'medium', geography: 'exact' } };

const changedArea = {
  ...area,
  geometry: { type: 'Polygon', coordinates: [[[73.72,18.42],[73.88,18.42],[73.88,18.58],[73.72,18.58],[73.72,18.42]]] },
  bbox: [73.72,18.42,73.88,18.58],
  displayName: 'Changed boundary, India',
};
const secondArea = { ...area, id: 'osm:relation/2', name: 'Second area', displayName: 'Second area, India' };
const searchResults = new Map([['Changed boundary', changedArea], ['Second area', secondArea]]);
const planDocument = {
  title: 'Synthetic report', publisher: 'Fixture authority', url: 'https://example.test/report.pdf', outcome: 'extracted',
  evidence: [{ page: 3, title: 'Synthetic plan', status: 'proposed', dateMention: '2025', locations: [], extent: [], references: [], scope: 'city-specific-index', table: false }],
};
const geometries = {
  transport: { type: 'LineString', coordinates: [[73.8,18.49],[73.87,18.53]] },
  roads: { type: 'Polygon', coordinates: [[[73.8,18.47],[73.86,18.47],[73.86,18.50],[73.8,18.50],[73.8,18.47]]] },
};
const titles = { transport: 'Synthetic station', roads: 'Synthetic road' };

function layerFixture(layerId, now) {
  const available = layerId !== 'water';
  const entry = { ...feature, layerId, source: { ...feature.source, fetchedAt: now }, title: titles[layerId] ?? feature.title, geometry: geometries[layerId] ?? feature.geometry };
  return {
    layerId,
    features: available ? [entry] : [],
    coverage: {
      layerId, level: available ? 'partial' : 'failed', message: available ? 'Synthetic partial coverage' : 'Synthetic source failure',
      generatedAt: now, sourcesSucceeded: available ? [feature.source] : [], retryable: false,
    },
  };
}

function planningFixture(route, batch, failureMode) {
  const base = { area: 'Bengaluru', compiledAt: '2026-01-01', batch };
  if (batch === 2 && failureMode === 'http') return route.fulfill({ status: 503, json: { error: 'Synthetic failure' } });
  if (batch === 2 && failureMode === 'structured') {
    return route.fulfill({ json: { ...base, coverage: 'failed', indexChecked: false, documents: [], note: 'Synthetic failure' } });
  }
  return route.fulfill({ json: { ...base, coverage: 'partial', indexChecked: true, hasMore: batch === 1, note: 'Synthetic partial compilation', documents: [planDocument] } });
}

async function layerResponse(route, page, state) {
  state.queryCount += 1;
  if (state.failNext) {
    state.failNext = false;
    return route.fulfill({ status: 503, json: { error: 'Synthetic refresh failure' } });
  }
  const { layerIds } = route.request().postDataJSON();
  const now = await page.evaluate(() => new Date().toISOString());
  return route.fulfill({ json: { area, mode: 'current', layers: layerIds.map((layerId) => layerFixture(layerId, now)) } });
}

export async function serveEvidenceFixtures(page, origin) {
  const state = { queryCount: 0, planCount: 0, planFailureMode: null, failNext: false };
  const handlers = new Map([
    ['/api/areas/search', (route, url) => route.fulfill({ json: { results: [searchResults.get(url.searchParams.get('q')) ?? area], source: null } })],
    ['/api/plans/documents', (route, url) => {
      state.planCount += 1;
      return planningFixture(route, Number(url.searchParams.get('batch')), state.planFailureMode);
    }],
    ['/api/areas/catalog', (route) => route.fulfill({ json: { layers: [] } })],
    ['/api/layers/query', (route) => layerResponse(route, page, state)],
  ]);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    return handlers.get(url.pathname)?.(route, url) ?? route.continue();
  });
  return state;
}
