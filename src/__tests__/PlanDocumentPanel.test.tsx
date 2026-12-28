import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PlanDocumentPanel } from '@/components/city-plans/PlanDocumentPanel';

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['network failure', new TypeError('Connection terminated')],
  ['source failure', new Response(JSON.stringify({ coverage: 'failed', documents: [] }))],
  ['incomplete successful response', new Response(JSON.stringify({ coverage: 'partial' }))],
  ['incomplete document', new Response(JSON.stringify({ coverage:'partial', note:'Broken', documents:[{title:'Missing fields'}] }))],
])('keeps the previous document batch available after a %s', async (_, failure) => {
  const firstBatch = {
    area: 'Delhi',
    batch: 1,
    coverage: 'partial',
    documents: [],
    hasMore: true,
    note: 'Initial batch',
  };
  const secondBatch = { ...firstBatch, batch: 2, hasMore: false, note: 'Second batch' };
  const response = (value: unknown) => new Response(JSON.stringify(value));
  const fetchDocuments = vi.fn().mockResolvedValueOnce(response(firstBatch));
  if (failure instanceof Error) fetchDocuments.mockRejectedValueOnce(failure);
  else fetchDocuments.mockResolvedValueOnce(failure);
  fetchDocuments.mockResolvedValueOnce(response(secondBatch));
  vi.stubGlobal('fetch', fetchDocuments);
  render(<PlanDocumentPanel city="delhi" onCoverage={vi.fn()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Compile PDFs' }));
  await screen.findByText('Initial batch');
  fireEvent.click(screen.getByRole('button', { name: 'Next batch' }));

  await screen.findByRole('alert');
  expect(screen.getByText('Initial batch')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Next batch' }));
  await screen.findByText('Second batch');
  expect(fetchDocuments.mock.calls.map(([url]) => url)).toEqual([
    '/api/plans/documents?area=Delhi&batch=1',
    '/api/plans/documents?area=Delhi&batch=2',
    '/api/plans/documents?area=Delhi&batch=2',
  ]);
});

it('retains citations and coverage when a repeat compilation reports a busy source', async () => {
  const onCoverage = vi.fn();
  const previous = {
    area: 'Delhi', batch: 1, coverage: 'partial', note: 'Initial batch',
    documents: [{
      title: 'Synthetic report', url: 'https://example.org/report.pdf', publisher: 'Test authority',
      outcome: 'extracted', format: 'text-pdf',
      evidence: [{ title: 'Station', page: 2, status: 'proposed', locations: [], extent: [], references: [] }],
    }],
  };
  const busy = { ...previous, coverage: 'failed', documents: [], note: 'Another document batch is compiling.' };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(previous)).mockResolvedValueOnce(Response.json(busy)));
  render(<PlanDocumentPanel city="delhi" onCoverage={onCoverage} />);
  const compile = screen.getByRole('button', { name: 'Compile PDFs' });
  fireEvent.click(compile);
  await screen.findByText('Synthetic report');
  fireEvent.click(compile);

  await screen.findByRole('alert');
  expect(screen.getByText('PDF p. 2')).toHaveAttribute('href', 'https://example.org/report.pdf#page=2');
  expect(onCoverage).toHaveBeenLastCalledWith('PDF evidence · unmapped');
});
