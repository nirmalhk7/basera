import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AreaSelection, GeoPosition, LayerQueryRequest, LayerQueryResponse, LayerResult, ResearchFeature } from '@/types/research';

vi.mock('next/dynamic', () => ({
  default: () => function ResearchMapMock({
    area: mappedArea, features, onSelectFeature, isEditingBoundary, draftBoundary,
    showDraftPreview, onBoundaryPoint, onUndoBoundaryPoint, onShowDraftPreviewChange,
    onFinishBoundary, onCancelBoundary,
  }: React.ComponentProps<typeof import('@/components/research/ResearchMap').ResearchMap>) {
    return (
      <>
        <p aria-label="Mapped boundary">{mappedArea ? `${mappedArea.id}: ${mappedArea.bbox.join(',')}` : 'No mapped boundary'}</p>
        <button type="button" onClick={() => features[0] && onSelectFeature(features[0])}>Select returned evidence ({features.length})</button>
        {isEditingBoundary ? (
          <>
            <p aria-label="Draft">{JSON.stringify(draftBoundary)}</p>
            {points.map((point, index) => (
              <button type="button" key={index} onClick={() => onBoundaryPoint(point)}>Add point {index + 1}</button>
            ))}
            <button type="button" onClick={onUndoBoundaryPoint}>Undo last point</button>
            <button type="button" onClick={() => onShowDraftPreviewChange(!showDraftPreview)}>Preview {showDraftPreview ? 'on' : 'off'}</button>
            <button type="button" onClick={onFinishBoundary}>Finish boundary</button>
            <button type="button" onClick={onCancelBoundary}>Cancel boundary editing</button>
          </>
        ) : null}
      </>
    );
  }
}));

import { ResearchWorkspace } from '@/components/research/ResearchWorkspace';
import { ResearchLayerCache } from '@/components/research/researchLayerQuery';

const area: AreaSelection = {
  id: 'osm:relation/123',
  name: 'Pune',
  displayName: 'Pune, Maharashtra, India',
  countryCode: 'in',
  state: 'Maharashtra',
  district: 'Pune',
  source: { name: 'Nominatim', url: 'https://nominatim.openstreetmap.org/' },
  geometry: { type: 'Polygon', coordinates: [[[73.7, 18.4], [73.9, 18.4], [73.9, 18.6], [73.7, 18.4]]] },
  bbox: [73.7, 18.4, 73.9, 18.6]
};

const revisedArea: AreaSelection = {
  ...area, bbox: [73.72, 18.42, 73.88, 18.58],
  geometry: { type: 'Polygon', coordinates: [[[73.72, 18.42], [73.88, 18.42], [73.88, 18.58], [73.72, 18.42]]] },
};

const points: readonly GeoPosition[] = [[73.75, 18.45], [73.86, 18.46], [73.82, 18.49], [73.87, 18.55]];

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

function expectDraft(expected: readonly GeoPosition[]) {
  expect(screen.getByLabelText('Draft').textContent).toBe(JSON.stringify(expected));
}

