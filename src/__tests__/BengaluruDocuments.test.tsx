import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BengaluruDocuments } from '@/components/research/BengaluruDocuments';

afterEach(() => vi.unstubAllGlobals());
it('shows partial city-level document evidence off map with source and page', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ area: 'Bengaluru', coverage: 'partial', compiledAt: '2026-01-01', indexChecked: true, note: 'Partial fixture', documents: [{ title: 'Synthetic report', publisher: 'Fixture authority', url: 'https://example.test/report.pdf', outcome: 'extracted', evidence: [{ page: 3, title: 'Synthetic record', status: 'proposed', dateMention: '2025', locations: [], extent: [], references: [], scope: 'city-specific-index', table: false }] }] })));
  render(<BengaluruDocuments />);
  fireEvent.click(screen.getByRole('button', { name: 'Check BMRCL documents' }));
  expect(await screen.findByText(/Coverage: partial/)).toBeInTheDocument();
  expect(screen.getByText(/Reported stage: proposed/)).toHaveTextContent('geometry and parcel fit unverified');
  expect(screen.getByRole('link', { name: 'Source PDF, page 3' })).toHaveAttribute('href', 'https://example.test/report.pdf#page=3');
});
