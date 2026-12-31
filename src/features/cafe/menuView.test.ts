import { describe, expect, it } from 'vitest';

import type { CartLine } from '../../api/contracts';
import type { ExtraGroup, MenuItem, SellCatalog } from '../../api/cafeContracts';
import {
  ALL,
  canAdd,
  choicePrice,
  choiceRef,
  countOnBill,
  dishGroups,
  emptyChoices,
  foodTypes,
  STOCK_SECTION,
  tiles,
  toggle,
} from './menuView';

const TIKKA: MenuItem = {
  id: 'tikka',
  name: 'Paneer Tikka',
  sellingPrice: null,
  sellMode: 'menu',
  foodType: 'VEG',
  rates: [
    { id: 'half', name: 'Half', price: 180 },
    { id: 'full', name: 'Full', price: 320 },
  ],
};
const CHICKEN: MenuItem = { id: 'c65', name: 'Chicken 65', sellingPrice: 220, foodType: 'NON_VEG' };
const COFFEE: MenuItem = {
  id: 'coffee',
  name: 'Cold Coffee',
  sellingPrice: 140,
  foodType: 'VEG',
  extraGroupIds: ['milk', 'addons', 'gone'],
};
const WATER: MenuItem = {
  id: 'w',
  name: 'Water',
  sellingPrice: 20,
  sellMode: 'direct',
  inventoryId: 'lot-w',
  rates: [{ id: 'x', name: 'x', price: 1 }],
};
const MILK: ExtraGroup = {
  id: 'milk',
  name: 'Milk',
  required: true,
  min: 1,
  max: 1,
  options: [
    { id: 'dairy', name: 'Dairy', price: 0 },
    { id: 'oat', name: 'Oat', price: 40 },
  ],
};
const ADDONS: ExtraGroup = {
  id: 'addons',
  name: 'Add-ons',
  required: false,
  min: 0,
  max: 2,
  options: [
    { id: 'shot', name: 'Extra shot', price: 30 },
    { id: 'cream', name: 'Cream', price: 20 },
    { id: 'honey', name: 'Honey', price: 15, available: false },
  ],
};
const CATALOG: SellCatalog = {
  menu: {
    id: 'm',
    revision: 3,
    sections: [
      { id: 's1', title: 'Starters', items: [TIKKA, CHICKEN] },
      { id: 's2', title: 'Drinks', items: [COFFEE, WATER] },
      { id: 's3', title: 'Empty', items: [] },
    ],
    extraGroups: [MILK, ADDONS],
  },
  directStock: [
    {
      id: 'lot-b',
      lotId: 'L',
      barcode: null,
      name: 'Biscuits',
      companyName: null,
      maximumRetailPrice: null,
      priceToRetail: 10,
      currentCount: 5,
    },
  ],
};

describe('menu tiles', () => {
  it('filters by section, food type and name', () => {
    const all = tiles(CATALOG, { section: ALL, food: ALL, query: '' }).map((t) => t.key);
    expect(all).toEqual(['dish:tikka', 'dish:c65', 'dish:coffee', 'dish:w']);
    expect(tiles(CATALOG, { section: 's1', food: 'NON_VEG', query: '' }).map((t) => t.key)).toEqual(
      ['dish:c65'],
    );
    expect(tiles(CATALOG, { section: ALL, food: ALL, query: 'COLD' }).map((t) => t.key)).toEqual([
      'dish:coffee',
    ]);
    expect(tiles(CATALOG, { section: STOCK_SECTION, food: ALL, query: '' })).toMatchObject([
      { kind: 'lot', price: 10 },
    ]);
  });

  it('a dish with portions or extras opens the sheet; a stock dish never does', () => {
    const byKey = Object.fromEntries(
      tiles(CATALOG, { section: ALL, food: ALL, query: '' }).map((t) => [t.key, t]),
    );
    expect(byKey['dish:tikka']).toMatchObject({ hasChoices: true, price: 180 });
    expect(byKey['dish:c65']).toMatchObject({ hasChoices: false, price: 220 });
    expect(byKey['dish:w']).toMatchObject({ hasChoices: false });
  });

  it('food chips list the types the menu uses', () => {
    expect(foodTypes(CATALOG)).toEqual(['VEG', 'NON_VEG']);
  });

  it('counts every portion and choice of a dish on the bill', () => {
    const lines = [
      { sellableRef: 'menu:tikka@half', quantity: 2 },
      { sellableRef: 'menu:tikka@full', menuItemId: 'tikka', quantity: 1 },
      { sellableRef: 'inventory:lot-w', inventoryId: 'lot-w', quantity: 3 },
    ] as CartLine[];
    const [tikka, , , water] = tiles(CATALOG, { section: ALL, food: ALL, query: '' });
    expect(countOnBill(tikka, lines)).toBe(3);
    expect(countOnBill(water, lines)).toBe(3);
  });
});

describe('choice sheet rules', () => {
  it('needs a portion when the dish has portions', () => {
    const c = emptyChoices(TIKKA);
    expect(canAdd(TIKKA, [], c)).toBe(false);
    const half = { ...c, portionId: 'half' };
    expect(canAdd(TIKKA, [], half)).toBe(true);
    expect(choiceRef(TIKKA, half)).toBe('menu:tikka@half');
    expect(choicePrice(TIKKA, [], half)).toBe(180);
  });

  it('required groups need their picks; single groups swap; multi groups stop at max', () => {
    const groups = dishGroups(COFFEE, CATALOG.menu.extraGroups);
    expect(groups.map((g) => g.id)).toEqual(['milk', 'addons']);
    let c = emptyChoices(COFFEE);
    expect(canAdd(COFFEE, groups, c)).toBe(false);
    c = toggle(c, MILK, 'dairy');
    c = toggle(c, MILK, 'oat');
    expect(c.picks.milk).toEqual(['oat']);
    c = toggle(c, ADDONS, 'shot');
    c = toggle(c, ADDONS, 'cream');
    c = toggle(c, ADDONS, 'honey');
    expect(c.picks.addons).toEqual(['shot', 'cream']);
    expect(canAdd(COFFEE, groups, c)).toBe(true);
    expect(choiceRef(COFFEE, c)).toBe('menu:coffee@~addons=cream~addons=shot~milk=oat');
    expect(choicePrice(COFFEE, groups, c)).toBe(140 + 40 + 30 + 20);
  });
});
