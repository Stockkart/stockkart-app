import { describe, expect, it } from 'vitest';

import { count, parseAmount, rupees, rupeesShort } from './money';

describe('money', () => {
  it('rupees use Indian grouping and two decimals', () => {
    expect(rupees(123456.5)).toBe('₹\u00a01,23,456.50');
    expect(rupees(0)).toBe('₹\u00a00.00');
    expect(rupees(null)).toBe('₹\u00a00.00');
    expect(rupees(Number.NaN)).toBe('₹\u00a00.00');
  });

  it('the rupee sign never separates from its number', () => {
    expect(rupees(60)).not.toContain(' ');
    expect(rupees(60)).toContain('\u00a0');
  });

  it('rupeesShort drops the paise of a whole amount only', () => {
    expect(rupeesShort(1240)).toBe('₹\u00a01,240');
    expect(rupeesShort(1240.5)).toBe('₹\u00a01,240.50');
    expect(rupeesShort(null)).toBe('₹\u00a00');
  });

  it('count drops trailing zeros', () => {
    expect(count(1240)).toBe('1,240');
    expect(count(2.5)).toBe('2.5');
    expect(count(undefined)).toBe('0');
  });

  it('parseAmount takes a positive amount with up to two decimals', () => {
    expect(parseAmount('250')).toBe(250);
    expect(parseAmount(' 1,250.50 ')).toBe(1250.5);
    expect(parseAmount('₹\u00a099')).toBe(99);
    for (const bad of ['', '0', '-5', '1.234', 'abc', '1.2.3'])
      expect(parseAmount(bad), bad).toBeNull();
  });
});
