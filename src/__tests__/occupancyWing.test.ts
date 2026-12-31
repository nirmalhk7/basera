import { describe, expect, it } from 'vitest';
import { compareOccupancyWings } from '@/domain/occupancyWing';
import { phaseAction } from '@/domain/shortlist';
import { blankFlat, recheckOccupancyWing, updateRevisedOffer, type Flat } from '@/domain/shortlistOffer';

const checked = '2025-11-12';
const phase = { stage: 'ready', match: 'same', reference: 'Synthetic OC', checked, documentWing: 'Wing A' } as const;

describe('occupancy wing evidence', () => {
  it.each([
    ['  wING   A ', 'Wing A', 'match'],
    ['Wing A', 'Wing A1', 'mismatch'],
    ['A', 'Wing A', 'mismatch'],
    ['Wing B', '', 'unresolved'],
    ['', 'Wing A', 'unresolved'],
    ['', '', 'not-entered'],
    ['unknown', 'unknown', 'unresolved'],
    ['  UNCONFIRMED ', 'unconfirmed', 'unresolved'],
    ['Wing unverified', 'wing unverified', 'unresolved'],
    ['TBC', '  tbc ', 'unresolved'],
    ['Wing A', 'Wing TBC', 'unresolved'],
    ['Wing TBC1', 'wing tbc1', 'match'],
    ['both', 'both', 'unresolved'],
    ['Wings', 'Wings', 'unresolved'],
    ['unspecified', 'unspecified', 'unresolved'],
    ['Wing A and Wing B', 'Wing A and Wing B', 'unresolved'],
    ['Wing A', 'Wing A/B', 'unresolved'],
    ['Wing A', 'Wing A–C', 'unresolved'],
    ['Wing A', 'Wings A B', 'unresolved'],
  ])('compares offered %s with certificate %s as %s', (offered, named, expected) => {
    expect(compareOccupancyWings(offered, named)).toBe(expected);
  });

  it('reports a wing conflict despite a matching phase and preserves legacy phase-only evidence', () => {
    expect(phaseAction(phase, 'Wing B').status).toBe('Occupancy wing mismatch');
    expect(phaseAction(phase).status).toBe('Occupancy wing unresolved');
    expect(phaseAction({ ...phase, documentWing: undefined }).status).toBe('Phase document reported');
    expect(phaseAction({ ...phase, match: 'different' }, 'Wing A').status).toBe('Document scope unresolved');
    expect(phaseAction({ ...phase, checked: '' }, 'Wing A').status).toBe('Phase evidence incomplete');
  });

  it('clears only occupancy evidence on a real wing change and does not restore it on revert', () => {
    const saved: Flat = { ...blankFlat(), offeredWing: 'Wing A', phase };
    const equivalent = recheckOccupancyWing(saved, { ...saved, offeredWing: '  WING  A ' });
    expect(equivalent.phase).toBe(phase);
    const revised = updateRevisedOffer(equivalent, { ...equivalent, offeredWing: 'Wing B' });
    const reverted = recheckOccupancyWing(revised, { ...revised, offeredWing: saved.offeredWing });
    expect(reverted).toEqual({ ...saved, phase: { stage: 'ready', match: 'unknown', reference: '', checked: '' } });
    expect(saved.phase).toBe(phase);
  });
});
