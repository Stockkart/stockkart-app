import { describe, expect, it } from 'vitest';

import { at, testMenu } from './menuFixtures';
import { changedFields } from './menuOps';
import {
  dishInitials,
  dishLine,
  dishOf,
  dishPriceText,
  dishProblems,
  draftOf,
  freezePortionId,
  menuStats,
  NEW_SECTION,
  newMenuId,
  ratesOf,
  rebasedDraft,
  slugifyPortion,
  stationLabel,
  stationsOf,
  withPriceMode,
} from './dishForm';

const dish = (id: string) => at(testMenu(), id).dish;

describe('the form’s first values', () => {
  it('a new dish is empty, on sale, with one price', () => {
    expect(draftOf(null, 's1')).toMatchObject({
      name: '',
      sectionId: 's1',
      foodType: 'NONE',
      priceMode: 'one',
      price: '',
      portions: [],
      station: '',
      available: true,
    });
  });

  it('a dish with portions opens by portion; the kitchen reads as no station', () => {
    expect(draftOf(dish('tikka'), 's1')).toMatchObject({
      priceMode: 'portions',
      portions: [
        { id: 'half', name: 'Half', price: '180' },
        { id: 'full', name: 'Full', price: '320' },
      ],
      station: '',
      foodType: 'VEG',
      extraGroupIds: [],
    });
    expect(draftOf(dish('coffee'), 's2')).toMatchObject({
      price: '140',
      station: 'BAR',
      extraGroupIds: ['milk', 'addons'],
    });
  });

  it('opening and saving a dish untouched changes nothing', () => {
    for (const id of ['tikka', 'c65', 'coffee', 'water']) {
      const base = dish(id);
      expect(changedFields(base, dishOf(draftOf(base, 's1'), base, base.id)), id).toEqual([]);
    }
  });
});

describe('one price or by portion', () => {
  it('the price typed becomes the first portion’s, and back', () => {
    const one = { ...draftOf(null, 's1'), price: '120' };
    const by = withPriceMode(one, 'portions');
    expect(by.portions).toEqual([
      { id: '', name: '', price: '120' },
      { id: '', name: '', price: '' },
    ]);
    expect(withPriceMode({ ...by, price: '' }, 'one')).toMatchObject({
      priceMode: 'one',
      price: '120',
    });
  });
});

describe('what must be fixed before a save', () => {
  const good = { ...draftOf(null, 's1'), name: 'Samosa', price: '25' };

  it('nothing for a named dish with a price and a section', () => {
    expect(dishProblems(good)).toEqual({});
  });

  it('a name, a section and a price above 0 (the server’s rules)', () => {
    expect(dishProblems({ ...good, name: ' ', sectionId: null, price: '0' })).toEqual({
      name: 'Type the dish’s name.',
      section: 'Choose the section this dish goes in.',
      price: 'Type a price above 0.',
    });
    expect(dishProblems({ ...good, sectionId: NEW_SECTION, newSection: ' ' })).toEqual({
      newSection: 'Type the section’s name.',
    });
  });

  it('every named portion needs a price; names differ whatever the capitals', () => {
    const by = {
      ...good,
      priceMode: 'portions' as const,
      portions: [
        { id: '', name: 'Half', price: '80' },
        { id: '', name: 'half', price: '90' },
        { id: '', name: 'Full', price: '' },
        { id: '', name: '', price: '50' },
        { id: '', name: '', price: '' },
      ],
    };
    expect(dishProblems(by)).toEqual({
      'portion-1': 'Two portions have this name.',
      'portion-2': 'Type a price above 0.',
      'portion-3': 'Name this portion.',
    });
    expect(dishProblems({ ...by, portions: [{ id: '', name: '', price: '' }] })).toEqual({
      portions: 'Name at least one portion, or choose One price.',
    });
  });

  it('a stock item only needs its section', () => {
    expect(dishProblems({ ...draftOf(dish('water'), 's2'), name: '' }, true)).toEqual({});
  });
});

describe('portion ids', () => {
  it('slugs as the web does', () => {
    expect(slugifyPortion(' Half Plate ')).toBe('half-plate');
    expect(slugifyPortion('1/2')).toBe('1-2');
    expect(slugifyPortion('***')).toBe('');
  });

  it('a new id is the slug, `portion` when there is none, numbered on a clash', () => {
    expect(freezePortionId('Half', new Set())).toBe('half');
    expect(freezePortionId('Half', new Set(['half']))).toBe('half-2');
    expect(freezePortionId('Half', new Set(['half', 'half-2']))).toBe('half-3');
    expect(freezePortionId('आधा', new Set())).toBe('portion');
  });

  it('a saved portion keeps its id whatever it is renamed to; new ones get theirs', () => {
    expect(
      ratesOf([
        { id: 'half', name: 'Small', price: '180' },
        { id: '', name: 'Half', price: '200' },
        { id: '', name: ' Large ', price: '400' },
        { id: '', name: '', price: '' },
      ]),
    ).toEqual([
      { id: 'half', name: 'Small', price: 180 },
      { id: 'half-2', name: 'Half', price: 200 },
      { id: 'large', name: 'Large', price: 400 },
    ]);
  });
});

