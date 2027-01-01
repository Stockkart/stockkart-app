/**
 * Parity: cafe (order pieces). The calls of guest phone orders beyond the first wave, the counter's
 * "paid, waiting for food" list, kitchen notes and the printed copies. Spread into `cafeClient.ts`.
 *
 * Server facts (inventory-api `origin/main`):
 * - `PATCH /cafe/table-orders/{id} {lines}` replaces the lines of an order not sent yet; the
 *   server re-prices it. 1 to 20 of a line, at most 30 lines, never an empty list.
 * - `POST …/{id}/move {groupId}`: only to a session at the same table.
 * - `POST …/{id}/print?bill=&reprint=` answers PDF bytes: the order's own tickets, then its own
 *   bill once completed. `reprint` left out lets the server stamp what it handed out before.
 * - `POST /cafe/kots/{kotId}/reprint` (needs `Idempotency-Key`) answers the ticket stamped
 *   REPRINT; only that answer carries the stamp.
 * - `POST /cafe/purchases/{id}/print?kotIds=…&bill=` answers a round's tickets, then the paid bill,
 *   as one PDF; it sends nothing to the kitchen.
 * - `PUT /cafe/purchases/{id}/line-note {lineRef, sellableRef, note}` answers the bill; refused
 *   once the whole line is with the kitchen. The note is cut at 120 letters.
 * - `GET /cafe/counter/waiting`, `POST|DELETE /cafe/counter/{purchaseId}/served`: an older server
 *   answers 404 to all three.
 * - `POST /cart/cash-change {cashDue, cashReceived}` reads nothing and writes nothing.
 * None of these is owner-only.
 */
import type { CartResponse } from './contracts';
import type { CafeClientIo } from './cafeClient';
import type { CafeTableOrder } from './cafeContracts';
import { isNotReachable, isServerRefusal } from './transport';
import type {
  CafeCashChange,
  CafeCounterWaiting,
  CafeLineNoteRequest,
  CafeOrderEditLine,
  CafeOrderPrintOptions,
  CafePostPdf,
} from './cafeOrderContracts';

export interface CafeOrderCalls {
  /** Replaces a waiting phone order's lines; answers the order re-priced. */
  editTableOrder(orderId: string, lines: CafeOrderEditLine[]): Promise<CafeTableOrder>;
  /** Moves a waiting phone order to another guest at the same table. */
  moveTableOrder(orderId: string, groupId: string): Promise<CafeTableOrder>;
  /** A sent phone order's tickets (and, with `bill`, its own bill) as one PDF. */
  tableOrderPrintPdf(orderId: string, options?: CafeOrderPrintOptions): CafePostPdf;
  /** The ticket stamped REPRINT. `key` is the press's idempotency key. */
  kotReprintPdf(kotId: string, key: string): CafePostPdf;
  /** A round's tickets, then (with `bill`, once paid) the bill, as one PDF. */
  roundPrintPdf(purchaseId: string, kotIds: readonly string[], bill: boolean): CafePostPdf;
  /** Sets (blank: takes off) the kitchen note of one bill line; answers the bill. */
  setLineNote(purchaseId: string, line: CafeLineNoteRequest): Promise<CartResponse>;
  /** Paid counter bills whose food is not served yet, oldest payment first. */
  counterWaiting(): Promise<CafeCounterWaiting[]>;
  /** Served on a counter bill (true), or "not served yet" (false: takes the last press back). */
  setCounterServed(purchaseId: string, served: boolean): Promise<void>;
  /** The change for cash handed over; nothing is saved. */
  cafeCashChange(cashDue: number, cashReceived: number): Promise<CafeCashChange>;
}

/**
 * The server has no such endpoint (an older build): a 404, either as the API's refusal or as the
 * framework's own "no such resource" page, which is not the API envelope and so arrives as "not
 * reachable" with status 404. Never an error to show, and never a reason to sign out.
 */
export function isNotThere(error: unknown): boolean {
  if (isServerRefusal(error)) return error.status === 404;
  return isNotReachable(error) && error.status === 404;
}

export function cafeOrderMethods(io: CafeClientIo): CafeOrderCalls {
  const { call } = io;
  const enc = encodeURIComponent;
  const pdf = 'application/pdf';
  return {
    editTableOrder: (orderId, lines) =>
      call<CafeTableOrder>('PATCH', `/cafe/table-orders/${enc(orderId)}`, { lines }),
    moveTableOrder: (orderId, groupId) =>
      call<CafeTableOrder>('POST', `/cafe/table-orders/${enc(orderId)}/move`, { groupId }),
    tableOrderPrintPdf(orderId, { bill = true, reprint } = {}) {
      const query = reprint === undefined ? `bill=${bill}` : `bill=${bill}&reprint=${reprint}`;
      return io.postDownload(`/cafe/table-orders/${enc(orderId)}/print?${query}`, pdf);
    },
    kotReprintPdf: (kotId, key) =>
      io.postDownload(`/cafe/kots/${enc(kotId)}/reprint`, pdf, { 'Idempotency-Key': key }),
    roundPrintPdf(purchaseId, kotIds, bill) {
      const query = [...kotIds.map((id) => `kotIds=${enc(id)}`), `bill=${bill}`].join('&');
      return io.postDownload(`/cafe/purchases/${enc(purchaseId)}/print?${query}`, pdf);
    },
    setLineNote: (purchaseId, line) =>
      call<CartResponse>('PUT', `/cafe/purchases/${enc(purchaseId)}/line-note`, {
        sellableRef: line.sellableRef,
        ...(line.lineRef ? { lineRef: line.lineRef } : {}),
        note: line.note,
      }),
    async counterWaiting() {
      return (await call<CafeCounterWaiting[]>('GET', '/cafe/counter/waiting')) ?? [];
    },
    async setCounterServed(purchaseId, served) {
      await call<unknown>(served ? 'POST' : 'DELETE', `/cafe/counter/${enc(purchaseId)}/served`);
    },
    cafeCashChange: (cashDue, cashReceived) =>
      call<CafeCashChange>('POST', '/cart/cash-change', { cashDue, cashReceived }),
  };
}
