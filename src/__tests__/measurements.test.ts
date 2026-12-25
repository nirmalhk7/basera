import { describe, expect, it } from 'vitest';
import { measureArea, measureDistance } from '@/utils/measurements';

describe('approximate spherical measurements', () => {
  it('measures a path and a closed polygon in metres', () => {
    expect(measureDistance([])).toBe(0);
    expect(measureDistance([[0, 0], [1, 0]])).toBeCloseTo(111195, -2);
    expect(measureArea([[0, 0], [1, 0]])).toBe(0);
    expect(measureArea([[0, 0], [1, 0], [1, 1], [0, 1]])).toBeCloseTo(12363718145, -5);
    expect(measureArea([[0, 1], [1, 1], [1, 0], [0, 0]])).toBeCloseTo(12363718145, -5);
  });
});
