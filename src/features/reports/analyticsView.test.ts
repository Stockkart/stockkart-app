import { describe, expect, it } from 'vitest';

import { ANALYTICS_KINDS, changeText, usesPeriod } from './analyticsView';

describe('analyticsView', () => {
  it('says the change the server worked out', () => {
    expect(changeText(12.5)).toBe('▲ 12.5% on the period before');
    expect(changeText(-3)).toBe('▼ 3% on the period before');
    expect(changeText(0)).toBe('Same as the period before');
    expect(changeText(null)).toBeNull();
  });

  it('lists the six reports in the web order; only Stock has no dates', () => {
    expect(ANALYTICS_KINDS).toEqual([
      'sales',
      'profit',
      'stock',
      'customers',
      'products',
      'vendors',
    ]);
    expect(ANALYTICS_KINDS.filter((kind) => !usesPeriod(kind))).toEqual(['stock']);
  });
});
