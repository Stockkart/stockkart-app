/**
 * What the phone order block shows and offers for one guest order, from the server's fields only
 * (web `ui/PhoneOrderBlock.tsx`, `lib/tableOrderView.ts`, the dialogs of `pages/CafeOrdersPage.tsx`).
 * Words, states and the set of buttons are the desktop's. No amount is added up here: every
 * amount shown is one the server sent, and what is typed into a sheet is sent as typed.
 */
import type {
  CafePaymentMode,
  CafePaymentRequest,
  CafeTableOrder,
} from '../../../api/cafeContracts';
import {
  ORDER_LINE_MAX_QUANTITY,
  type CafeOrderEditLine,
  type CafeOrderPrintOptions,
} from '../../../api/cafeOrderContracts';
import { t, type StringId } from '../../../i18n';
import { timeText } from '../../../lib/dateText';
import { parseAmount, rupees, rupeesShort } from '../../../lib/money';
import { dotJoin } from '../../../lib/text';

type Order = CafeTableOrder;

const num = (value: number | null | undefined): number => value ?? 0;

// --- state ---

/** Still the cashier's: not rejected, and not sent, or sent with its bill step unfinished. */
export function isOpen(order: Order): boolean {
  return order.status !== 'REJECTED' && (order.status !== 'SENT' || order.kotPending === true);
}

/** With the kitchen and nothing left unfinished. */
export function isSent(order: Order): boolean {
  return order.status === 'SENT' && order.kotPending !== true;
}

/** The guest says they paid; the cashier checks it. */
export function isClaim(order: Order): boolean {
  return order.status === 'CUSTOMER_SAYS_PAID';
}

/** Paid in full: the same press makes the bill. */
export function paidInFull(order: Order): boolean {
  return num(order.paid) > 0 && num(order.balance) <= 0;
}

export type StateWord =
  | 'rejected'
  | 'unfinished'
  | 'served'
  | 'inKitchen'
  | 'checkPayment'
  | 'notPaid'
  | 'waiting';

export function stateOf(order: Order): StateWord {
  if (order.status === 'REJECTED') return 'rejected';
  if (order.kotPending) return 'unfinished';
  if (order.status === 'SENT') return order.deliveredAt ? 'served' : 'inKitchen';
  if (order.status === 'CUSTOMER_SAYS_PAID') return 'checkPayment';
  if (order.status === 'AWAITING_PAYMENT') return 'notPaid';
  return 'waiting';
}

const STATE_TEXT: Record<StateWord, StringId> = {
  rejected: 'cafePhone.stateRejected',
  unfinished: 'cafePhone.stateUnfinished',
  served: 'cafePhone.stateServed',
  inKitchen: 'cafePhone.stateInKitchen',
  checkPayment: 'cafePhone.stateCheckPayment',
  notPaid: 'cafePhone.stateNotPaid',
  waiting: 'cafePhone.stateWaiting',
};

/** The order's state in the board's words. */
export function stateWord(order: Order): string {
  return t(STATE_TEXT[stateOf(order)]);
}

/** The state word asks for the cashier (drawn in the warning colour). */
export function stateNeedsCashier(order: Order): boolean {
  return isOpen(order) && !isSent(order);
}

/** "Phone order #12 · 7:21 pm". */
export function headText(order: Order): string {
  return dotJoin(t('cafePhone.head', { number: order.orderNo }), timeText(order.createdAt));
}

// --- badges ---

export type OrderBadge = { id: 'takeAway' | 'customer' | 'hold'; label: string };

export function badgesOf(order: Order): OrderBadge[] {
  const out: OrderBadge[] = [];
  if (order.orderType === 'TAKE_AWAY') out.push({ id: 'takeAway', label: t('cafePhone.takeAway') });
  if (order.existingCustomerId) {
    out.push({
      id: 'customer',
      label: order.existingCustomerName
        ? t('cafePhone.existingCustomerNamed', { name: order.existingCustomerName })
        : t('cafePhone.existingCustomer'),
    });
  }
  if (isOpen(order)) {
    if (order.holdState === 'live') out.push({ id: 'hold', label: t('cafePhone.stockHeld') });
    if (order.holdState === 'expired') {
      out.push({ id: 'hold', label: t('cafePhone.stockHoldEnded') });
    }
  }
  return out;
}

