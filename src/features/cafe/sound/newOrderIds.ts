/**
 * Which guest phone orders are new (web `lib/tableOrderView.ts` `waitingIds` and the check in
 * `lib/useNewOrderSound.ts`). The sound listens for an id it has not seen, not for a bigger count:
 * ending a session rejects its orders in the same read that brings a guest's fresh one, and the
 * count then stays flat or falls.
 */
import type { CafeTableOrder } from '../../../api/cafeContracts';

/** The orders waiting on the cashier, by id: not rejected and not sent. */
export function waitingOrderIds(
  orders: ReadonlyArray<Pick<CafeTableOrder, 'id' | 'status'>>,
): string[] {
  return orders.filter((o) => o.status !== 'REJECTED' && o.status !== 'SENT').map((o) => o.id);
}

/**
 * The ids waiting now that were not waiting a moment ago. Nothing is new on the first read
 * (`before` undefined): orders that were already there when the screen opened make no sound.
 */
export function newOrderIds(
  before: ReadonlySet<string> | undefined,
  now: readonly string[],
): string[] {
  if (before === undefined) return [];
  return now.filter((id) => !before.has(id));
}
