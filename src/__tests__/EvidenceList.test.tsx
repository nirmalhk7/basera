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
  it('filters only returned records and selects one for inspection', () => {
    const select = vi.fn();
    const offMap: ResearchFeature = { ...feature, id: 'node/2', title: 'Example school', layerId: 'education', geometry: undefined };
    render(<EvidenceList features={[feature, offMap]} selectedFeature={null} onSelect={select} />);
    expect(screen.getByText('2 of 2 returned records')).toBeInTheDocument();
    expect(screen.getByText(/Off map/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filter returned records'), { target: { value: 'HEALTHCARE' } });
    expect(screen.getByText('1 of 2 returned records')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Example clinic/ }));
    expect(select).toHaveBeenCalledWith(feature);
    fireEvent.change(screen.getByLabelText('Filter returned records'), { target: { value: 'missing' } });
    expect(screen.getByText('No returned records match this filter.')).toBeInTheDocument();
  });
});
