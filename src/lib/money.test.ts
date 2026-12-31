import { describe, expect, it } from 'vitest';

import { count, parseAmount, rupees } from './money';

describe('money', () => {
  it('rupees use Indian grouping and two decimals', () => {
    expect(rupees(123456.5)).toBe('₹ 1,23,456.50');
    expect(rupees(0)).toBe('₹ 0.00');
    expect(rupees(null)).toBe('₹ 0.00');
    expect(rupees(Number.NaN)).toBe('₹ 0.00');
  });

  it('count drops trailing zeros', () => {
    expect(count(1240)).toBe('1,240');
    expect(count(2.5)).toBe('2.5');
    expect(count(undefined)).toBe('0');
  });

  it('parseAmount takes a positive amount with up to two decimals', () => {
    expect(parseAmount('250')).toBe(250);
    expect(parseAmount(' 1,250.50 ')).toBe(1250.5);
    expect(parseAmount('₹ 99')).toBe(99);
    for (const bad of ['', '0', '-5', '1.234', 'abc', '1.2.3'])
      expect(parseAmount(bad), bad).toBeNull();
  });
});
