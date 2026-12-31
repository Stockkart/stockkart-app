import { describe, expect, it } from 'vitest';

import { dotJoin, nb, NBSP } from './text';

describe('text helpers', () => {
  it('nb makes every space no-break', () => {
    expect(nb('3 products')).toBe(`3${NBSP}products`);
    expect(nb('Lux')).toBe('Lux');
  });

  it('dotJoin keeps the dot with the part before it and skips empty parts', () => {
    expect(dotJoin('GT/26', null, '', nb('3 products'), false, undefined)).toBe(
      `GT/26${NBSP}· 3${NBSP}products`,
    );
    expect(dotJoin('one')).toBe('one');
    expect(dotJoin()).toBe('');
  });
});
