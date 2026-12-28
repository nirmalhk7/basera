import { describe, expect, it } from 'vitest';
import { puneTransitSources } from '@/domain/shortlist';
import { blankFlat, compareOfferSubjects, startOfferRevision, updateRevisedOffer, type Flat } from '@/domain/shortlistOffer';

function offeredFlat(): Flat {
  const flat = blankFlat();
  const phase = { project: 'Pune Phase A', registration: 'P123', promoter: 'Example Ltd' };
  const checked = '2025-08-01';
  return {
    ...flat,
    registry: { claim: phase, record: { ...phase }, lookup: 'record-found', checked, reference: 'Registry filing A' },
    phase: { stage: 'ready', match: 'same', reference: 'OC-A', checked },
    parcel: { reference: 'Survey 2/1', source: 'Local planning sheet A', checked },
    transit: {
      station: 'Example Station', proximity: 'Listing says walkable', operator: 'Pune Metro', operatorStation: 'Example Station',
      evidence: { claim: 'operating', observed: 'operating', source: puneTransitSources.service, published: checked, checked },
    },
  };
}

describe('revising the offer for the same flat', () => {
  it('invalidates registry and occupancy while keeping parcel and station evidence', () => {
    const baseline = offeredFlat();
    const current = { ...baseline, registry: { ...baseline.registry, claim: { ...baseline.registry.claim, project: 'Pune Phase B' } } };
    const revised = updateRevisedOffer(baseline, current);
    expect(compareOfferSubjects(baseline, revised)).toEqual({ phase: 'changed', parcel: 'same', station: 'same' });
    expect(revised.registry).toMatchObject({ lookup: 'not-checked', reference: '', checked: '', record: blankFlat().registry.record });
    expect(revised.phase).toMatchObject({ stage: 'ready', match: 'unknown', reference: '', checked: '' });
    expect(revised.parcel).toEqual(baseline.parcel);
    expect(revised.transit).toEqual(baseline.transit);
    expect(baseline.phase.reference).toBe('OC-A');
  });

  it('rechecks only parcel applicability when the subdivision changes', () => {
    const baseline = offeredFlat();
    const revised = updateRevisedOffer(baseline, { ...baseline, parcel: { ...baseline.parcel, reference: 'Survey 2/2' } });
    expect(compareOfferSubjects(baseline, revised)).toEqual({ phase: 'same', parcel: 'changed', station: 'same' });
    expect(revised.parcel).toEqual({ reference: 'Survey 2/2', source: '', checked: '' });
    expect(revised.registry).toEqual(baseline.registry);
    expect(revised.phase).toEqual(baseline.phase);
    expect(revised.transit).toEqual(baseline.transit);
  });

  it('invalidates only station evidence when the advertised station changes', () => {
    const baseline = offeredFlat();
    const revised = updateRevisedOffer(baseline, { ...baseline, transit: { ...baseline.transit, station: 'Another Station' } });
    expect(compareOfferSubjects(baseline, revised)).toEqual({ phase: 'same', parcel: 'same', station: 'changed' });
    expect(revised.transit).toMatchObject({ operator: '', operatorStation: '', evidence: { observed: 'unknown', source: '', checked: '', claim: 'operating' } });
    expect(revised.registry).toEqual(baseline.registry);
    expect(revised.phase).toEqual(baseline.phase);
    expect(revised.parcel).toEqual(baseline.parcel);
  });

  it('keeps complete case and whitespace equivalent subjects and does not upgrade an outage', () => {
    const baseline = offeredFlat();
    baseline.registry.lookup = 'portal-unavailable';
    const revised = updateRevisedOffer(baseline, {
      ...baseline,
      registry: { ...baseline.registry, claim: { ...baseline.registry.claim, project: '  PUNE   Phase A  ' } },
      transit: { ...baseline.transit, station: 'example  station ' },
      parcel: { ...baseline.parcel, reference: 'survey 2/1 ' },
    });
    expect(compareOfferSubjects(baseline, revised)).toEqual({ phase: 'same', parcel: 'same', station: 'same' });
    expect(revised.registry.lookup).toBe('portal-unavailable');
    expect(revised.transit.evidence.source).toBe(baseline.transit.evidence.source);
    expect(revised.parcel.source).toBe(baseline.parcel.source);
  });

  it('keeps ambiguous or empty subject evidence in the saved offer only', () => {
    const baseline = offeredFlat();
    baseline.registry.claim = { ...baseline.registry.claim, registration: '' };
    baseline.parcel.reference = 'not sure';
    baseline.transit.station = 'Station A or Station B';
    const revised = startOfferRevision(baseline);
    expect(compareOfferSubjects(baseline, revised)).toEqual({ phase: 'unclear', parcel: 'unclear', station: 'unclear' });
    expect(revised.registry.reference).toBe('');
    expect(revised.phase.reference).toBe('');
    expect(revised.parcel.source).toBe('');
    expect(revised.transit.evidence.source).toBe('');
    expect(baseline.registry.reference).toBe('Registry filing A');
    expect(baseline.parcel.source).toBe('Local planning sheet A');
    expect(baseline.transit.evidence.source).toBe(puneTransitSources.service);
  });

  it('never silently restores evidence when the name is changed and then reverted', () => {
    const baseline = offeredFlat();
    const changed = updateRevisedOffer(baseline, { ...baseline, transit: { ...baseline.transit, station: 'Another Station' } });
    const reverted = updateRevisedOffer(changed, { ...changed, transit: { ...changed.transit, station: baseline.transit.station } });
    expect(reverted.transit.evidence.source).toBe('');
    expect(baseline.transit.evidence.source).toBe(puneTransitSources.service);
  });
});
