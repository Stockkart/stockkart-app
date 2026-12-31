/**
 * Wave 7: the cafe calls of the fake client (`screen-harness.tsx`), kept apart so the cafe wave
 * stays one block. Reads answer empty; writes never settle unless a test scripts them.
 */
import type { CafeClient } from '../src/api/cafeClient';

const never = () => new Promise<never>(() => undefined);

export const CAFE_FAKES: Record<keyof CafeClient, unknown> = {
  planEntitlements: async () => ({ planCode: 'BASE', features: [], enforcement: 'LOG_ONLY' }),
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
