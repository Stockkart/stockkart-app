/**
 * What the cafe Order screen shows for a bill and its phone orders, from server fields only (web
 * `ScanSellMenuCartLine.tsx`, `TableOrderCard.tsx`, `lib/tableOrderView.ts`):
 *
 * - a dish line's kitchen state: plates on the bill (`baseQuantity`, else `quantity`) against
 *   plates sent (`kotSentQuantity`); fewer on the bill than sent is a cancellation not yet sent;
 * - the one main button: Send to kitchen (N) while plates are unsent, then Pay, then Served;
 * - a phone order's one button by its status.
 *
 * No money is added up here; amounts are read from the bill and the orders as the server sent them.
 */
import type { CartLine, CartResponse } from '../../api/contracts';
import type { CafeTableOrder } from '../../api/cafeContracts';
import { dateShortText, timeText } from '../../lib/dateText';

/** A dish line (kitchen tickets apply); stock lots and retail lines are not. */
export function isDishLine(line: CartLine): boolean {
  if (line.sellMode) return line.sellMode === 'menu';
  return (line.sellableRef ?? '').startsWith('menu:');
}

export type LineKitchen =
  | { kind: 'none' }
  | { kind: 'unsent'; count: number; sent: number }
  | { kind: 'sent'; count: number }
  | { kind: 'cancel'; count: number };

function platesOf(line: CartLine): number {
  return line.baseQuantity ?? line.quantity;
}

export function lineKitchen(line: CartLine): LineKitchen {
  if (!isDishLine(line)) return { kind: 'none' };
  const plates = platesOf(line);
  const sent = line.kotSentQuantity ?? 0;
  if (plates > sent) return { kind: 'unsent', count: plates - sent, sent };
  if (plates < sent) return { kind: 'cancel', count: sent - plates };
  return { kind: 'sent', count: sent };
}

/** Plates not yet sent, and cancellations not yet sent, over the whole bill. */
export function kitchenGap(lines: readonly CartLine[]): { unsent: number; cancels: number } {
  let unsent = 0;
  let cancels = 0;
  for (const line of lines) {
    const k = lineKitchen(line);
    if (k.kind === 'unsent') unsent += k.count;
    if (k.kind === 'cancel') cancels += k.count;
  }
  return { unsent, cancels };
}

/** A bill is open for payment while CREATED or PENDING. */
export function billOpen(bill: CartResponse | null | undefined): boolean {
  return bill != null && (bill.status === 'CREATED' || bill.status === 'PENDING');
}

/** The one main button of a table's order (web `core/product/src/lib/tableMainAction.ts`). */
export type MainAction =
  /** An empty bill: the menu. */
  | { kind: 'add' }
  /** Plates the kitchen lacks; `fresh` lines are new, `partly` when the kitchen already has some. */
  | { kind: 'send'; fresh: number; partly: boolean }
  /** Only cancellations are left to tell the kitchen. */
  | { kind: 'cancel' }
  | { kind: 'pay'; amount: number }
  /** Everything is sent and nothing is due (the guest paid from the table). */
  | { kind: 'close' };

const roundMoney = (n: number) => Math.round(n * 100) / 100;

/**
 * What the main button does for this bill: KOT while the kitchen lacks something, else Pay; an
 * empty bill has only "Add items". A stock lot on a cafe bill counts like a dish, as on the web
 * (the kitchen count is 0 for it until the server says otherwise).
 */
export function mainAction(bill: CartResponse | null | undefined): MainAction {
  const lines = bill && billOpen(bill) ? bill.items : [];
  const unsent = lines.map(
    (line) => (line.baseQuantity ?? line.quantity) - (line.kotSentQuantity ?? 0),
  );
  const fresh = unsent.filter((n) => n > 0).length;
  if (fresh > 0) {
    return { kind: 'send', fresh, partly: lines.some((line) => (line.kotSentQuantity ?? 0) > 0) };
  }
  if (unsent.some((n) => n < 0)) return { kind: 'cancel' };
  if (!bill || !lines.some((line) => line.quantity > 0)) return { kind: 'add' };
  const due = bill.prepaidAmount != null ? bill.amountToCollect ?? 0 : bill.grandTotal;
  const amount = roundMoney(due ?? 0);
  return amount <= 0 ? { kind: 'close' } : { kind: 'pay', amount };
}

/** Lines the kitchen has not been sent in full: the counter's "Print KOT · 2 new". */
export function unsentLineCount(lines: readonly CartLine[]): number {
  return lines.filter((line) => (line.kotSentQuantity ?? 0) < (line.baseQuantity ?? line.quantity))
    .length;
}

/** The bill has only cancellations left to send. */
export function cancellationOnly(lines: readonly CartLine[]): boolean {
  const gaps = lines.map(
    (line) => (line.baseQuantity ?? line.quantity) - (line.kotSentQuantity ?? 0),
  );
  return !gaps.some((n) => n > 0) && gaps.some((n) => n < 0);
}

/** A kitchen note can still reach a ticket: part of the line is not sent yet. */
export function canNote(line: CartLine): boolean {
  return isDishLine(line) && (line.baseQuantity ?? line.quantity) > (line.kotSentQuantity ?? 0);
}

// --- phone orders ---

/** Still with the cashier: not sent yet, or sent but its bill step did not finish. */
export function needsCashier(order: CafeTableOrder): boolean {
  return order.status !== 'SENT' || order.kotPending === true;
}

/** The shop owes the guest money back (web `owesMoneyBack`): a display rule, not a sum. */
export function owesMoneyBack(order: CafeTableOrder): boolean {
  const paid = order.paid ?? 0;
  return (
    (order.balance ?? 0) < 0 ||
    (paid > 0 && (order.status === 'REJECTED' || order.soldOut === true))
  );
}

export type PhoneOrderAction =
  | { kind: 'pay' }
  | { kind: 'check'; claimedAt: string | null }
  | { kind: 'kitchen' }
  | { kind: 'served' }
  | { kind: 'handBack' }
  | { kind: 'none' };

export function phoneOrderAction(order: CafeTableOrder): PhoneOrderAction {
  if (owesMoneyBack(order)) return { kind: 'handBack' };
  if (order.status === 'AWAITING_PAYMENT') return { kind: 'pay' };
  if (order.status === 'CUSTOMER_SAYS_PAID') {
    return { kind: 'check', claimedAt: order.paidClaimedAt ?? null };
  }
  if (order.status === 'READY' || order.kotPending) return { kind: 'kitchen' };
  if (order.status === 'SENT' && !order.deliveredAt) return { kind: 'served' };
  return { kind: 'none' };
}

/** Reject is offered while the kitchen has not got the order. */
export function canReject(order: CafeTableOrder): boolean {
  return order.status !== 'SENT' && order.status !== 'REJECTED';
}

/** Plates on a phone order. */
export function plateCount(order: Pick<CafeTableOrder, 'lines'>): number {
  return order.lines.reduce((n, line) => n + (line.quantity || 0), 0);
}

/** "10:30 am" in India time; empty for a missing or broken instant. */
export function istTime(instant: string | null | undefined): string {
  return timeText(instant);
}

/** "31 Dec" in India time; empty for a missing or broken instant. */
export function istDay(instant: string | null | undefined): string {
  return dateShortText(instant);
}
