import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, expect, it, vi } from 'vitest';
import type { AreaSelection, GeoPosition } from '@/types/research';
import { isValidAreaGeometry } from '@/utils/researchGeometry';

let ResearchMap: typeof import('@/components/research/ResearchMap').ResearchMap;
beforeAll(async () => {
  // Leaflet probes this browser method when selecting its SVG renderer.
  const svgPrototype = SVGSVGElement.prototype;
  Object.defineProperty(svgPrototype, 'createSVGRect', { configurable: true, value: () => ({}) });
  try {
    ({ ResearchMap } = await import('@/components/research/ResearchMap'));
  } finally {
    Reflect.deleteProperty(svgPrototype, 'createSVGRect');
  }
});

it('records distinct positions when points immediately follow keyboard pans', () => {
  const points: GeoPosition[] = [];
  const { container } = render(<ResearchMap area={area} features={[]} selectedFeatureId={null}
    isEditingBoundary isSavingBoundary={false} draftBoundary={[]} showDraftPreview
    onSelectFeature={vi.fn()} onBoundaryPoint={point => points.push(point)} onUndoBoundaryPoint={vi.fn()}
    onShowDraftPreviewChange={vi.fn()} onFinishBoundary={vi.fn()} onCancelBoundary={vi.fn()} />);
  const map = container.querySelector('.leaflet-container')!;
  const add = screen.getByRole('button', {name:'Add point at map center'});
  for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight']) {
    fireEvent.keyDown(map, {key});
    fireEvent.click(add);
  }
  expect(points).toHaveLength(3);
  expect(isValidAreaGeometry({type:'Polygon', coordinates:[[...points, points[0]]]})).toBe(true);
});

const area: AreaSelection = {
  id: 'osm:relation/123',
  name: 'Test area',
  displayName: 'Synthetic area',
  countryCode: 'in',
  source: { name: 'Test source', url: 'https://example.test' },
  bbox: [73.7, 18.4, 73.9, 18.6],
  geometry: { type: 'Polygon', coordinates: [[[73.7, 18.4], [73.9, 18.4], [73.9, 18.6], [73.7, 18.4]]] },
};

it('renders marker, line and closed polygon previews independently of the confirmed boundary', () => {
  const points: readonly GeoPosition[] = [[73.75, 18.45], [73.85, 18.46], [73.81, 18.55]];
  const props = {
    area, features: [], selectedFeatureId: null, isEditingBoundary: true, isSavingBoundary: false,
    onSelectFeature: vi.fn(), onBoundaryPoint: vi.fn(), onUndoBoundaryPoint: vi.fn(),
    onShowDraftPreviewChange: vi.fn(), onFinishBoundary: vi.fn(), onCancelBoundary: vi.fn(),
  };

  const map = (count: number, showDraftPreview = true) => (
    <ResearchMap {...props} showDraftPreview={showDraftPreview} draftBoundary={points.slice(0, count)} />
  );
  const { container, rerender } = render(map(0));
  const markers = () => container.querySelectorAll('path[stroke="#fbbf24"]:not([stroke-dasharray])');
  const shape = () => container.querySelector('path[stroke="#fbbf24"][stroke-dasharray]');
  const boundary = () => container.querySelector('path[stroke="#67e8f9"]');
  const confirmedPath = boundary();
  expect(confirmedPath).toBeInTheDocument();
  const undo = screen.getByRole('button', { name: 'Undo last point' });
  const finish = screen.getByRole('button', { name: 'Finish boundary' });
  const preview = screen.getByRole('checkbox', { name: 'Show draft preview' });
  fireEvent.click(screen.getByRole('button', { name: 'Add point at map center' }));
  expect(props.onBoundaryPoint).toHaveBeenCalledOnce();
  expect(undo).toBeDisabled();
  expect(finish).toBeDisabled();
  expect(preview).toBeChecked();

  rerender(map(1));
  expect(undo).toBeEnabled();
  expect(markers()).toHaveLength(1);
  expect(shape()).toBeNull();

  rerender(map(2));
  expect(markers()).toHaveLength(2);
  expect(shape()).toHaveAttribute('fill', 'none');
  expect(finish).toBeDisabled();

  rerender(map(3));
  expect(markers()).toHaveLength(3);
  expect(shape()).toHaveAttribute('fill', '#fbbf24');
  expect(finish).toBeEnabled();
  rerender(<ResearchMap {...props} showDraftPreview draftBoundary={[[73.7,18.5],[73.8,18.5],[73.9,18.5]]} />);
  expect(finish).toBeDisabled();
  rerender(map(3));
  fireEvent.click(preview);
  expect(props.onShowDraftPreviewChange).toHaveBeenCalledWith(false);

  rerender(map(3, false));
  expect(preview).not.toBeChecked();
  expect(markers()).toHaveLength(0);
  expect(shape()).toBeNull();
  expect(finish).toBeEnabled();
  expect(boundary()).toBe(confirmedPath);
  fireEvent.click(undo);
  expect(props.onUndoBoundaryPoint).toHaveBeenCalledOnce();

  rerender(map(2));
  expect(markers()).toHaveLength(2);
  expect(shape()).toHaveAttribute('fill', 'none');
  rerender(map(0));
  expect(undo).toBeDisabled();
  expect(finish).toBeDisabled();
  expect(boundary()).toBe(confirmedPath);
});

it('highlights only the selected layer when an entity appears in two layers', () => {
  const base = {
    id: 'node/1', title: 'Synthetic facility', geometry: { type: 'Point' as const, coordinates: [73.8, 18.5] as const },
    mode: 'current' as const, status: 'operational' as const, impact: 'unclear' as const, explanation: 'Fixture',
    source: { name: 'Fixture', url: 'https://example.test', sourceType: 'community' as const, fetchedAt: '2026-01-01' },
    confidence: { evidence: 'medium' as const, geography: 'exact' as const },
  };
  const props = {
    area, features: [{ ...base, layerId: 'healthcare' as const }, { ...base, layerId: 'emergency' as const }],
    selectedFeatureId: base.id, selectedFeatureLayerId: 'healthcare' as const,
    isEditingBoundary: false, isSavingBoundary: false, draftBoundary: [], showDraftPreview: true,
    onSelectFeature: vi.fn(), onBoundaryPoint: vi.fn(), onUndoBoundaryPoint: vi.fn(),
    onShowDraftPreviewChange: vi.fn(), onFinishBoundary: vi.fn(), onCancelBoundary: vi.fn(),
  };
  const { container } = render(<ResearchMap {...props} />);
  expect(container.querySelector('path[stroke="#fb7185"]')).toHaveAttribute('stroke-width', '4');
  expect(container.querySelector('path[stroke="#f43f5e"]')).toHaveAttribute('stroke-width', '2');
});
