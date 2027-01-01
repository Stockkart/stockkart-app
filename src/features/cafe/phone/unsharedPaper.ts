/**
 * Phone orders that went to the kitchen but whose paper did not get shared, with what to ask for
 * next time ("Share ticket again"). Kept for this run of the app only, like the web page's
 * `unprinted` (`CafeOrdersPage.tsx`): the block may leave the screen and come back in between.
 */
import { useSyncExternalStore } from 'react';

import type { CafeOrderPrintOptions } from '../../../api/cafeOrderContracts';

let pending: Readonly<Record<string, CafeOrderPrintOptions>> = {};
const listeners = new Set<() => void>();

function set(next: Record<string, CafeOrderPrintOptions>) {
  pending = next;
  listeners.forEach((listener) => listener());
}

export const unsharedPaper = {
  get: (orderId: string): CafeOrderPrintOptions | undefined => pending[orderId],
  mark(orderId: string, options: CafeOrderPrintOptions) {
    set({ ...pending, [orderId]: options });
  },
  clear(orderId: string) {
    if (!(orderId in pending)) return;
    const { [orderId]: _done, ...rest } = pending;
    set(rest);
  },
  /** Tests start clean. */
  reset() {
    set({});
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** What "Share ticket again" would ask for; undefined when the order's paper is out. */
export function useUnsharedPaper(orderId: string): CafeOrderPrintOptions | undefined {
  return useSyncExternalStore(
    unsharedPaper.subscribe,
    () => pending[orderId],
    () => pending[orderId],
  );
}