describe('the dish a save sends', () => {
  it('a new dish: its id, its price, clear markers the server understands', () => {
    const sent = dishOf({ ...draftOf(null, 's1'), name: ' Samosa ', price: '25' }, null, 'id1');
    expect(sent).toEqual({
      id: 'id1',
      sellMode: 'menu',
      name: 'Samosa',
      sellingPrice: 25,
      rates: [],
      department: '',
      foodType: 'NONE',
      available: true,
      spicy: false,
      description: '',
      photoKey: '',
      extraGroupIds: [],
    });
  });

  it('a dish with portions has no price of its own; unknown fields ride along', () => {
    const base = dish('tikka');
    const draft = draftOf(base, 's1');
    const sent = dishOf(
      { ...draft, portions: [...draft.portions, { id: '', name: 'Family', price: '600' }] },
      base,
      base.id,
    );
    expect(sent).toMatchObject({ id: 'tikka', sellingPrice: null, cgst: '2.5', sgst: '2.5' });
    expect(sent.rates?.map((r) => r.id)).toEqual(['half', 'full', 'family']);
  });

  it('a stock item keeps its lot and its name, and never gets a price or extras', () => {
    const base = dish('water');
    const sent = dishOf({ ...draftOf(base, 's2'), station: 'BAR', name: 'x' }, base, base.id);
    expect(sent).toMatchObject({
      name: 'Bottled Water',
      sellMode: 'direct',
      inventoryId: 'lot1',
      sellingPrice: null,
      department: 'BAR',
    });
    expect(sent.extraGroupIds).toBeUndefined();
  });
});

describe('after someone else changed the dish', () => {
  it('the user’s fields stay, the untouched ones take the other person’s values', () => {
    const base = dish('c65');
    const mine = { ...draftOf(base, 's1'), price: '240' };
    const fresh = { ...base, sellingPrice: 260, department: 'TANDOOR', name: 'Chicken 65 Dry' };
    const next = rebasedDraft(mine, base, fresh);
    expect(next).toMatchObject({ price: '240', station: 'TANDOOR', name: 'Chicken 65 Dry' });
    // Saving again now changes the price only.
    expect(changedFields(fresh, dishOf(next, fresh, fresh.id))).toEqual(['price']);
  });
});

describe('the Menu screen’s words', () => {
  it('stations: the menu’s own, in capitals, without Kitchen and No ticket', () => {
    expect(stationsOf(testMenu())).toEqual(['BAR']);
    expect(stationLabel('')).toBe('Kitchen');
    expect(stationLabel('kitchen')).toBe('Kitchen');
    expect(stationLabel('NONE')).toBe('No ticket');
    expect(stationLabel('bar')).toBe('BAR');
  });

  it('a dish’s price: one price, its portions, or "from" for three or more', () => {
    expect(dishPriceText(dish('c65'))).toBe('₹\u00a0220');
    expect(dishPriceText(dish('tikka'))).toBe('Half\u00a0₹\u00a0180\u00a0· Full\u00a0₹\u00a0320');
    const three = {
      ...dish('tikka'),
      rates: [...(dish('tikka').rates ?? []), { id: 'q', name: 'Qtr', price: 100 }],
    };
    expect(dishPriceText(three)).toBe('from\u00a0₹\u00a0100');
  });

  it('a dish’s line: price, a station other than the kitchen, a stock item', () => {
    expect(dishLine(dish('coffee'))).toBe('₹\u00a0140\u00a0· BAR');
    expect(dishLine(dish('water'), { price: 20 })).toBe(
      '₹\u00a020\u00a0· No ticket\u00a0· Stock item',
    );
    expect(dishLine(dish('water'), null)).toBe('No ticket\u00a0· Stock item missing');
  });

  it('initials and the stats line', () => {
    expect(dishInitials('Paneer Butter Masala')).toBe('PB');
    expect(dishInitials('lassi')).toBe('LA');
    expect(dishInitials(' ')).toBe('·');
    expect(menuStats(testMenu())).toBe(
      '2\u00a0sections\u00a0· 4\u00a0dishes\u00a0· 1\u00a0sold\u00a0out\u00a0· prices include GST',
    );
  });

  it('new ids look like the web’s', () => {
    expect(newMenuId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(newMenuId()).not.toBe(newMenuId());
  });
});