// --- lines ---

/** "2 × Masala Chai (less sugar)". */
export function lineText(line: Order['lines'][number]): string {
  const text = t('cafePhone.line', { count: line.quantity, name: line.name });
  return line.note ? t('cafePhone.lineWithNote', { line: text, note: line.note }) : text;
}

/** The line's extras as one line ("Thin crust, Paneer"); empty when it has none. */
export function extrasText(line: Pick<Order['lines'][number], 'extras'>): string {
  return (line.extras ?? []).map((extra) => extra.name).join(', ');
}

/** The dish with its extras, so two lines of one dish read apart ("Pizza (Thin crust)"). */
export function lineLabel(line: Pick<Order['lines'][number], 'name' | 'extras'>): string {
  const extras = extrasText(line);
  return extras ? t('cafePhone.lineWithNote', { line: line.name, note: extras }) : line.name;
}

// --- money words ---

const MODE_TEXT: Record<CafePaymentMode, StringId> = {
  CASH: 'cafePhone.modeCash',
  UPI: 'cafePhone.modeUpi',
  CARD: 'cafePhone.modeCard',
  BANK: 'cafePhone.modeBank',
};

export function modeText(mode: string): string {
  const id = MODE_TEXT[mode as CafePaymentMode];
  return id ? t(id) : mode;
}

/** "Guest says paid at 10:30 am, check it"; without a time, the short words. */
export function claimText(order: Pick<Order, 'paidClaimedAt'>): string {
  const at = timeText(order.paidClaimedAt);
  return at ? t('cafePhone.claimAt', { time: at }) : t('cafePhone.claim');
}

/**
 * How and when the order was paid: "Paid ✓ ₹350 · UPI · 10:30 am", or with two modes
 * "Paid ✓ Cash ₹200 · UPI ₹150 · 10:30 am" (the time of the last payment). Empty when nothing is
 * paid.
 */
export function paidHowText(order: Pick<Order, 'paid' | 'paidBreakdown' | 'lastPaidAt'>): string {
  const parts = order.paidBreakdown ?? [];
  if (!(num(order.paid) > 0) || !parts.length) return '';
  const first = parts[0];
  const how =
    parts.length === 1 && first
      ? [rupeesShort(first.amount), modeText(first.mode)]
      : parts.map((p) => `${modeText(p.mode)} ${rupeesShort(p.amount)}`);
  return t('cafePhone.paidHow', { how: dotJoin(...how, timeText(order.lastPaidAt)) });
}

/** Money to give back: the order owes the guest, or it is rejected or sold out with money held. */
export function owesMoneyBack(
  order: Pick<Order, 'balance' | 'paid' | 'status' | 'soldOut'>,
): boolean {
  return (
    num(order.balance) < 0 ||
    (num(order.paid) > 0 && (order.status === 'REJECTED' || order.soldOut === true))
  );
}

/** The line the cashier acts on: collect more, hand back, or settled. */
export function balanceText(order: Pick<Order, 'balance'>): string {
  const balance = num(order.balance);
  if (balance > 0) return t('cafePhone.collect', { amount: rupees(balance) });
  if (balance < 0) return t('cafePhone.return', { amount: rupees(-balance) });
  return t('cafePhone.settled');
}

export interface BillLine {
  text: string;
  /** `needs`: a claim to check; `paid`: paid and settled; `plain` otherwise. */
  tone: 'needs' | 'paid' | 'plain';
  /** How it was paid, as a second small line (when the Bill line says something else). */
  paidHow: string;
}

