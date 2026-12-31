import { describe, expect, it } from 'vitest';

import {
  arcPath,
  barFraction,
  barRects,
  extremes,
  isNear,
  labelIndexes,
  linePath,
  linePoints,
  ringArcs,
  valueRange,
  yOf,
} from './chartMath';

describe('valueRange and yOf', () => {
  it('always includes zero and reads missing values as 0', () => {
    expect(valueRange([5, 20, 10])).toEqual({ min: 0, max: 20 });
    expect(valueRange([-4, 6])).toEqual({ min: -4, max: 6 });
    expect(valueRange([Number.NaN, 3])).toEqual({ min: 0, max: 3 });
    expect(valueRange([])).toEqual({ min: 0, max: 0 });
  });

  it('puts the largest value at the top and zero on the base line', () => {
    const range = valueRange([0, 50, 100]);
    expect(yOf(100, range, 120)).toBe(0);
    expect(yOf(50, range, 120)).toBe(60);
    expect(yOf(0, range, 120)).toBe(120);
    expect(yOf(7, { min: 0, max: 0 }, 120)).toBe(120);
  });
});

describe('linePoints and linePath', () => {
  it('centres each point in its column', () => {
    const points = linePoints([0, 10], 200, 100);
    expect(points).toEqual([
      { x: 50, y: 100 },
      { x: 150, y: 0 },
    ]);
    expect(linePath(points)).toBe('M50 100 L150 0');
    expect(linePath([])).toBe('');
  });
});

describe('barRects', () => {
  it('draws up from the base, never thinner than 2 for a value above 0, nothing for 0', () => {
    const bars = barRects([100, 1, 0], 300, 100);
    expect(bars[0]).toMatchObject({ y: 0, height: 100 });
    expect(bars[1].height).toBe(2);
    expect(bars[1].y).toBe(98);
    expect(bars[2].height).toBe(0);
    expect(bars.every((b) => b.width > 0 && b.x >= 0 && b.x + b.width <= 300)).toBe(true);
  });

  it('draws a loss down from the zero line', () => {
    const [gain, loss] = barRects([50, -50], 200, 100);
    expect(gain).toMatchObject({ y: 0, height: 50 });
    expect(loss).toMatchObject({ y: 50, height: 50 });
  });

  it('keeps 90 bars inside a 256 px chart', () => {
    const bars = barRects(
      Array.from({ length: 90 }, (_, i) => i),
      256,
      100,
    );
    expect(bars[89].x + bars[89].width).toBeLessThanOrEqual(256);
    expect(bars[0].width).toBeGreaterThanOrEqual(1);
  });
});

describe('labelIndexes', () => {
  it('labels every point when they fit, else the ends and evenly between', () => {
    expect(labelIndexes(0)).toEqual([]);
    expect(labelIndexes(3)).toEqual([0, 1, 2]);
    expect(labelIndexes(31)).toEqual([0, 10, 20, 30]);
    expect(labelIndexes(7, 3)).toEqual([0, 3, 6]);
  });
});

describe('barFraction', () => {
  it('measures against the largest size, losses by their size', () => {
    expect(barFraction(50, [100, 50])).toBe(0.5);
    expect(barFraction(-100, [50, -100])).toBe(1);
    expect(barFraction(5, [0, 0])).toBe(0);
  });
});

describe('ringArcs and arcPath', () => {
  it('gives each value its part of the ring and nothing to zero or less', () => {
    const arcs = ringArcs([1, 0, 3, -2]);
    expect(arcs[0].start).toBe(0);
    expect(arcs[0].end).toBeCloseTo(Math.PI / 2);
    expect(arcs[1].end).toBe(arcs[1].start);
    expect(arcs[2].end).toBeCloseTo(Math.PI * 2);
    expect(arcs[3].end).toBe(arcs[3].start);
    expect(ringArcs([0, 0]).every((a) => a.start === a.end)).toBe(true);
  });

  it('draws a quarter, a large arc and a full ring', () => {
    expect(arcPath(50, 50, 40, { start: 0, end: Math.PI / 2 })).toBe('M50 10 A40 40 0 0 1 90 50');
    expect(arcPath(50, 50, 40, { start: 0, end: Math.PI * 1.5 })).toContain(' 0 1 1 ');
    expect(arcPath(50, 50, 40, { start: 0, end: Math.PI * 2 })).toMatch(/^M50 10 A40 40 0 1 1 /);
    expect(arcPath(50, 50, 40, { start: 1, end: 1 })).toBe('');
  });
});

describe('extremes', () => {
  it('finds the first highest and lowest', () => {
    expect(extremes([3, 9, 1, 9])).toEqual({ high: 1, low: 2 });
    expect(extremes([])).toBeNull();
  });
});

describe('isNear', () => {
  it('waits for a position, then loads a section within the margin of what was reached', () => {
    expect(isNear(null, 800)).toBe(false);
    expect(isNear(500, null)).toBe(false);
    expect(isNear(900, 700)).toBe(true);
    expect(isNear(1000, 700)).toBe(false);
  });
});
