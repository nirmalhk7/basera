import { describe, expect, it } from 'vitest';
import { blankProject, compareBuyerEvidence } from '@/domain/buyerEvidence';
import { assessTransit, blankPhaseEvidence, blankTransit, phaseAction, puneTransitSources, registryAction } from '@/domain/shortlist';

const today = new Date().toISOString().slice(0, 10);
const operating = { ...blankTransit, claim: 'operating', observed: 'operating', checked: today, published: today, source: puneTransitSources.service } as const;
const planned = { ...operating, claim: 'planned', observed: 'planned', source: puneTransitSources.line3 } as const;

describe('transit evidence', () => {
  it.each([
    [blankTransit, 'unknown'],
    [operating, 'reported-match'],
    [planned, 'reported-match'],
    [{ ...planned, claim: 'operating' }, 'conflict'],
    [{ ...operating, claim: 'planned' }, 'conflict'],
    [{ ...operating, observed: 'unknown' }, 'unknown'],
    [{ ...operating, claim: 'unknown' }, 'unknown'],
    [{ ...operating, checked: '' }, 'unknown'],
    [{ ...operating, checked: '2099-01-01' }, 'unknown'],
    [{ ...operating, checked: 'invalid' }, 'unknown'],
    [{ ...operating, source: '' }, 'unknown'],
    [{ ...operating, published: '' }, 'undated'],
    [{ ...operating, published: '2020-01-01' }, 'stale'],
    [{ ...operating, published: '2020-02-30' }, 'unknown'],
    [{ ...operating, checked: '2020-01-01' }, 'unknown'],
    [{ ...operating, source: `${puneTransitSources.service}?lang=en-US` }, 'reported-match'],
    [{ ...operating, source: 'https://punemetrorail.org/time-table/' }, 'reported-match'],
    [{ ...operating, source: 'javascript:alert(1)' }, 'unknown'],
    [{ ...operating, source: 'https://example.org/time-table' }, 'unknown'],
    [{ ...operating, source: 'http://www.punemetrorail.org/time-table' }, 'unknown'],
    [{ ...operating, source: 'https://www.punemetrorail.org/route-map.aspx' }, 'unknown'],
    [{ ...operating, source: 'https://www.punemetrorail.org.evil.example/time-table' }, 'unknown'],
    [{ ...operating, source: 'https://user:pass@www.punemetrorail.org/time-table' }, 'unknown'],
    [{ ...operating, source: puneTransitSources.line3 }, 'unknown'],
    [{ ...planned, source: puneTransitSources.service }, 'unknown'],
    [{ ...planned, claim: 'operating', published: '' }, 'conflict'],
    [{ ...planned, claim: 'operating', published: '2020-01-01' }, 'conflict'],
    [{ ...planned, claim: 'operating', source: '' }, 'unknown'],
  ] as const)('classifies source, date and status together', (input, expected) => {
    expect(assessTransit(input)).toBe(expected);
  });
});

describe('pre-visit actions', () => {
  const phaseA = { registration: 'P123', project: 'Phase A', promoter: 'Example Ltd' };

  it('keeps registry outage and no-record outcomes distinct', () => {
    const result = compareBuyerEvidence(phaseA, blankProject, 'not-found');
    expect(registryAction('not-found', result, '', today).status).toMatch(/No record found/);
    expect(registryAction('portal-unavailable', result, '', today).status).toMatch(/Portal unavailable/);
  });

  it('calls out the phase mismatch even when the promoter matches', () => {
    const result = compareBuyerEvidence(phaseA, { ...phaseA, project: 'Phase B' }, 'record-found');
    expect(registryAction('record-found', result, '', '').next).toMatch(/reconcile: registered project or phase name/);
  });

  it('requires a reference and check date for a reported registry match', () => {
    const result = compareBuyerEvidence(phaseA, phaseA, 'record-found');
    expect(registryAction('record-found', result, 'Registry entry', '2099-01-01').status).toMatch(/source details missing/);
    expect(registryAction('record-found', result, 'Registry entry', today).status).toBe('Entered details match');
    expect(registryAction('record-found', result, ' ', today).status).toMatch(/source details missing/);
  });

  it('gives distinct follow-ups for progress, occupancy and a different phase', () => {
    expect(phaseAction(blankPhaseEvidence).status).toBe('Stage unknown');
    expect(phaseAction({ ...blankPhaseEvidence, stage: 'building' }).next).toMatch(/progress filing/);
    expect(phaseAction({ ...blankPhaseEvidence, stage: 'ready' }).next).toMatch(/occupancy certificate/);
    expect(phaseAction({ stage: 'ready', match: 'different', reference: 'OC B', checked: today }).status).toBe('Document scope unresolved');
    expect(phaseAction({ stage: 'ready', match: 'same', reference: 'OC A', checked: today }).status).toBe('Phase document reported');
    expect(phaseAction({ stage: 'ready', match: 'same', reference: 'OC A', checked: '' }).status).toBe('Phase evidence incomplete');
  });
});