/** The Bill line: what is owed, claimed or paid. */
export function billLine(order: Order): BillLine {
  const claim = isClaim(order);
  const paidHow = paidHowText(order);
  const balance = num(order.balance);
  const text = claim
    ? claimText(order)
    : order.billed && balance > 0
    ? t('cafePhone.billed')
    : paidHow && balance === 0
    ? paidHow
    : t('cafePhone.balanceOfTotal', {
        balance: balanceText(order),
        total: rupees(order.amount),
      });
  return {
    text,
    tone: claim ? 'needs' : paidHow ? 'paid' : 'plain',
    paidHow: paidHow && balance !== 0 && !claim ? paidHow : '',
  };
}

/** The small lines under the Bill line, in the desktop's order. */
export function hintsOf(order: Order): Array<{ id: string; text: string; warning?: boolean }> {
  const out: Array<{ id: string; text: string; warning?: boolean }> = [];
  if (order.voucherCode) {
    out.push({
      id: 'voucher',
      text: t('cafePhone.voucher', {
        code: order.voucherCode,
        amount: rupees(order.voucherDiscount),
      }),
    });
  }
  if (order.rejectReason) {
    out.push({ id: 'reason', text: t('cafePhone.reason', { reason: order.rejectReason }) });
  }
  if (order.soldOut && order.status !== 'REJECTED') {
    out.push({
      id: 'soldOut',
      text: t('cafePhone.soldOut', { amount: rupees(order.paid) }),
      warning: true,
    });
  }
  if (order.kotPending) {
    out.push({
      id: 'unfinished',
      text: paidInFull(order) ? t('cafePhone.billNotMade') : t('cafePhone.kotNotFinished'),
    });
  }
  if (paidInFull(order) && order.status === 'READY' && !order.kotPending) {
    out.push({ id: 'paidInFull', text: t('cafePhone.paidInFullHint') });
  }
  if (order.status === 'AWAITING_PAYMENT') {
    out.push({ id: 'payFirst', text: t('cafePhone.payFirst') });
  }
  return out;
}

// --- buttons ---

export type OrderAction =
  | 'kot'
  | 'pay'
  | 'edit'
  | 'delivered'
  | 'print'
  | 'refund'
  | 'move'
  | 'reject'
  | 'reprintKot'
  | 'reprintBill'
  | 'undo'
  | 'notReceived';

export interface OrderButton {
  action: OrderAction;
  label: string;
  /** The desktop's solid button (the phone's filled one); the rest are outlined. */
  solid: boolean;
}

export interface ButtonContext {
  /** Sent, but its paper did not get shared (this session). */
  printPending?: boolean;
  /** Its food is on the guest's shared bill below. */
  onSharedBill?: boolean;
  /** Another guest at the table it could move to. */
  canMove?: boolean;
}

export interface OrderButtons {
  /** One short line ("On the bill below") instead of the whole block. */
  short: boolean;
  buttons: OrderButton[];
  more: OrderButton[];
}

const button = (action: OrderAction, label: StringId, solid = false): OrderButton => ({
  action,
  label: t(label),
  solid,
});

