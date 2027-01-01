/**
 * The bill controllers of the cafe. Every bill the cafe screens show sits behind a key, so the
 * Order, Menu, Pay, Done and Customer screens of one bill share one controller (`BillScope`).
 *
 * - A table guest's bill: `table:<tableId>:<purchaseId>`, restored from the id the board gave. A
 *   guest without an open bill (only phone orders, or paid) and a new guest get a key of their own;
 *   the first dish opens the bill (`POST /cart/quotations {cafeTableId}`: on a table that takes
 *   several customers that starts a new guest, on a one-customer table it is the holder's bill).
 * - The counter bill: the key `counter`. The controller behind it can be replaced: after the pay
 *   sheet has paid it ("next order") and when the cashier picks another of their open bills. Its
 *   id is remembered on the phone the way the retail bill's is.
 *
 * One registry per client and shop (a `WeakMap` on the client): a new sign-in builds a new client
 * and so a new registry.
 */
import { useSyncExternalStore } from 'react';

import { useServices, useShop } from '../../app/services';
import type { ShopClient } from '../../api/shopClient';
import type { SessionStore } from '../../state/sessionStore';
import { createBillController, type BillController } from '../sell/billController';

/** The counter bill's key. */
export const COUNTER = 'counter';

export interface CafeBills {
  /**
   * The key of the controller for a table bill, made on first use. A controller of that table
   * that already holds this bill (a new guest's first dish opened it) is reused.
   */
  table(tableId: string, purchaseId: string): string;
  /** The key for a guest of the table without an open bill; one per guest. */
  guest(tableId: string, groupId: string): string;
  /** A key for a new guest at the table: always a new, empty controller. */
  newGuest(tableId: string): string;
  get(key: string): BillController | null;
  /** The counter starts a new, empty bill (the paid or parked one is left on the server). */
  newCounter(): Promise<void>;
  /** The counter switches to another of the cashier's open bills. */
  openCounter(purchaseId: string): Promise<void>;
  subscribe(listener: () => void): () => void;
  version(): number;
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
  const tableOf = new Map<string, string>();
  const listeners = new Set<() => void>();
  let version = 0;
  let fresh = 0;
  let counter: BillController | null = null;

  function make(key: string, tableId: string, purchaseId: string | null): string {
    if (!bills.has(key)) {
      const controller = createBillController({
        client,
        store,
        shopId,
        businessType,
        table: { tableId, purchaseId },
      });
      bills.set(key, controller);
      tableOf.set(key, tableId);
      controller.restore().catch((error: unknown) => console.warn('[cafe] restore', error));
    }
    return key;
  }

  function makeCounter(): BillController {
    const controller = createBillController({ client, store, shopId, businessType });
    controller.restore().catch((error: unknown) => console.warn('[cafe] restore', error));
    return controller;
  }

  function replaceCounter() {
    counter = makeCounter();
    version += 1;
    for (const listener of [...listeners]) listener();
  }

  const registry: CafeBills = {
    table(tableId, purchaseId) {
      for (const [key, controller] of bills) {
        if (tableOf.get(key) === tableId && controller.state().bill?.purchaseId === purchaseId) {
          return key;
        }
      }
      return make(`table:${tableId}:${purchaseId}`, tableId, purchaseId);
    },
    guest: (tableId, groupId) => make(`table:${tableId}:guest-${groupId}`, tableId, null),
    newGuest: (tableId) => make(`table:${tableId}:new-${++fresh}`, tableId, null),
    get(key) {
      if (key === COUNTER) {
        if (!counter) counter = makeCounter();
        return counter;
      }
      return bills.get(key) ?? null;
    },
    async newCounter() {
      await store.saveOpenBill(shopId, null);
      replaceCounter();
    },
    async openCounter(purchaseId) {
      await store.saveOpenBill(shopId, purchaseId);
      replaceCounter();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
  };
  byShop.set(shopId, registry);
  return registry;
}

export function useCafeBills(): CafeBills {
  const { client, store } = useServices();
  const shop = useShop();
  return registryFor(client, store, shop.shopId, shop.verticalId);
}

/** The controller behind a key: the counter bill, a table guest's, or null for an unknown key. */
export function useCafeBillController(key: string): BillController | null {
  const bills = useCafeBills();
  useSyncExternalStore(bills.subscribe, bills.version, bills.version);
  return bills.get(key);
}
