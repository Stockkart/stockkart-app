/**
 * Wave 7: the cafe calls of the fake client (`screen-harness.tsx`), kept apart so the cafe wave
 * stays one block. Reads answer empty; writes never settle unless a test scripts them.
 */
import type { CafeClient } from '../src/api/cafeClient';
import { CAFE_MENU_FAKES } from './cafe-menu-fakes';
import { CAFE_ORDER_FAKES } from './cafe-order-fakes';
import { CAFE_TABLE_FAKES } from './cafe-tables-fakes';

const never = () => new Promise<never>(() => undefined);

export const CAFE_FAKES: Record<keyof CafeClient, unknown> = {
  ...CAFE_ORDER_FAKES,
  ...CAFE_MENU_FAKES,
  ...CAFE_TABLE_FAKES,
  sellCatalog: async () => ({
    menu: { id: null, revision: 0, sections: [], extraGroups: [] },
    directStock: [],
  }),
  punchKot: never,
  billKots: async () => [],
  kotPdf: (id: string) => ({ url: `https://api.test/cafe/kots/${id}/document`, headers: {} }),
  tableBoard: async () => ({ multipleCustomers: true, tables: [] }),
  tableOrders: async () => [],
  tableKitchen: async () => ({ cooking: [], delivered: [] }),
  payTableOrder: never,
  refundTableOrder: never,
  rejectTableOrder: never,
  sendTableOrderToKitchen: never,
  setTableOrderServed: never,
  closeSession: never,
  captainChoices: async () => ({ people: [], recent: [] }),
  setCaptain: never,
  tableGroups: async () => [],
  mergeGroup: never,
  moveGroupToTable: never,
  groupServed: never,
  cafeBill: never,
  counterBills: async () => [],
  cafeTables: async () => [],
  createCafeTable: never,
  updateCafeTable: never,
  menu: async () => ({ id: null, revision: 0, sections: [], extraGroups: [] }),
  setMenuAvailability: never,
  throwAway: never,
  countSheet: async () => ({ lines: [] }),
  saveStockCount: never,
  stockCounts: async () => [],
};
