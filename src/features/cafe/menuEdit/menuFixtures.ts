/** A small menu for the menu editor's tests: two sections, portions, a stock item, two groups. */
import type { ShopMenu } from '../../../api/cafeContracts';

export function testMenu(): ShopMenu {
  return {
    id: 'm',
    revision: 7,
    menuPricesIncludeGst: true,
    sections: [
      {
        id: 's1',
        title: 'Starters',
        sortOrder: 0,
        items: [
          {
            id: 'tikka',
            name: 'Paneer Tikka',
            sellingPrice: null,
            sellMode: 'menu',
            available: true,
            cgst: '2.5',
            sgst: '2.5',
            rates: [
              { id: 'half', name: 'Half', price: 180 },
              { id: 'full', name: 'Full', price: 320 },
            ],
            department: 'KITCHEN',
            foodType: 'VEG',
            extraGroupIds: null,
          },
          {
            id: 'c65',
            name: 'Chicken 65',
            sellingPrice: 220,
            sellMode: 'menu',
            available: true,
            cgst: '2.5',
            sgst: '2.5',
            rates: null,
            department: 'KITCHEN',
            foodType: 'NON_VEG',
          },
        ],
      },
      {
        id: 's2',
        title: 'Drinks',
        sortOrder: 1,
        items: [
          {
            id: 'coffee',
            name: 'Cold Coffee',
            sellingPrice: 140,
            sellMode: 'menu',
            available: true,
            department: 'BAR',
            foodType: 'VEG',
            extraGroupIds: ['milk', 'addons'],
          },
          {
            id: 'water',
            name: 'Bottled Water',
            sellingPrice: null,
            sellMode: 'direct',
            inventoryId: 'lot1',
            available: false,
            department: 'NONE',
          },
        ],
      },
    ],
    extraGroups: [
      {
        id: 'milk',
        name: 'Milk',
        required: true,
        min: 1,
        max: 1,
        options: [
          { id: 'dairy', name: 'Dairy milk', price: 0, foodType: 'VEG', available: true },
          { id: 'oat', name: 'Oat milk', price: 40, foodType: 'VEG', available: true },
        ],
      },
      {
        id: 'addons',
        name: 'Add-ons',
        required: false,
        min: 0,
        max: 2,
        options: [
          { id: 'shot', name: 'Extra shot', price: 30, available: true },
          { id: 'cream', name: 'Whipped cream', price: 20, available: true },
          { id: 'honey', name: 'Honey', price: 15, available: false },
        ],
      },
    ],
  };
}

/** `menu` with one dish changed, as another phone would have saved it. */
export function withDish(
  menu: ShopMenu,
  dishId: string,
  patch: Record<string, unknown>,
  revision = (menu.revision ?? 0) + 1,
): ShopMenu {
  return {
    ...menu,
    revision,
    sections: menu.sections.map((s) => ({
      ...s,
      items: s.items.map((d) => (d.id === dishId ? { ...d, ...patch } : d)),
    })),
  };
}

/** `menu` without one dish (and without its section when that was its last dish). */
export function withoutDish(menu: ShopMenu, dishId: string): ShopMenu {
  return {
    ...menu,
    revision: (menu.revision ?? 0) + 1,
    sections: menu.sections
      .map((s) => ({ ...s, items: s.items.filter((d) => d.id !== dishId) }))
      .filter((s) => s.items.length > 0),
  };
}

/** A dish of `menu` and its section; throws when it is not there (tests only). */
export function at(menu: ShopMenu, dishId: string) {
  for (const s of menu.sections) {
    const dish = s.items.find((d) => d.id === dishId);
    if (dish) return { sectionId: s.id, dish };
  }
  throw new Error(`no dish ${dishId}`);
}

/** The extras groups of `menu` (never null in the test menu). */
export function groupsOf(menu: ShopMenu) {
  return menu.extraGroups ?? [];
}