/** Every button the desktop shows for this order, in its order; `more` is the More menu. */
export function buttonsOf(order: Order, context: ButtonContext = {}): OrderButtons {
  const { printPending = false, onSharedBill = false, canMove = false } = context;
  const open = isOpen(order);
  const sent = isSent(order);
  const claim = isClaim(order);
  const withBill = paidInFull(order);
  // Money to give back is a button; otherwise it stays in More while anything is paid. Once
  // billed it goes back only as a return, and while a failed bill can be retried the order is
  // rejected first.
  const canHandBack = num(order.paid) > 0 && !order.billed && !(order.kotPending && withBill);
  const handBackButton = canHandBack && owesMoneyBack(order);
  const sendable = order.status === 'READY' || order.kotPending === true;

  const more: OrderButton[] = [];
  if (canHandBack && !handBackButton) more.push(button('refund', 'cafePhone.handBack'));
  if (open && canMove) more.push(button('move', 'cafePhone.move'));
  if (open) more.push(button('reject', 'cafePhone.reject'));
  if (sent && !printPending) more.push(button('reprintKot', 'cafePhone.reprintKot'));
  if (sent && order.billed && order.purchaseId) {
    more.push(button('reprintBill', 'cafePhone.reprintBill'));
  }
  if (sent && order.deliveredAt && !onSharedBill) more.push(button('undo', 'cafePhone.notServed'));

  if (onSharedBill && sent) {
    return {
      short: true,
      buttons: printPending ? [button('print', 'cafePhone.shareAgain', true)] : [],
      more,
    };
  }

  const buttons: OrderButton[] = [];
  if (open && sendable) {
    buttons.push(
      button('kot', order.kotPending ? 'cafePhone.kotAgain' : 'cafePhone.acceptKot', true),
    );
  }
  if (open && !claim) {
    buttons.push(button('pay', 'cafePhone.addPayment', order.status === 'AWAITING_PAYMENT'));
  }
  if (open) buttons.push(button('edit', 'cafePhone.edit'));
  if (sent && !order.deliveredAt) buttons.push(button('delivered', 'cafePhone.served', true));
  if (printPending) buttons.push(button('print', 'cafePhone.shareAgain', true));
  if (handBackButton) buttons.push(button('refund', 'cafePhone.handBack'));
  return { short: false, buttons, more };
}

// --- paper after a send (web `sendToKitchen` + `print` in `CafeOrdersPage.tsx`) ---

export interface SendResult {
  tickets: readonly unknown[];
  billError?: string | null;
}

/**
 * What to put on paper after a KOT press, or null when there is nothing (items set to print no
 * ticket, and no bill of its own). A retry of a failed bill stamps the ticket, which went out the
 * first time, unless an earlier try is known to have shared nothing (`pending`).
 */
export function paperAfterSend(
  order: Order,
  result: SendResult,
  pending: CafeOrderPrintOptions | undefined,
): CafeOrderPrintOptions | null {
  const ownBill = paidInFull(order) && !result.billError;
  if (!result.tickets.length && !ownBill) return null;
  const retried = order.kotPending && order.purchaseId ? true : undefined;
  const reprint = pending?.reprint ?? retried;
  return reprint === undefined ? { bill: true } : { bill: true, reprint };
}

/** What "Share ticket again" asks for after a share that gave the kitchen nothing. */
export function paperAfterFailure(options: CafeOrderPrintOptions): CafeOrderPrintOptions {
  // Nothing was handed out, so there is no first copy to stamp a second one against.
  return options.reprint ? options : { ...options, reprint: false };
}

// --- sheets ---

/** An amount as an amount field starts with it ("350", "12.5"); empty for nothing. */
export function plainAmount(amount: number | null | undefined): string {
  const value = num(amount);
  return value > 0 ? String(Math.round(value * 100) / 100) : '';
}

/** What the amount of Check payment and of a single payment starts with: what is still due. */
export function dueText(order: Pick<Order, 'balance'>): string {
  return plainAmount(Math.max(0, num(order.balance)));
}

/** What Hand back money starts with: what the shop owes, else what was paid on a dead order. */
export function handBackText(
  order: Pick<Order, 'balance' | 'paid' | 'status' | 'soldOut'>,
): string {
  if (num(order.balance) < 0) return plainAmount(-num(order.balance));
  return owesMoneyBack(order) ? plainAmount(order.paid) : '';
}

export type PayHow = CafePaymentMode | 'SPLIT';
export type OtherMode = Exclude<CafePaymentMode, 'CASH'>;

export interface PaymentForm {
  how: PayHow;
  /** A single payment's amount. */
  amount: string;
  /** Split: the cash part and the other part. */
  cash: string;
  otherMode: OtherMode;
  other: string;
  /** Optional: what the guest handed over for the cash part. */
  handed: string;
}

