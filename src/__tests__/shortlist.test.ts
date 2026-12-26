import { describe, expect, it } from 'vitest';
import { assessTransit, blankTransit } from '@/domain/shortlist';

const today = new Date().toISOString().slice(0, 10);
describe('transit evidence', () => {
  it.each([
    [{ ...blankTransit }, 'unknown'],
    [{ ...blankTransit, claim: 'operating', observed: 'operating' }, 'unknown'],
    [{ ...blankTransit, claim: 'operating', observed: 'planned', checked: today, source: 'https://example.org' }, 'conflict'],
    [{ ...blankTransit, claim: 'operating', observed: 'operating', checked: today, source: 'https://example.org' }, 'reported-match'],
    [{ ...blankTransit, claim: 'planned', observed: 'planned', checked: today, source: 'javascript:alert(1)' }, 'unknown'],
    [{ ...blankTransit, claim: 'planned', observed: 'unknown', checked: today, source: 'https://example.org' }, 'unknown'],
    [{ ...blankTransit, claim: 'planned', observed: 'operating', checked: today, source: 'https://example.org' }, 'conflict'],
    [{ ...blankTransit, claim: 'unknown', observed: 'operating', checked: today, source: 'https://example.org' }, 'unknown'],
    [{ ...blankTransit, claim: 'operating', observed: 'operating', checked: 'invalid', source: 'https://example.org' }, 'unknown'],
    [{ ...blankTransit, claim: 'operating', observed: 'planned', checked: today, source: '' }, 'unknown'],
    [{ ...blankTransit, claim: 'planned', observed: 'planned', checked: today, source: 'http://example.org' }, 'reported-match'],
    [{ ...blankTransit, claim: 'planned', observed: 'operating', checked: '', source: 'https://example.org' }, 'unknown'],
  ] as const)('classifies only complete dated entries', (input, expected) => expect(assessTransit({ ...input, published: today })).toBe(expected));
});

it('labels matching but old operator evidence stale', () => { expect(assessTransit({ ...blankTransit, claim: 'operating', observed: 'operating', checked: today, published: '2020-01-01', source: 'https://example.org' })).toBe('stale'); });

it('rejects impossible source dates', () => { expect(assessTransit({ ...blankTransit, claim: 'planned', observed: 'planned', checked: today, published: '2020-02-30', source: 'https://example.org' })).toBe('unknown'); });

it('keeps incomplete conflicting entries unknown', () => { expect(assessTransit({ ...blankTransit, claim: 'operating', observed: 'planned', checked: today, published: today })).toBe('unknown'); });
it('prioritizes a conflict over an old source', () => { expect(assessTransit({ ...blankTransit, claim: 'operating', observed: 'planned', checked: today, published: '2020-01-01', source: 'https://example.org' })).toBe('conflict'); });
