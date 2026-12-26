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
