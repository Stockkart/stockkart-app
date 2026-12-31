import { describe, expect, it } from 'vitest';

import { menuItemIdOf, menuRef } from './sellableRef';

describe('menuRef', () => {
  it('a plain dish and a portion', () => {
    expect(menuRef('d1', null, [])).toBe('menu:d1');
    expect(menuRef('d1', 'half', [])).toBe('menu:d1@half');
  });

  it('extras without a portion keep an empty portion', () => {
    expect(menuRef('d1', null, [{ groupId: 'milk', optionId: 'oat' }])).toBe('menu:d1@~milk=oat');
  });

  it('choices are sorted by group then option in plain character order', () => {
    expect(
      menuRef('d1', 'full', [
        { groupId: 'milk', optionId: 'oat' },
        { groupId: 'addons', optionId: 'extra-shot' },
        { groupId: 'addons', optionId: 'cream' },
      ]),
    ).toBe('menu:d1@full~addons=cream~addons=extra-shot~milk=oat');
    // Upper case sorts before lower case (code units), unlike localeCompare.
    expect(
      menuRef('d1', null, [
        { groupId: 'b', optionId: 'x' },
        { groupId: 'B', optionId: 'x' },
      ]),
    ).toBe('menu:d1@~B=x~b=x');
  });

  it('reads the dish id back out of any menu ref', () => {
    expect(menuItemIdOf('menu:d1')).toBe('d1');
    expect(menuItemIdOf('menu:d1@half~a=b')).toBe('d1');
    expect(menuItemIdOf('inventory:l1')).toBeNull();
    expect(menuItemIdOf(null)).toBeNull();
  });
});
