import { describe, expect, it } from 'vitest';

import type { CafeStockReport, CafeStockReportLine } from '../../../api/cafeTableContracts';
import { countLabel, defaultPair, reportRow, reportShareText } from './countReport';

const MILK: CafeStockReportLine = {
  productId: 'milk',
  name: 'Toned Milk',
  baseUnit: 'MLT',
  openingCounted: 4200,
  closingCounted: 3900,
  received: 2000,
  recipeEstimate: 1800,
  thrownAway: 200,
  loss: 300,
};

const plain = (text: string | null) => (text ?? '').replace(/\u00a0/g, ' ');

describe('report between two counts', () => {
  it('starts on the two latest counts, the earlier one first', () => {
    const counts = [
      { id: 'c3', countedAt: '2026-12-24T10:00:00Z', lines: [] },
      { id: 'c2', countedAt: '2026-12-20T10:00:00Z', lines: [] },
      { id: 'c1', countedAt: '2026-12-10T10:00:00Z', lines: [] },
    ];
    expect(defaultPair(counts)).toEqual({ from: 'c2', to: 'c3' });
    expect(defaultPair(counts.slice(0, 1))).toBeNull();
    expect(defaultPair([])).toBeNull();
  });

  it('names a count by its date and time', () => {
    expect(plain(countLabel({ countedAt: '2026-12-24T10:00:00Z' }))).toBe('24 Dec 2026, 3:30 pm');
    expect(countLabel({ countedAt: null })).toBe('No date');
  });

  it('writes a line in the ingredient unit, in plain words', () => {
    const row = reportRow(MILK);
    expect(plain(row.received)).toBe('2,000 ml');
    expect(plain(row.used)).toBe('1,800 ml');
    expect(plain(row.thrownAway)).toBe('200 ml');
    expect(plain(row.gap)).toBe('Loss 300 ml');
    expect(row.gapTone).toBe('danger');
    expect(plain(row.counted)).toBe('Counted 4,200 ml, then 3,900 ml');
  });

  it('says found extra and no gap, and skips the counted line when a count missed it', () => {
    const extra = reportRow({ ...MILK, baseUnit: 'GMS', loss: -50, closingCounted: null });
    expect(plain(extra.gap)).toBe('Found extra 50 g');
    expect(extra.gapTone).toBe('success');
    expect(extra.counted).toBeNull();
    const none = reportRow({ ...MILK, name: null, baseUnit: null, loss: 0 });
    expect(none.gap).toBe('No gap');
    expect(none.gapTone).toBe('default');
    expect(none.name).toBe('No name');
  });

  it('shares the report as text', () => {
    const report: CafeStockReport = {
      fromCountId: 'c1',
      toCountId: 'c2',
      from: '2026-12-20T10:00:00Z',
      to: '2026-12-24T10:00:00Z',
      lines: [MILK],
    };
    expect(reportShareText('Sharma Cafe', '20 Dec', '24 Dec', report)).toBe(
      [
        'Sharma Cafe: stock between two counts',
        'From 20 Dec to 24 Dec',
        '',
        'Toned Milk',
        'Received 2,000 ml, used 1,800 ml, thrown away 200 ml',
        'Loss 300 ml',
      ].join('\n'),
    );
  });
});
