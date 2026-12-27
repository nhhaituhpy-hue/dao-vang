import { describe, expect, it } from 'vitest';
import { segmentCircleT, pointSegmentDistance, degToRad, radToDeg, clamp, lerp } from '../../src/gameplay/geometry';

describe('segmentCircleT', () => {
  it('returns -1 when the segment misses the circle', () => {
    expect(segmentCircleT(0, 0, 100, 0, 50, 60, 10)).toBe(-1);
  });

  it('returns where a fast-moving claw enters the circle', () => {
    // Segment from (0,0) to (200,0), circle centred (120,0) radius 20: enters at x = 100.
    expect(segmentCircleT(0, 0, 200, 0, 120, 0, 20)).toBeCloseTo(0.5, 9);
  });

  it('returns 0 when the segment already starts inside', () => {
    expect(segmentCircleT(110, 0, 200, 0, 120, 0, 20)).toBe(0);
  });

  it('never tunnels through a small circle at high speed', () => {
    // 18 px per step is the real claw speed at 1100 px/s; a 6 px pebble is still caught.
    // The claw starts 3 px before the edge, so it enters one sixth of the way into the step.
    expect(segmentCircleT(0, 0, 18, 0, 9, 0, 6)).toBeCloseTo(1 / 6, 9);
    expect(segmentCircleT(0, 5.9, 18, 5.9, 9, 0, 6)).toBeGreaterThanOrEqual(0);
    expect(segmentCircleT(0, 6.1, 18, 6.1, 9, 0, 6)).toBe(-1);
  });

  it('handles a degenerate (zero-length) segment', () => {
    expect(segmentCircleT(5, 5, 5, 5, 5, 5, 1)).toBe(0);
    expect(segmentCircleT(5, 5, 5, 5, 9, 9, 1)).toBe(-1);
  });
});

describe('geometry helpers', () => {
  it('measures the distance from a point to a segment', () => {
    expect(pointSegmentDistance(0, 5, -10, 0, 10, 0)).toBe(5);
    expect(pointSegmentDistance(15, 0, -10, 0, 10, 0)).toBe(5);
  });

  it('converts angles and clamps', () => {
    expect(radToDeg(degToRad(90))).toBeCloseTo(90, 12);
    expect(clamp(5, 0, 3)).toBe(3);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });
});
