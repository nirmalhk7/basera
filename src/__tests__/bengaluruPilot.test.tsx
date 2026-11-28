import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BengaluruPilot } from '@/components/city-plans/BengaluruPilot';

vi.mock('next/dynamic', () => ({ default: () => () => null }));
afterEach(cleanup);

it('shows dated official releases for built and proposed records and keeps missing evidence unmapped', () => {
  render(<BengaluruPilot />);
  const filter = within(screen.getByRole('group', { name: 'Evidence status' }));
  const detail = within(screen.getByRole('region', { name: 'Whitefield (Kadugodi) to Krishnarajapura' }));
  expect(detail.getByRole('link', { name: /inauguration/i })).toHaveAttribute('href', expect.stringContaining('PRID=1910674'));
  expect(detail.getByText('25 March 2023')).toHaveAttribute('datetime', '2023-03-25');

  fireEvent.click(filter.getByRole('button', { name: 'Proposed' }));
  expect(detail.getByRole('link', { name: /cabinet approval/i })).toHaveAttribute('href', expect.stringContaining('PRID=2046079'));
  expect(detail.getByText('16 August 2024')).toHaveAttribute('datetime', '2024-08-16');

  fireEvent.click(filter.getByRole('button', { name: 'Unknown' }));
  expect(screen.getByRole('status')).toHaveTextContent('Unknown evidence has no mappable location');
  expect(detail.getByText('No official source or publication date available in this pilot.')).toBeInTheDocument();
  expect(detail.getByText('Unmapped. No parcel geometry available.')).toBeInTheDocument();
  expect(detail.queryByRole('link')).not.toBeInTheDocument();
});