export type PaymentField = 'amount' | 'cash' | 'other' | 'handed';

/** The cash this payment takes (the cash leg), or null when it takes none or it is not typed. */
export function cashLeg(form: PaymentForm): number | null {
  if (form.how === 'CASH') return parseAmount(form.amount);
  if (form.how === 'SPLIT') return parseAmount(form.cash);
  return null;
}

/**
 * The request of Add payment: one leg, or cash plus ONE other mode (the server takes nothing
 * else: `CafeQrCashierService.paymentLegs`). Each amount is above zero with paise at most. Cash
 * handed over is sent only next to a cash leg; whether it covers the cash, and whether the cash
 * is more than what is due, is the server's to say.
 */
export function paymentRequest(
  form: PaymentForm,
): { request: CafePaymentRequest } | { problems: Partial<Record<PaymentField, string>> } {
  const problems: Partial<Record<PaymentField, string>> = {};
  const positive = (text: string) => {
    const value = parseAmount(text);
    return value != null && value > 0 ? value : null;
  };
  const legs: CafePaymentRequest['legs'] = [];
  if (form.how === 'SPLIT') {
    const cash = positive(form.cash);
    const other = positive(form.other);
    if (cash == null) problems.cash = t('cafePhone.amountProblem');
    if (other == null) problems.other = t('cafePhone.amountProblem');
    if (cash != null && other != null) {
      legs.push({ mode: 'CASH', amount: cash }, { mode: form.otherMode, amount: other });
    }
  } else {
    const amount = positive(form.amount);
    if (amount == null) problems.amount = t('cafePhone.amountProblem');
    else legs.push({ mode: form.how, amount });
  }
  let cashReceived: number | undefined;
  if (form.how === 'CASH' || form.how === 'SPLIT') {
    if (form.handed.trim() !== '') {
      const handed = positive(form.handed);
      if (handed == null) problems.handed = t('cafePhone.handedProblem');
      else cashReceived = handed;
    }
  }
  if (Object.keys(problems).length) return { problems };
  return { request: cashReceived != null ? { legs, cashReceived } : { legs } };
}

/** Check payment → Confirm: one leg, as Add payment would save it; null for no amount. */
export function confirmRequest(mode: CafePaymentMode, amount: string): CafePaymentRequest | null {
  const value = parseAmount(amount);
  return value != null && value > 0 ? { legs: [{ mode, amount: value }] } : null;
}

/** A stepper's next quantity: 0 (removes the item) up to the server's 20. */
export function stepQuantity(quantity: number, by: 1 | -1): number {
  return Math.min(ORDER_LINE_MAX_QUANTITY, Math.max(0, quantity + by));
}

/**
 * The lines of an edited order: each line with its new quantity (by position, so two lines of one
 * dish stay apart) and its note as it was; a line at 0 is left out. Null when nothing is left:
 * the order is rejected instead.
 */
export function editedLines(
  order: Pick<Order, 'lines'>,
  quantities: readonly number[],
): CafeOrderEditLine[] | null {
  const lines = order.lines
    .map((line, i) => ({
      sellableRef: line.sellableRef,
      quantity: quantities[i] ?? line.quantity,
      note: line.note ?? null,
    }))
    .filter((line) => line.quantity > 0);
  return lines.length ? lines : null;
}

/** After a saved edit: "Order updated · Collect ₹360.00 · total ₹360.00". */
export function editedText(order: Order): string {
  return dotJoin(
    t('cafePhone.updated'),
    t('cafePhone.balanceOfTotal', { balance: balanceText(order), total: rupees(order.amount) }),
  );
}

/** The table's name in a message ("T5 sent to kitchen"); the order's number without a table. */
export function tableWord(order: Pick<Order, 'tableName' | 'orderNo'>): string {
  return order.tableName?.trim() || t('cafePhone.orderWord', { number: order.orderNo });
}
