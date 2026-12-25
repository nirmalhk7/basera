import React from 'react';
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BengaluruDocuments } from '@/components/research/BengaluruDocuments';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('shows partial city-level document evidence off map with source and page', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ area: 'Bengaluru', coverage: 'partial', compiledAt: '2026-01-01', indexChecked: true, note: 'Partial fixture', documents: [{ title: 'Synthetic report', publisher: 'Fixture authority', url: 'https://example.test/report.pdf', outcome: 'extracted', evidence: [{ page: 3, title: 'Synthetic record', status: 'proposed', dateMention: '2025', locations: [], extent: [], references: [], scope: 'city-specific-index', table: false }] }] })));
  render(<BengaluruDocuments />);
  fireEvent.click(screen.getByRole('button', { name: 'Check BMRCL documents' }));
  expect(await screen.findByText(/Coverage: partial/)).toBeInTheDocument();
  expect(screen.getByText(/Reported stage: proposed/)).toHaveTextContent('geometry and parcel fit unverified');
  expect(screen.getByRole('link', { name: 'Source PDF, page 3' })).toHaveAttribute('href', 'https://example.test/report.pdf#page=3');
});


it.each(['structured', 'http'])('preserves the previous batch and export metadata after a %s failure', async (failure) => {
  const compilation = { area: 'Bengaluru', coverage: 'partial', compiledAt: '2026-01-01', indexChecked: true, batch: 1, hasMore: true, note: 'Partial fixture', documents: [{ title: 'Synthetic report', publisher: 'Fixture authority', url: 'https://example.test/report.pdf', outcome: 'extracted', evidence: [{ page: 3, title: 'Synthetic record', status: 'proposed', locations: [], extent: [], references: [], scope: 'city-specific-index', table: false }] }] };
  const rejected = failure === 'http' ? new Response(null, { status: 503 }) : Response.json({ ...compilation, batch: 2, coverage: 'failed', documents: [] });
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json(compilation)).mockResolvedValueOnce(rejected).mockResolvedValueOnce(Response.json({ ...compilation, batch: 2, hasMore: false }));
  const onSummary = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  render(<BengaluruDocuments onSummary={onSummary} />);
  fireEvent.click(screen.getByRole('button', { name: 'Check BMRCL documents' }));
  await screen.findByRole('button', { name: 'Next batch' });
  fireEvent.click(screen.getByRole('button', { name: 'Next batch' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Batch 2 failed. Showing the last successful batch 1');
  expect(screen.getByRole('link', { name: 'Source PDF, page 3' })).toBeInTheDocument();
  expect(onSummary).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'partial', lastAttempt: { batch: 2, status: 'failed' }, citations: [expect.objectContaining({ page: 3 })] }));
  fireEvent.click(screen.getByRole('button', { name: 'Retry batch 2' }));
  await waitFor(() => expect(onSummary).toHaveBeenLastCalledWith(expect.objectContaining({ batch: 2 })));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
