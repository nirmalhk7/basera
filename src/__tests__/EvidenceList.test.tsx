import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EvidenceList } from '@/components/research/EvidenceList';
import type { ResearchFeature } from '@/types/research';

const feature: ResearchFeature = {
  id: 'node/1', layerId: 'healthcare', title: 'Example clinic', mode: 'current', status: 'operational', impact: 'unclear',
  explanation: 'Synthetic test record', geometry: { type: 'Point', coordinates: [73.8, 18.5] },
  source: { name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/node/1', sourceType: 'community', fetchedAt: '2026-01-01T00:00:00Z' },
  confidence: { evidence: 'medium', geography: 'exact' },
};

describe('returned evidence list', () => {
  it('filters only returned layer features and selects one for inspection', () => {
    const select = vi.fn();
    const offMap: ResearchFeature = { ...feature, id: 'node/2', title: 'Example school', layerId: 'education', geometry: undefined };
    render(<EvidenceList features={[feature, offMap]} selectedFeature={null} onSelect={select} />);
    expect(screen.getByText('2 of 2 returned layer features')).toBeInTheDocument();
    expect(screen.getByText(/Off map/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filter returned layer features'), { target: { value: 'HEALTHCARE' } });
    expect(screen.getByText('1 of 2 returned layer features')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Example clinic/ }));
    expect(select).toHaveBeenCalledWith(feature);
    fireEvent.change(screen.getByLabelText('Filter returned layer features'), { target: { value: 'missing' } });
    expect(screen.getByText('No returned layer features match this filter.')).toBeInTheDocument();
  });
  it('matches the displayed layer name and the internal alias', () => {
    const transport: ResearchFeature = { ...feature, layerId: 'transport', title: 'Example station' };
    render(<EvidenceList features={[transport]} selectedFeature={null} onSelect={vi.fn()} />);
    const filter = screen.getByLabelText('Filter returned layer features');
    fireEvent.change(filter, { target: { value: 'public transport' } });
    expect(screen.getByRole('button', { name: /Example station.*Public transport/ })).toBeInTheDocument();
    fireEvent.change(filter, { target: { value: 'transport' } });
    expect(screen.getByText('1 of 1 returned layer features')).toBeInTheDocument();
  });

});
