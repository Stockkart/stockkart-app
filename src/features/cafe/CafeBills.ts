/**
 * The bill controllers of cafe tables. The shop's own bill (`BillProvider`) is the counter bill, as
 * in retail; each table's bill gets its own controller, kept here by a key so the Order, Pay, Done
 * and Customer screens of one table share it. A controller is made when a table's Order screen
 * first opens and restores its bill from the id the table board gave.
 *
 * The keys live in one registry per client and shop (a `WeakMap` on the client), so no provider is
 * needed in the navigator: a new sign-in builds a new client and so a new registry.
 */
import { useBill, useServices, useShop } from '../../app/services';
import type { ShopClient } from '../../api/shopClient';
import type { SessionStore } from '../../state/sessionStore';
import { createBillController, type BillController } from '../sell/billController';

/** The counter bill's key: the shop's own bill. */
export const COUNTER = 'counter';

export interface CafeBills {
  /**
   * The controller for a table's bill, made on first use, and its key. A table without a bill
   * (`purchaseId` null) always gets a new one, so an old paid bill is never shown again.
   */
  table(tableId: string, purchaseId: string | null): string;
  get(key: string): BillController | null;
}

const registries = new WeakMap<ShopClient, Map<string, CafeBills>>();

function registryFor(
  client: ShopClient,
  store: SessionStore,
  shopId: string,
  businessType: string,
): CafeBills {
  let byShop = registries.get(client);
  if (!byShop) {
    byShop = new Map();
    registries.set(client, byShop);
  }
  const existing = byShop.get(shopId);
  if (existing) return existing;
  const bills = new Map<string, BillController>();
  let fresh = 0;
  const registry: CafeBills = {
    table(tableId, purchaseId) {
      const key = purchaseId ? `table:${tableId}:${purchaseId}` : `table:${tableId}:new-${++fresh}`;
      if (!bills.has(key)) {
        const controller = createBillController({
          client,
          store,
          shopId,
          businessType,
          table: { tableId, purchaseId },
        });
        bills.set(key, controller);
        controller.restore().catch((error: unknown) => console.warn('[cafe] restore', error));
      }
      return key;
    },
    get: (key) => bills.get(key) ?? null,
  };
  byShop.set(shopId, registry);
  return registry;
}

export function useCafeBills(): CafeBills {
  const { client, store } = useServices();
  const shop = useShop();
  return registryFor(client, store, shop.shopId, shop.verticalId);
}

/** The controller behind a key: the shop's counter bill, a table's, or null for an unknown key. */
export function useCafeBillController(key: string): BillController | null {
  const { bill } = useBill();
  const bills = useCafeBills();
  if (key === COUNTER) return bill;
  return bills.get(key);
}
