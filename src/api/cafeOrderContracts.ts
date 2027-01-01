/**
 * Parity: cafe (order pieces). The shapes of `cafeOrderCalls.ts`; each names the web type and, in
 * brackets, the backend class it mirrors (inventory-api `origin/main`). The phone order itself is
 * `CafeTableOrder` in `cafeContracts.ts` (its newer fields are optional there).
 */
import type { CafePaymentMode } from './cafeContracts';

/** `TableOrderEditLine` (`CafeQrPlaceOrderRequest.Line`): 1 to 20 of a line; at most 30 lines. */
export interface CafeOrderEditLine {
  sellableRef: string;
  quantity: number;
  note?: string | null;
}

/** The server's limits on an edited phone order (`CafeQrOrderService.MAX_QTY`, `MAX_LINES`). */
export const ORDER_LINE_MAX_QUANTITY = 20;

/** A kitchen note is cut at this many letters by the server (`CafeQrOrderService.cleanNote`). */
export const KITCHEN_NOTE_MAX = 120;

/** (`CafeLineNoteRequest`) The line by its `lineRef` when it has one, else by its `sellableRef`. */
export interface CafeLineNoteRequest {
  sellableRef: string;
  lineRef?: string | null;
  /** Blank takes the note off. */
  note: string;
}

/** `CafeCounterWaiting` (`CafeCounterWaitingResponse`): a paid counter bill still with the kitchen. */
export interface CafeCounterWaiting {
  purchaseId: string;
  tokenNo: string | null;
  customerName: string | null;
  grandTotal: number;
  /** `CASH`, `ONLINE`, `CREDIT`; anything else is a split. */
  paymentMethod: string | null;
  paidAt: string | null;
  /** Dishes on the bill, by quantity. */
  itemCount: number;
  takeAway: boolean;
}

/** (`CashChangeResponse`) What goes back to the guest; the server's sum. */
export interface CafeCashChange {
  changeReturned: number | null;
}

/** What `printOrder` asks for (web `lib/printOrder.ts` `PrintOrderOptions`). */
export interface CafeOrderPrintOptions {
  /** Add the order's own bill. */
  bill?: boolean;
  /** True stamps REPRINT, false does not; left out, the server stamps what it handed out before. */
  reprint?: boolean;
}

/** A PDF the server answers to a POST (`InvoiceFiles` downloads it with POST). */
export interface CafePostPdf {
  url: string;
  headers: Record<string, string>;
  method: 'POST';
}

export type { CafePaymentMode };