const feature: ResearchFeature = {
  id: 'node/1',
  layerId: 'healthcare',
  title: 'Live care facility',
  geometry: { type: 'Point', coordinates: [73.85, 18.52] },
  mode: 'current',
  status: 'operational',
  impact: 'positive',
  explanation: 'A source-backed facility returned by the layer service.',
  attributes: [
    { label: 'Operator', value: 'Test operator' },
    { label: 'Opening hours', value: '24/7' },
  ],
  source: { name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/node/1', sourceType: 'community', fetchedAt: '2026-07-26T12:00:00.000Z' },
  confidence: { evidence: 'medium', geography: 'exact' }
};

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function errorResponse(error: unknown): Response {
  return new Response(JSON.stringify({ error }), { status: 422, headers: { 'Content-Type': 'application/json' } });
}

function layerResponse(
  layerId: 'healthcare' | 'roads' | 'flood',
  features: readonly ResearchFeature[],
  level: 'available' | 'unavailable',
  responseArea: AreaSelection = area
): LayerQueryResponse {
  return {
    area: responseArea,
    mode: layerId === 'flood' ? 'future' : 'current',
    layers: [{
      layerId,
      features,
      coverage: {
        layerId,
        level,
        message: level === 'unavailable' ? 'No live future source adapter is configured for this layer; no features were generated.' : 'Live OpenStreetMap query completed with one feature.',
        sourcesChecked: [],
        sourcesSucceeded: level === 'available' ? [{ name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/' }] : [],
        truncated: false,
        generatedAt: '2026-07-26T12:00:00.000Z',
        retryable: false,
      }
    }],
    nonSpatialEvidence: [],
    providerOutcomes: [],
    generatedAt: '2026-07-26T12:00:00.000Z'
  };
}

function retryableFailure(layer: LayerResult): LayerResult {
  return {
    ...layer, features: [],
    coverage: { ...layer.coverage, level: 'failed', message: 'Synthetic provider failure', sourcesSucceeded: [], retryable: true },
  };
}

function requestedLayers(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter(([input]) => input === '/api/layers/query')
    .map(([, init]) => (JSON.parse(init.body) as LayerQueryRequest).layerIds);
}

async function searchAndConfirm() {
  fireEvent.change(screen.getByLabelText('Search for an area'), { target: { value: 'Pune' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  await screen.findByText('Pune, Maharashtra, India');
  fireEvent.click(screen.getByRole('button', { name: /Pune, Maharashtra, India/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm area' }));
}

describe('ResearchWorkspace orchestration', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('undoes through an empty draft, preserves hidden points, and submits the corrected closed ring', async () => {
    const savedArea = { ...area, id: 'user:test' };
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(errorResponse('Invalid boundary'))
      .mockResolvedValueOnce(jsonResponse({ area: savedArea }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }));
    render(<ResearchWorkspace />);
    await searchAndConfirm();
    click('Edit boundary');
    click('Finish boundary');
    expect(screen.getByRole('alert')).toHaveTextContent('Add at least three');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    click('Add point 1');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    click('Add point 2');
    click('Undo last point');
    expectDraft(points.slice(0, 1));
    click('Undo last point');
    expectDraft([]);

    click('Add point 1');
    click('Add point 2');
    click('Add point 3');
    click('Preview on');
    expectDraft(points.slice(0, 3));
    expect(screen.getByLabelText('Mapped boundary')).toHaveTextContent(area.id);
    click('Finish boundary');
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid boundary');
    expectDraft(points.slice(0, 3));

    click('Undo last point');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    click('Add point 4');
    click('Preview off');
    click('Finish boundary');
    expect(fetchMock.mock.calls[3][0]).toBe('/api/areas/boundary');
    expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({
      displayName: area.displayName,
      geometry: { type: 'Polygon', coordinates: [[points[0], points[1], points[3], points[0]]] },
    });
    await waitFor(() => expect(screen.getByLabelText('Mapped boundary')).toHaveTextContent(savedArea.id));
    expect(screen.queryByLabelText('Draft')).not.toBeInTheDocument();
    click('Edit boundary');
    expectDraft([]);
    expect(screen.getByRole('button', { name: 'Preview on' })).toBeInTheDocument();
  });

  it.each(['cancel', 'confirm'] as const)('discards the draft and ignores a late save after %s', async (action) => {
    const nextArea = { ...area, id: 'osm:relation/456', displayName: 'Other synthetic area' };
    let completeSave!: (response: Response) => void;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { completeSave = resolve; }))
      .mockResolvedValueOnce(jsonResponse({ results: [nextArea] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }));
    render(<ResearchWorkspace />);
    await searchAndConfirm();
    click('Edit boundary');
    click('Add point 1');
    click('Add point 2');
    click('Add point 3');
    click('Preview on');
    click('Finish boundary');

    if (action === 'cancel') {
      click('Cancel boundary editing');
    } else {
      fireEvent.change(screen.getByLabelText('Search for an area'), { target: { value: 'Other area' } });
      click('Search');
      fireEvent.click(await screen.findByRole('button', { name: /Other synthetic area/ }));
      click('Confirm area');
    }

    expect(fetchMock.mock.calls[2][1].signal.aborted).toBe(true);
    await act(async () => completeSave(jsonResponse({ area: { ...area, id: 'user:stale' } })));
    expect(screen.getByLabelText('Mapped boundary')).toHaveTextContent(action === 'cancel' ? area.id : nextArea.id);
    expect(screen.queryByLabelText('Draft')).not.toBeInTheDocument();
    click('Edit boundary');
    expectDraft([]);
    expect(screen.getByRole('button', { name: 'Preview on' })).toBeInTheDocument();
  });

  it('does not request APIs before submit, requires confirmation, then queries only after a layer is toggled and exposes its source link', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({
        results: [area],
        source: {
          name: 'OpenStreetMap Nominatim',
          url: 'https://nominatim.openstreetmap.org/',
          attribution: 'Search data © OpenStreetMap contributors, via Nominatim'
        }
      }))
      .mockResolvedValueOnce(jsonResponse({ area, mode: 'current', layers: [] }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('healthcare', [feature], 'available')));
    render(<ResearchWorkspace />);

    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Search for an area'), { target: { value: 'Pune' } });
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await screen.findByText('Pune, Maharashtra, India');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/areas/search?q=Pune');
    expect(screen.getByRole('link', { name: 'Search data © OpenStreetMap contributors, via Nominatim' }))
      .toHaveAttribute('href', 'https://nominatim.openstreetmap.org/');

    fireEvent.click(screen.getByRole('button', { name: /Pune, Maharashtra, India/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm area' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Boundary confirmed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm area' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: /Healthcare/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[2][0]).toBe('/api/layers/query');
    const request = JSON.parse(fetchMock.mock.calls[2][1].body);
    expect(request).toEqual({ areaId: area.id, mode: 'current', layerIds: ['healthcare'] });
    expect(request).not.toHaveProperty('area');
    expect(request).not.toHaveProperty('geometry');

    await screen.findByRole('button', { name: 'Select returned evidence (1)' });
    fireEvent.click(screen.getByRole('button', { name: 'Select returned evidence (1)' }));
    expect(screen.getByRole('link', { name: 'Open original source' })).toHaveAttribute('href', feature.source.url);
    expect(screen.getByText('Mapped attributes')).toBeInTheDocument();
    expect(screen.getByText('Test operator')).toBeInTheDocument();
  });

  it('keeps loaded features when the same boundary is confirmed again', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('healthcare', [feature], 'available')));
    render(<ResearchWorkspace />);

    await searchAndConfirm();
    fireEvent.click(screen.getByRole('checkbox', { name: /Healthcare/i }));
    await screen.findByRole('button', { name: 'Select returned evidence (1)' });

    fireEvent.click(screen.getByRole('button', { name: /Pune, Maharashtra, India/ }));
    click('Confirm area');
    expect(screen.getByRole('button', { name: 'Select returned evidence (1)' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('adopts a changed boundary returned by the layer response', async () => {
    const changed: AreaSelection = { ...area, bbox: [73.72, 18.42, 73.88, 18.58], geometry: { type: 'Polygon', coordinates: [[[73.72, 18.42], [73.88, 18.42], [73.88, 18.58], [73.72, 18.42]]] } };
    fetchMock.mockImplementation(async (input: string) => {
      if (input.startsWith('/api/areas/search')) return jsonResponse({ results: [area] });
      if (input.startsWith('/api/areas/catalog')) return jsonResponse({ layers: [] });
      if (input === '/api/layers/query') return jsonResponse(layerResponse('healthcare', [feature], 'available', changed));
      throw new Error(`Unexpected request: ${input}`);
    });
    render(<ResearchWorkspace />);
    await searchAndConfirm();
    fireEvent.click(screen.getByRole('checkbox', { name: /Healthcare/i }));
    await waitFor(() => expect(screen.getByLabelText('Mapped boundary')).toHaveTextContent('73.72,18.42,73.88,18.58'));
    expect(screen.getByRole('button', { name: 'Select returned evidence (1)' })).toBeInTheDocument();
  });

  it('preserves evidence and coverage when the active mode is selected again', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('healthcare', [feature], 'available')));
    render(<ResearchWorkspace />);

    await searchAndConfirm();
    fireEvent.click(screen.getByRole('checkbox', { name: /Healthcare/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Select returned evidence (1)' }));

    click('current');
    expect(screen.queryByText('Loading', { exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open original source' })).toHaveAttribute('href', feature.source.url);
    click('Existing conditions');
    expect(screen.getByRole('heading', { name: 'No evidence selected' })).toBeInTheDocument();
    expect(screen.queryByText('Loading', { exact: true })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('queries a retryable layer response again when the layer is enabled again', async () => {
    const retryable = layerResponse('healthcare', [], 'unavailable');
    const [layer] = retryable.layers;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(jsonResponse({
        ...retryable,
        layers: [{ ...layer, coverage: { ...layer.coverage, level: 'failed', retryable: true } }],
      }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('healthcare', [feature], 'available')));
    render(<ResearchWorkspace />);

    await searchAndConfirm();
    const healthcare = screen.getByRole('checkbox', { name: /Healthcare/i });
    fireEvent.click(healthcare);
    await screen.findAllByText('failed', { exact: true });
    fireEvent.click(healthcare);
    fireEvent.click(healthcare);
    await screen.findByRole('button', { name: 'Select returned evidence (1)' });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('retries Healthcare without refetching healthy Roads and still refreshes both on demand', async () => {
    const road = { ...feature, layerId: 'roads' as const, title: 'Original road' };
    const roads = layerResponse('roads', [road], 'available');
    const refreshed = layerResponse('roads', [{ ...road, title: 'Refreshed road' }], 'available');
    const healthcare = layerResponse('healthcare', [feature], 'available');
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(jsonResponse(roads))
      .mockResolvedValueOnce(jsonResponse({ ...healthcare, layers: [retryableFailure(healthcare.layers[0])] }))
      .mockResolvedValueOnce(jsonResponse(healthcare))
      .mockResolvedValueOnce(jsonResponse({ ...roads, layers: [...refreshed.layers, ...healthcare.layers] }));
    render(<ResearchWorkspace />);
    await searchAndConfirm();
    const roadControl = screen.getByRole('checkbox', { name: /Road network/i });
    const healthControl = screen.getByRole('checkbox', { name: /Healthcare/i });
    fireEvent.click(roadControl);
    await screen.findByRole('button', { name: /Original road/ });
    fireEvent.click(healthControl);
    await screen.findAllByText('Synthetic provider failure', { exact: false });

    fireEvent.click(healthControl);
    fireEvent.click(healthControl);
    await screen.findByRole('button', { name: /Live care facility/ });
    expect(roadControl).toBeChecked();
    expect(healthControl).toBeChecked();
    expect(screen.getByRole('button', { name: /Original road/ })).toBeInTheDocument();
    expect(screen.queryByText('Synthetic provider failure', { exact: false })).not.toBeInTheDocument();
    expect(requestedLayers(fetchMock)).toEqual([['roads'], ['healthcare'], ['healthcare']]);

    click('Refresh selected layers');
    expect(requestedLayers(fetchMock).at(-1)).toEqual(['roads', 'healthcare']);
    await screen.findByRole('button', { name: /Refreshed road/ });
    expect(screen.queryByText('Original road')).not.toBeInTheDocument();
  });

  it('ignores a late aborted layer reply and does not cache its evidence', async () => {
    const road = { ...feature, layerId: 'roads' as const, title: 'Original road' };
    const roads = layerResponse('roads', [road], 'available');
    const oldHealth = layerResponse('healthcare', [{ ...feature, title: 'Abandoned report' }], 'available');
    let finishOld!: (response: Response) => void;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(jsonResponse(roads))
      .mockImplementationOnce(() => new Promise<Response>(resolve => { finishOld = resolve; }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('healthcare', [feature], 'available')));
    render(<ResearchWorkspace />);
    await searchAndConfirm();
    fireEvent.click(screen.getByRole('checkbox', { name: /Road network/i }));
    await screen.findByRole('button', { name: /Original road/ });
    const healthControl = screen.getByRole('checkbox', { name: /Healthcare/i });
    fireEvent.click(healthControl);
    await waitFor(() => expect(finishOld).toBeDefined());
    fireEvent.click(healthControl);
    expect(fetchMock.mock.calls[3][1].signal.aborted).toBe(true);

    fireEvent.click(healthControl);
    await screen.findByRole('button', { name: /Live care facility/ });
    await act(async () => finishOld(jsonResponse(oldHealth)));
    expect(screen.getByRole('button', { name: /Original road/ })).toBeInTheDocument();
    expect(screen.queryByText('Abandoned report')).not.toBeInTheDocument();
    fireEvent.click(healthControl);
    fireEvent.click(healthControl);
    expect(await screen.findByRole('button', { name: /Live care facility/ })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('fetches selected layers on the new boundary before combining evidence', async () => {
    const road = { ...feature, layerId: 'roads' as const, title: 'Old boundary road' };
    const newRoad = { ...road, title: 'New boundary road' };
    const healthResponse = layerResponse('healthcare', [feature], 'available', revisedArea);
    const updatedRoad = layerResponse('roads', [newRoad], 'available', revisedArea);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('roads', [road], 'available')))
      .mockResolvedValueOnce(jsonResponse(healthResponse))
      .mockResolvedValueOnce(jsonResponse({ ...healthResponse, layers: [...updatedRoad.layers, ...healthResponse.layers] }));
    render(<ResearchWorkspace />);
    await searchAndConfirm();
    fireEvent.click(screen.getByRole('checkbox', { name: /Road network/i }));
    await screen.findByRole('button', { name: /Old boundary road/ });
    fireEvent.click(screen.getByRole('checkbox', { name: /Healthcare/i }));
    await screen.findByRole('button', { name: /New boundary road/ });
    expect(screen.queryByText('Old boundary road')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Mapped boundary')).toHaveTextContent('73.72,18.42,73.88,18.58');
    expect(requestedLayers(fetchMock)).toEqual([['roads'], ['healthcare'], ['roads', 'healthcare']]);
  });

  it('evicts old geometry even if the full fallback request fails', async () => {
    const cache = new ResearchLayerCache();
    const roadRequest: LayerQueryRequest = { areaId: area.id, mode: 'current', layerIds: ['roads'] };
    const older = layerResponse('roads', [], 'available');
    const newer = layerResponse('roads', [], 'available', revisedArea);
    cache.store(roadRequest, area, older.layers);
    fetchMock
      .mockResolvedValueOnce(jsonResponse(layerResponse('healthcare', [feature], 'available', revisedArea)))
      .mockResolvedValueOnce(errorResponse('Boundary reload failed'))
      .mockResolvedValueOnce(jsonResponse(newer));
    const { signal } = new AbortController();
    await expect(cache.query({ ...roadRequest, layerIds: ['roads', 'healthcare'] }, signal)).rejects.toThrow('Boundary reload failed');
    await expect(cache.query(roadRequest, signal)).resolves.toMatchObject({ area: revisedArea, fetched: newer.layers });
    expect(requestedLayers(fetchMock)).toEqual([['healthcare'], ['roads', 'healthcare'], ['roads']]);
  });

  it('hides an unchecked layer even when refreshing the remaining layers fails', async () => {
    const roads = layerResponse('roads', [], 'unavailable');
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('healthcare', [feature], 'available')))
      .mockResolvedValueOnce(jsonResponse({ ...roads, layers: [retryableFailure(roads.layers[0])] }))
      .mockResolvedValueOnce(errorResponse('Road source unavailable'));
    render(<ResearchWorkspace />);

    await searchAndConfirm();
    const healthcare = screen.getByRole('checkbox', { name: /Healthcare/i });
    fireEvent.click(healthcare);
    await screen.findByRole('button', { name: 'Select returned evidence (1)' });
    fireEvent.click(screen.getByRole('checkbox', { name: /Road network/i }));
    await waitFor(() => expect(screen.queryByText('Loading', { exact: true })).not.toBeInTheDocument());
    fireEvent.click(healthcare);

    expect(await screen.findByRole('alert')).toHaveTextContent('Road source unavailable');
    expect(screen.getByRole('button', { name: 'Select returned evidence (0)' })).toBeInTheDocument();
  });

  it('shows future unavailability only when the API reports it', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ area, mode: 'current', layers: [] }))
      .mockResolvedValueOnce(jsonResponse({ area, mode: 'future', layers: [] }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('flood', [], 'unavailable')));
    render(<ResearchWorkspace />);

    await searchAndConfirm();
    fireEvent.click(screen.getByRole('button', { name: 'future' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Flood risk/i }));
    await screen.findAllByText(/No live future source adapter is configured/i);
    expect(screen.getAllByText('unavailable').length).toBeGreaterThan(0);
  });

  it('shows a layer API error returned by the server and clears it after a successful retry', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ area, mode: 'current', layers: [] }))
      .mockResolvedValueOnce(errorResponse('This layer is not available for the selected area.'))
      .mockResolvedValueOnce(jsonResponse(layerResponse('healthcare', [feature], 'available')));
    render(<ResearchWorkspace />);

    await searchAndConfirm();
    fireEvent.click(screen.getByRole('checkbox', { name: /Healthcare/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This layer is not available for the selected area.');

    fireEvent.click(screen.getByRole('checkbox', { name: /Healthcare/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Healthcare/i }));

    await screen.findByRole('button', { name: 'Select returned evidence (1)' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('clears a layer error when the last selected layer is removed', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ area, mode: 'current', layers: [] }))
      .mockResolvedValueOnce(errorResponse('This layer is not available for the selected area.'));
    render(<ResearchWorkspace />);

    await searchAndConfirm();
    const healthcare = screen.getByRole('checkbox', { name: /Healthcare/i });
    fireEvent.click(healthcare);
    expect(await screen.findByRole('alert')).toHaveTextContent('This layer is not available for the selected area.');

    fireEvent.click(healthcare);

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('keeps the draft and confirmed area when a successful save omits the boundary', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(jsonResponse({ area: null }));
    render(<ResearchWorkspace />);
    await searchAndConfirm();
    click('Edit boundary');
    for (const index of [1, 2, 3]) click(`Add point ${index}`);
    click('Finish boundary');

    expect(await screen.findByRole('alert')).toHaveTextContent('Boundary could not be saved');
    expectDraft(points.slice(0, 3));
    expect(screen.getByLabelText('Mapped boundary')).toHaveTextContent(area.id);
  });

  it('rejects a layer result for a different area before replacing the map', async () => {
    const other = { ...area, id: 'osm:relation/456' };
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('healthcare', [feature], 'available', other)));
    render(<ResearchWorkspace />);
    await searchAndConfirm();
    fireEvent.click(screen.getByRole('checkbox', { name: /Healthcare/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Layer response does not match');
    expect(screen.getByLabelText('Mapped boundary')).toHaveTextContent(area.id);
    expect(screen.getByRole('button', { name: 'Select returned evidence (0)' })).toBeInTheDocument();
  });

  it('discards old evidence across modes when the same area ID acquires a new boundary', async () => {
    const changed: AreaSelection = {
      ...area,
      geometry: { type: 'Polygon', coordinates: [[[73.7, 18.4], [73.8, 18.4], [73.8, 18.5], [73.7, 18.4]]] },
      bbox: [73.7, 18.4, 73.8, 18.5],
    };
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('healthcare', [feature], 'available')))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('flood', [], 'unavailable', changed)))
      .mockResolvedValueOnce(jsonResponse({ layers: [] }))
      .mockResolvedValueOnce(errorResponse('Refresh failed'));
    render(<ResearchWorkspace />);
    await searchAndConfirm();
    fireEvent.click(screen.getByRole('checkbox', { name: /Healthcare/i }));
    await screen.findByRole('button', { name: 'Select returned evidence (1)' });
    click('future');
    fireEvent.click(screen.getByRole('checkbox', { name: /Flood risk/i }));
    expect(await screen.findByRole('list', { name: 'Selected layer coverage' })).toHaveTextContent(/No live future source adapter is configured/i);
    click('current');

    expect(await screen.findByRole('alert')).toHaveTextContent('Refresh failed');
    expect(screen.getByLabelText('Mapped boundary')).toHaveTextContent(changed.bbox.join(','));
    expect(screen.getByRole('button', { name: 'Select returned evidence (0)' })).toBeInTheDocument();
    expect(screen.queryByText(/one feature/i)).not.toBeInTheDocument();
  });

  it('adopts an authoritative boundary change without repeatedly re-querying it', async () => {
    const authoritativeArea: AreaSelection = {
      ...area,
      geometry: { type: 'Polygon', coordinates: [[[73.6, 18.3], [74, 18.3], [74, 18.7], [73.6, 18.3]]] },
      bbox: [73.6, 18.3, 74, 18.7]
    };
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ results: [area] }))
      .mockResolvedValueOnce(jsonResponse({ area, mode: 'current', layers: [] }))
      .mockResolvedValueOnce(jsonResponse(layerResponse('healthcare', [feature], 'available', authoritativeArea)));
    render(<ResearchWorkspace />);

    await searchAndConfirm();
    expect(screen.getByLabelText('Mapped boundary')).toHaveTextContent(`${area.id}: ${area.bbox.join(',')}`);
    fireEvent.click(screen.getByRole('checkbox', { name: /Healthcare/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('Mapped boundary')).toHaveTextContent(`${authoritativeArea.id}: ${authoritativeArea.bbox.join(',')}`);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ areaId: area.id, mode: 'current', layerIds: ['healthcare'] });
  });
});
