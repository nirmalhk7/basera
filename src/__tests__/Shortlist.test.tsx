import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Shortlist } from '@/components/buyer/Shortlist';

function card(name: string) {
  const flat = within(screen.getByRole('region', { name }));
  const listing = within(flat.getByRole('group', { name: 'Listing says' }));
  const record = within(flat.getByRole('group', { name: 'Official record you found' }));
  return { flat, listing, record };
}

function enter(field: HTMLElement, value: string) {
  fireEvent.change(field, { target: { value } });
}

it('keeps the current evidence on discard but removes it from the next property and its print handoff', () => {
  render(<Shortlist />);
  const { flat, listing, record } = card('Flat 1');
  const second = card('Flat 2').flat;
  const registration = listing.getByLabelText('Registration number');
  const project = listing.getByLabelText('Registered project or phase name');
  enter(project, 'Alpha');
  enter(registration, 'P111');
  enter(listing.getByLabelText('Promoter legal name'), 'Example Ltd');
  fireEvent.click(flat.getByRole('button', { name: 'Save offer before revision' }));
  enter(project, 'Beta');
  enter(registration, 'P222');
  enter(record.getByLabelText('Registration number'), 'P222');
  enter(flat.getByLabelText('Registry lookup'), 'record-found');
  enter(flat.getByLabelText('Registry page or filing reference'), 'Beta filing');
  enter(flat.getByLabelText('Registry date checked'), '2025-10-03');
  enter(flat.getByLabelText('Offered flat stage'), 'ready');
  enter(flat.getByLabelText('Document coverage'), 'same');
  enter(flat.getByLabelText('Phase document reference'), 'OC-BETA');
  enter(flat.getByLabelText('Phase document date checked'), '2025-10-04');
  enter(flat.getByLabelText('Station claimed in listing'), 'Example station');
  enter(flat.getByLabelText('Operator name or project authority'), 'Example operator');
  enter(flat.getByLabelText('Parcel survey or subdivision reference'), 'Survey 7');
  enter(flat.getByLabelText('Parcel planning source reference'), 'Parcel sheet');
  enter(second.getByLabelText('Phase document reference'), 'OC-SECOND');
  fireEvent.click(screen.getByRole('button', { name: 'Discard saved offer' }));
  enter(project, '  BETA ');
  expect(flat.getByLabelText('Phase document reference')).toHaveValue('OC-BETA');
  expect(screen.getByText('Phase document reported')).toBeInTheDocument();

  enter(project, 'Gamma');
  expect(flat.getByLabelText('Phase document reference')).toHaveValue('');
  enter(registration, 'P333');
  expect(flat.getByLabelText('Document coverage')).toHaveValue('unknown');
  expect(flat.getByLabelText('Offered flat stage')).toHaveValue('ready');
  expect(flat.getByLabelText('Registry lookup')).toHaveValue('not-checked');
  expect(record.getByLabelText('Registration number')).toHaveValue('');
  for (const label of ['Registry page or filing reference', 'Registry date checked', 'Phase document reference', 'Phase document date checked']) {
    expect(flat.getByLabelText(label)).toHaveValue('');
  }
  expect(screen.queryByText('Phase document reported')).not.toBeInTheDocument();
  expect(screen.queryByText(/OC-BETA|Beta filing|2025-10-0[34]/)).not.toBeInTheDocument();
  expect(flat.getByText('Example operator')).toBeInTheDocument();
  expect(flat.getByText('Parcel sheet')).toBeInTheDocument();
  expect(second.getByText('OC-SECOND')).toBeInTheDocument();
});

it('invalidates a changed registration even if only the other flat has a saved offer', () => {
  render(<Shortlist />);
  const { flat, listing } = card('Flat 2');
  const registration = listing.getByLabelText('Registration number');
  enter(registration, 'P222');
  enter(flat.getByLabelText('Phase document reference'), 'OC-BETA');
  fireEvent.click(card('Flat 1').flat.getByRole('button', { name: 'Save offer before revision' }));
  enter(registration, '');
  enter(registration, 'P222');
  expect(flat.getByLabelText('Phase document reference')).toHaveValue('');
});

it('keeps independently entered station and parcel sources outside revision mode', () => {
  render(<Shortlist />);
  const { flat } = card('Flat 1');
  const source = flat.getByLabelText('Operator source URL');
  const sheet = flat.getByLabelText('Parcel planning source reference');
  enter(source, 'https://example.org/station');
  enter(sheet, 'Parcel sheet');
  enter(flat.getByLabelText('Station claimed in listing'), 'Example station');
  enter(flat.getByLabelText('Parcel survey or subdivision reference'), 'Survey 7');
  expect(source).toHaveValue('https://example.org/station');
  expect(sheet).toHaveValue('Parcel sheet');
});

it('keeps the assessment made when the offer was saved after the current check date is corrected', () => {
  render(<Shortlist />);
  const { flat, listing } = card('Flat 1');
  enter(listing.getByLabelText('Registration number'), 'P123');
  enter(listing.getByLabelText('Registered project or phase name'), 'Synthetic Phase');
  enter(listing.getByLabelText('Promoter legal name'), 'Example Ltd');
  enter(flat.getByLabelText('Offered flat stage'), 'ready');
  enter(flat.getByLabelText('Document coverage'), 'same');
  enter(flat.getByLabelText('Phase document reference'), 'OC-SAVED-FUTURE');
  enter(flat.getByLabelText('Phase document date checked'), '2099-01-01');
  fireEvent.click(flat.getByRole('button', { name: 'Save offer before revision' }));

  enter(flat.getByLabelText('Phase document date checked'), '2025-10-04');
  const current = within(screen.getByRole('table', { name: 'What to check before visiting' }));
  expect(current.getByText('Phase document reported')).toBeInTheDocument();
  expect(current.queryByText('Phase evidence incomplete')).not.toBeInTheDocument();
  const revision = within(screen.getByRole('table', { name: 'Flat 1 revised offer' }));
  const [historical, revised] = within(revision.getByRole('row', { name: /Registered phase/ })).getAllByRole('cell');
  expect(historical).toHaveTextContent('Saved phase assessment: Phase evidence incomplete');
  expect(historical).toHaveTextContent('Reported phase check date: 2099-01-01');
  expect(revised).not.toHaveTextContent(/2099-01-01|Phase evidence incomplete/);
  fireEvent.click(screen.getByRole('button', { name: 'Discard saved offer' }));
  expect(screen.queryByText(/2099-01-01/)).not.toBeInTheDocument();
  expect(current.getByText('Phase document reported')).toBeInTheDocument();
});
