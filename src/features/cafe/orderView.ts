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

export type MainAction =
  | { kind: 'send'; count: number }
  | { kind: 'cancel'; count: number }
  | { kind: 'pay' }
  | { kind: 'served'; count: number }
  | { kind: 'free' }
  | { kind: 'add' };

export interface MainActionInput {
  bill: CartResponse | null;
  /** Kitchen orders of this table session still cooking (phone and counter presses). */
  cooking: number;
  /** A table session with nothing left to do but free the table. */
  paidOnly: boolean;
}

/** The one main button: unsent plates → Send; then Pay; then Served; then Free table. */
export function mainAction({ bill, cooking, paidOnly }: MainActionInput): MainAction {
  const lines = bill && billOpen(bill) ? bill.items : [];
  const gap = kitchenGap(lines);
  if (gap.unsent > 0) return { kind: 'send', count: gap.unsent };
  if (gap.cancels > 0) return { kind: 'cancel', count: gap.cancels };
  if (billOpen(bill) && lines.some((l) => l.quantity > 0)) return { kind: 'pay' };
  if (cooking > 0) return { kind: 'served', count: cooking };
  if (paidOnly) return { kind: 'free' };
  return { kind: 'add' };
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

const IST_TIME = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});

/** "10:30 am" in India time; empty for a missing or broken instant. */
export function istTime(instant: string | null | undefined): string {
  if (!instant) return '';
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return '';
  return IST_TIME.format(date).replace(/\s?(AM|PM)$/i, (m) => m.toLowerCase());
}

const IST_DAY = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Kolkata',
});

/** "31 Dec" in India time; empty for a missing or broken instant. */
export function istDay(instant: string | null | undefined): string {
  if (!instant) return '';
  const date = new Date(instant);
  return Number.isNaN(date.getTime()) ? '' : IST_DAY.format(date);
}
