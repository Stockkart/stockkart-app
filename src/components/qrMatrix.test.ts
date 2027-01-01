import { describe, expect, it } from 'vitest';

import { qrMatrix, qrPath } from './qrMatrix';

describe('qrMatrix', () => {
  it('gives a square grid with the three finder corners', () => {
    const m = qrMatrix('stockkart://pair?code=ABC123');
    expect(m.length).toBeGreaterThanOrEqual(21);
    expect(m.every((row) => row.length === m.length)).toBe(true);
    const n = m.length;
    // The 7x7 finder patterns start with a dark corner square and a full dark edge.
    for (const [r, c] of [
      [0, 0],
      [0, n - 7],
      [n - 7, 0],
    ]) {
      expect(m[r].slice(c, c + 7).every(Boolean)).toBe(true);
      expect(m[r + 1][c + 1]).toBe(false);
      expect(m[r + 3][c + 3]).toBe(true);
    }
  });

  it('grows with the text and is the same for the same text', () => {
    const short = qrMatrix('A');
    const long = qrMatrix('A'.repeat(200));
    expect(long.length).toBeGreaterThan(short.length);
    expect(qrMatrix('A')).toEqual(short);
  });
});

describe('qrPath', () => {
  it('joins dark squares in a row and moves by the quiet edge', () => {
    const m = [
      [true, true, false],
      [false, false, true],
    ];
    expect(qrPath(m)).toBe('M0 0h2v1h-2zM2 1h1v1h-1z');
    expect(qrPath(m, 4)).toBe('M4 4h2v1h-2zM6 5h1v1h-1z');
    expect(qrPath([])).toBe('');
  });
});
