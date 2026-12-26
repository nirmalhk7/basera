import { describe, expect, it } from 'vitest';
import { formatDistance, measureArea, measureDistance, validMeasurementArea } from '@/utils/measurements';

describe('approximate spherical measurements', () => {
  it('measures a path and a closed polygon in metres', () => {
    expect(measureDistance([])).toBe(0);
    expect(measureDistance([[0, 0], [1, 0]])).toBeCloseTo(111195, -2);
    expect(measureArea([[0, 0], [1, 0]])).toBe(0);
    expect(measureArea([[0, 0], [1, 0], [1, 1], [0, 1]])).toBeCloseTo(12363718145, -5);
    expect(measureArea([[0, 1], [1, 1], [1, 0], [0, 0]])).toBeCloseTo(12363718145, -5);
  });
  it('rejects incomplete, crossed, collinear and duplicate sketches and accepts either orientation', () => {
    const square = [[73,18], [74,18], [74,19], [73,19]] as const;
    expect(validMeasurementArea(square)).toBe(true);
    expect(validMeasurementArea([...square].reverse())).toBe(true);
    expect(validMeasurementArea(square.slice(0, 2))).toBe(false);
    expect(validMeasurementArea([square[0], square[2], square[1], square[3]])).toBe(false);
    expect(validMeasurementArea([[73,18],[73.5,18],[74,18]])).toBe(false);
    expect(validMeasurementArea([square[0], square[1], square[1], square[2]])).toBe(false);
    expect(formatDistance(4.33)).toBe('4.3 m');
  });
});
