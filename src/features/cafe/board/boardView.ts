/**
 * What the Orders tab's table board shows, from the server's fields only: a port of the web's
 * `plugins/cafe/src/lib/tableBoardView.ts` (same states, same order of rules, same words). Pure:
 * the texts are `t()` ids, the money text is the app's (`rupeesShort`: "₹ 860", "₹ 195.50").
 *
 * - `guestStatus`: one guest's Food and Bill lines, the colour state, the ONE main button, a
 *   second "Served" beside Pay, "Free table" / "Not served yet" for the menu.
 * - `boardView`: the filters All · Needs you · In kitchen · To pay · Paid · Free with counts; a
 *   guest who needs the cashier is under Needs you only.
 * - An older API (no `inKitchenCount`, `unsentCount`, `paidNotServed`…) keeps its shorter words.
 *
 * `amountDue`, `amountPaid`, `amountToReturn` are the server's; the only sum here is the board's
 * "to collect" header, which the web adds up the same way.
 */
import type { CafeBoardSession, CafeBoardTable, CafeTableOrder } from '../../../api/cafeContracts';
import { t, type StringId } from '../../../i18n';
import { dateShortText, timeText } from '../../../lib/dateText';
import { rupeesShort } from '../../../lib/money';
import { dotJoin } from '../../../lib/text';

type Session = CafeBoardSession;
type Table = CafeBoardTable;

const num = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) ? n : 0);

/** Bills Sell can still change; a bill of an older API without a status is one. */
const OPEN_BILL = new Set(['CREATED', 'PENDING']);

/** The guest's shared bill while it is open; null without one or once it is paid. */
export function openBillOf(session: Session): string | null {
  if (!session.purchaseId) return null;
  return !session.billStatus || OPEN_BILL.has(session.billStatus) ? session.purchaseId : null;
}

/** The guest's bill is paid (the session is over for ordering). */
export function hasPaidBill(session: Session | null | undefined): boolean {
  return session?.billStatus === 'COMPLETED' || session?.paidNotServed === true;
}

/** The customer's name, or "Guest, opened 7:42 pm" for a session without one. */
export function guestName(session: {
  customerName: string | null;
  openedAt: string | null;
}): string {
  const name = session.customerName?.trim();
  if (name) return name;
  const time = timeText(session.openedAt);
  return time ? t('dine.guestOpened', { time }) : t('cafe.guest');
}

/** How long the session has been open: "Just now", "5 min", "1 h 05 min"; empty without a time. */
export function openFor(openedAt: string | null | undefined, now: number): string {
  const at = openedAt ? Date.parse(openedAt) : NaN;
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (Number.isNaN(minutes)) return '';
  if (minutes < 1) return t('dine.justNow');
  if (minutes < 60) return t('dine.minutes', { minutes });
  return t('dine.hours', {
    hours: Math.floor(minutes / 60),
    minutes: String(minutes % 60).padStart(2, '0'),
  });
}

/** When the session was opened: "4:41 pm" today, "29 Dec, 4:41 pm" before that. */
export function arrivedAt(openedAt: string | null | undefined, now: number): string {
  const time = timeText(openedAt);
  if (!time) return '';
  const opened = dateShortText(openedAt);
  return opened === dateShortText(now) ? time : `${opened}, ${time}`;
}

/** A card's colour, most urgent first. */
export type TableState = 'attention' | 'toPay' | 'paid' | 'free';

/** Where the guest's food is. `sent` only with an older API, which cannot say served. */
export type FoodState =
  | 'waiting'
  | 'notFinished'
  | 'notSent'
  | 'inKitchen'
  | 'served'
  | 'sent'
  | 'none';
/** Where the guest's money is. */
export type BillState = 'claim' | 'return' | 'unpaid' | 'paid' | 'none';
/** The guest's one main button; null when nothing is left to do. */
export type MainKind =
  | 'accept'
  | 'send'
  | 'checkPayment'
  | 'pay'
  | 'served'
  | 'return'
  | 'free'
  | 'closeBill';

export interface GuestStatus {
  food: FoodState;
  /** The words after "Food:". */
  foodText: string;
  bill: BillState;
  /** The words after "Bill:". */
  billText: string;
  /** The colour this guest gives the card. */
  state: Exclude<TableState, 'free'>;
  main: { kind: MainKind; label: string } | null;
  /** A second, smaller Served button beside Pay or Return while the food is in the kitchen. */
  served: boolean;
  /** "Free table" in the menu: the server allows it, but it is not the next step. */
  freeInMenu: boolean;
  /** "Not served yet" in the menu: the last Served press can be taken back. */
  undoServed: boolean;
}

/** The guest's phone orders still with the cashier, from the queue (READY, a paid claim, …). */
export type Waiting = ReadonlyArray<
  Pick<CafeTableOrder, 'status'> & Partial<Pick<CafeTableOrder, 'kotPending' | 'paidClaimedAt'>>
>;

function foodOf(session: Session): FoodState {
  if (session.waitingCount > 0) return 'waiting';
  if (session.stalledCount > 0) return 'notFinished';
  // Missing from an older API: no "Not sent", as before.
  if (num(session.unsentCount) > 0) return 'notSent';
  const inKitchen = session.inKitchenCount ?? session.cookingCount ?? 0;
  if (inKitchen > 0) return 'inKitchen';
  const items = num(session.itemCount);
  if (session.inKitchenCount == null) return items > 0 || session.purchaseId ? 'sent' : 'none';
  return items > 0 ? 'served' : 'none';
}

const FOOD_TEXT: Record<FoodState, StringId> = {
  waiting: 'dine.foodWaiting',
  notFinished: 'dine.foodNotFinished',
  notSent: 'dine.foodNotSent',
  inKitchen: 'dine.foodInKitchen',
  served: 'cafe.served',
  sent: 'dine.foodSent',
  none: 'dine.foodNone',
};

function foodText(food: FoodState, session: Session): string {
  if (food === 'waiting' && session.waitingCount > 1) {
    return t('dine.foodWaitingMany', { count: session.waitingCount });
  }
  if (food === 'notSent') {
    // Partly sent: the rest is with the kitchen or served already.
    const partly = num(session.inKitchenCount) > 0 || Boolean(session.servedAt);
    if (partly) return t('dine.foodNewNotSent', { count: num(session.unsentCount) });
  }
  return t(FOOD_TEXT[food]);
}

function billOf(session: Session, waiting: Waiting): BillState {
  if (waiting.some((o) => o.status === 'CUSTOMER_SAYS_PAID')) return 'claim';
  // Paid at the counter while the food is still out: the bill is done, the table is not.
  if (session.billStatus === 'COMPLETED') return 'paid';
  if (num(session.amountToReturn) > 0) return 'return';
  if (num(session.amountDue) > 0) return 'unpaid';
  return num(session.amountPaid) > 0 ? 'paid' : 'none';
}

/** How a payment was made, in the cashier's words; an unknown mode is shown as it came. */
const MODE_WORDS: Record<string, StringId> = {
  CASH: 'pay.cash',
  ONLINE: 'cpay.online',
  UPI: 'pay.upi',
  CARD: 'cafe.card',
  CREDIT: 'pay.credit',
  BANK: 'dine.modeBank',
  SPLIT: 'dine.modeSplit',
};

export function paymentModeText(mode: string | null | undefined): string {
  if (!mode) return '';
  const id = MODE_WORDS[mode.toUpperCase()];
  return id ? t(id) : mode;
}

function billText(bill: BillState, session: Session, waiting: Waiting): string {
  if (bill === 'claim') {
    const claimedAt =
      session.paidClaimedAt ??
      waiting.find((o) => o.status === 'CUSTOMER_SAYS_PAID' && o.paidClaimedAt)?.paidClaimedAt;
    const at = timeText(claimedAt);
    return at ? t('cafe.phoneSaysPaidAt', { time: at }) : t('cafe.phoneSaysPaid');
  }
  if (bill === 'return') {
    return t('dine.billReturn', { amount: rupeesShort(num(session.amountToReturn)) });
  }
  if (bill === 'unpaid')
    return t('dine.billUnpaid', { amount: rupeesShort(num(session.amountDue)) });
  if (bill !== 'paid') return t('dine.billNone');
  const amount =
    session.lastPaymentAmount ?? (num(session.amountPaid) > 0 ? session.amountPaid : null);
  const how = dotJoin(
    amount ? rupeesShort(amount) : '',
    paymentModeText(session.lastPaymentMode),
    timeText(session.lastPaymentAt),
  );
  return how ? t('dine.billPaidHow', { how }) : t('dine.billPaid');
}

/** The guest paid and keeps the table until the food is marked served: the server says so. */
export function isPaidNotServed(session: Session): boolean {
  return session.paidNotServed === true;
}

function mainOf(
  session: Session,
  food: FoodState,
  bill: BillState,
  waiting: Waiting,
): GuestStatus['main'] {
  const due = rupeesShort(num(session.amountDue));
  const pay = { kind: 'pay' as const, label: t('sell.pay', { amount: due }) };
  const check = { kind: 'checkPayment' as const, label: t('dine.checkPayment') };
  if (food === 'waiting') {
    // Until the queue has loaded, the button reads Accept & KOT; the press opens the order then.
    if (!waiting.length || waiting.some((o) => o.status === 'READY' || o.kotPending)) {
      return { kind: 'accept', label: t('dine.acceptKot') };
    }
    if (bill === 'claim') return check;
    return num(session.amountDue) > 0 ? pay : check;
  }
  if (bill === 'claim') return check;
  if (food === 'notFinished' || food === 'notSent') return { kind: 'send', label: t('dine.kot') };
  if (bill === 'unpaid') return pay;
  if (bill === 'return') {
    return {
      kind: 'return',
      label: t('dine.returnAmount', { amount: rupeesShort(num(session.amountToReturn)) }),
    };
  }
  // Paid. Food still with the kitchen is served first; then the table frees by the server's rule.
  if (food === 'inKitchen' && session.inKitchenCount != null) {
    return { kind: 'served', label: t('cafe.served') };
  }
  if (session.paidOnly) return { kind: 'free', label: t('cafe.freeTable') };
  // A bill the guest paid in full from the table is closed on the payment page.
  if (session.purchaseId && bill === 'paid')
    return { kind: 'closeBill', label: t('dine.closeBill') };
  return null;
}

/** One guest's Food and Bill lines, colour and buttons. `waiting`: see {@link waitingOrders}. */
export function guestStatus(session: Session, waiting: Waiting = []): GuestStatus {
  const food = foodOf(session);
  const bill = billOf(session, waiting);
  const main = mainOf(session, food, bill, waiting);
  const attention =
    food === 'waiting' || food === 'notFinished' || food === 'notSent' || bill === 'claim';
  const state = attention ? 'attention' : bill === 'unpaid' || bill === 'return' ? 'toPay' : 'paid';
  const canServe = session.inKitchenCount != null && food === 'inKitchen';
  return {
    food,
    foodText: foodText(food, session),
    bill,
    billText: billText(bill, session, waiting),
    state,
    main,
    served: canServe && main !== null && (main.kind === 'pay' || main.kind === 'return'),
    freeInMenu: session.paidOnly && main?.kind !== 'free',
    undoServed: food === 'served' && Boolean(session.servedAt),
  };
}

const URGENCY: TableState[] = ['attention', 'toPay', 'paid', 'free'];

/** The table's colour: its most urgent guest's; free without guests. */
export function tableState(table: Table, waitingOf?: (s: Session) => Waiting): TableState {
  return table.sessions
    .map((s) => guestStatus(s, waitingOf?.(s) ?? []).state)
    .reduce<TableState>(
      (worst, next) => (URGENCY.indexOf(next) < URGENCY.indexOf(worst) ? next : worst),
      'free',
    );
}

/** The colour in words: a card never tells it by colour alone. */
export const STATE_WORDS: Record<TableState, StringId> = {
  attention: 'dine.stateAttention',
  toPay: 'dine.stateToPay',
  paid: 'dine.statePaid',
  free: 'dine.stateFree',
};

/** The guest's phone orders still with the cashier: not sent, or sent with the bill unfinished. */
export function waitingOrders<O extends Pick<CafeTableOrder, 'groupId' | 'status' | 'kotPending'>>(
  orders: readonly O[],
  groupId: string,
): O[] {
  return orders.filter(
    (o) =>
      o.groupId === groupId && o.status !== 'REJECTED' && (o.status !== 'SENT' || o.kotPending),
  );
}

/** The ids a new-order sound listens to: orders waiting on the cashier. */
export function waitingIds(orders: readonly Pick<CafeTableOrder, 'id' | 'status'>[]): string[] {
  return orders.filter((o) => o.status !== 'REJECTED' && o.status !== 'SENT').map((o) => o.id);
}

/** A guest who ordered from their phone: the board's count, else the order lists. */
export function isPhoneGuest(
  session: Session,
  orders: readonly Pick<CafeTableOrder, 'groupId'>[],
): boolean {
  if (num(session.phoneOrderCount) > 0) return true;
  return orders.some((o) => o.groupId === session.groupId);
}

/** "5 items"; "View items" when an older API sends no count, or nothing is counted yet. */
export function itemsLabel(session: Session): string {
  const items = num(session.itemCount);
  return items > 0 ? t('cafe.items', { count: items }) : t('dine.viewItems');
}

export type BoardFilter = 'all' | 'needs' | 'kitchen' | 'pay' | 'paid' | 'free';

export const BOARD_FILTERS: readonly { value: BoardFilter; label: StringId; empty: StringId }[] = [
  { value: 'all', label: 'dine.filterAll', empty: 'dine.emptyAll' },
  { value: 'needs', label: 'dine.filterNeeds', empty: 'dine.emptyNeeds' },
  { value: 'kitchen', label: 'dine.filterKitchen', empty: 'dine.emptyKitchen' },
  { value: 'pay', label: 'dine.filterPay', empty: 'dine.emptyPay' },
  { value: 'paid', label: 'dine.filterPaid', empty: 'dine.emptyPaid' },
  { value: 'free', label: 'dine.filterFree', empty: 'dine.emptyFree' },
];

/** The filters one guest is under, from the same state the card shows. */
export function guestFilters(status: GuestStatus): BoardFilter[] {
  if (status.state === 'attention') return ['needs'];
  const out: BoardFilter[] = [];
  if (status.food === 'inKitchen' || status.food === 'sent') out.push('kitchen');
  if (status.bill === 'unpaid' || status.bill === 'return') out.push('pay');
  if (status.bill === 'paid') out.push('paid');
  return out;
}

/** The filters a table is under: All, and every one of its guests' (or Free). */
export function tableFilters(table: Table, waitingOf?: (s: Session) => Waiting): Set<BoardFilter> {
  if (!table.sessions.length) return new Set<BoardFilter>(['all', 'free']);
  return new Set<BoardFilter>([
    'all',
    ...table.sessions.flatMap((s) => guestFilters(guestStatus(s, waitingOf?.(s) ?? []))),
  ]);
}

/** The tables a filter shows and the count beside every filter; `phoneOnly` narrows both. */
export function boardView(
  tables: readonly Table[],
  options: {
    filter: BoardFilter;
    phoneOnly: boolean;
    isPhone: (s: Session) => boolean;
    waitingOf?: (s: Session) => Waiting;
  },
): { shown: Table[]; counts: Record<BoardFilter, number> } {
  const counts: Record<BoardFilter, number> = {
    all: 0,
    needs: 0,
    kitchen: 0,
    pay: 0,
    paid: 0,
    free: 0,
  };
  const shown: Table[] = [];
  for (const table of tables) {
    if (options.phoneOnly && !table.sessions.some(options.isPhone)) continue;
    const under = tableFilters(table, options.waitingOf);
    under.forEach((f) => (counts[f] += 1));
    if (under.has(options.filter)) shown.push(table);
  }
  return { shown, counts };
}

/** The guest the table's own tap opens: the one who needs the cashier most, else the first. */
export function urgentGuest(table: Table, waitingOf?: (s: Session) => Waiting): Session | null {
  let best: Session | null = null;
  let rank = URGENCY.length;
  for (const s of table.sessions) {
    const next = URGENCY.indexOf(guestStatus(s, waitingOf?.(s) ?? []).state);
    if (next < rank) {
      best = s;
      rank = next;
    }
  }
  return best;
}

/** The word on a guest's tab: where the food is, or once it is served, where the money is. */
export function guestTabWord(status: GuestStatus): string {
  if (status.food !== 'served' && status.food !== 'none') return status.foodText;
  if (status.bill === 'claim') return t('dine.tabSaysPaid');
  if (status.bill === 'unpaid' || status.bill === 'return') return t('dine.tabToPay');
  if (status.bill === 'paid') return t('dine.tabPaid');
  return status.foodText;
}

/** The board's header numbers: tables taken and free, and the money still to collect. */
export function boardTotals(tables: readonly Table[]): {
  taken: number;
  free: number;
  toCollect: number;
} {
  const taken = tables.filter((tb) => tb.sessions.length > 0).length;
  const toCollect = tables
    .flatMap((tb) => tb.sessions)
    .reduce((sum, s) => sum + Math.max(0, num(s.amountDue)), 0);
  return { taken, free: tables.length - taken, toCollect: Math.round(toCollect * 100) / 100 };
}

/** "₹ 4,338 to collect"; empty when nothing is due. */
export function toCollectText(amount: number): string {
  return amount > 0 ? t('dine.toCollect', { amount: rupeesShort(amount) }) : '';
}

/**
 * The guest the Order screen is on: named by `groupId`, else by a bill. A table that takes one
 * customer is on its guest without either. Null: a new guest's order.
 */
export function panelGuest(
  table: Table,
  address: { purchaseId: string | null; groupId: string | null },
  multiple: boolean,
): Session | null {
  const { sessions } = table;
  if (address.groupId) return sessions.find((s) => s.groupId === address.groupId) ?? null;
  if (address.purchaseId) return sessions.find((s) => s.purchaseId === address.purchaseId) ?? null;
  return multiple ? null : sessions[0] ?? null;
}

/**
 * Why dishes cannot be added on this guest's tab; undefined when they can (web `OrderPanel.lockOf`).
 * With one customer per table the API puts a new bill on the guest who holds it, so only a paid
 * bill stops it. With several, a bill opened without one starts another guest, so a guest without
 * an open bill sends the cashier to "+ New guest", or to accepting the phone order first.
 */
export function lockOf(
  session: Session | null,
  multiple: boolean,
  waiting: number,
): string | undefined {
  if (!session || openBillOf(session)) return undefined;
  const name = session.customerName?.trim() || t('dine.thisGuest');
  if (hasPaidBill(session)) {
    return multiple ? t('dine.lockPaidNew', { name }) : t('dine.lockPaidServe', { name });
  }
  if (!multiple) return undefined;
  if (waiting > 0 || session.waitingCount > 0) return t('dine.lockSendFirst');
  return t('dine.lockPaidPhone', { name });
}

/** The guest's phone orders: still with the cashier first, then in the kitchen and served. */
export function phoneOrdersOf(
  session: Session,
  lists: {
    orders: readonly CafeTableOrder[];
    cooking: readonly CafeTableOrder[];
    delivered: readonly CafeTableOrder[];
  },
): CafeTableOrder[] {
  const seen = new Set<string>();
  return [...lists.orders, ...lists.cooking, ...lists.delivered].filter((o) => {
    if (o.counter || o.groupId !== session.groupId || seen.has(o.id)) return false;
    seen.add(o.id);
    return true;
  });
}

/**
 * Phone orders whose guest no longer holds a table: a rejected one that still owes the guest
 * money, a sent one whose bill did not finish. No card reaches them, so the board lists them.
 */
export function looseOrders(
  tables: readonly Table[],
  orders: readonly CafeTableOrder[],
): CafeTableOrder[] {
  const seated = new Set(tables.flatMap((tb) => tb.sessions.map((s) => s.groupId)));
  return orders.filter(
    (o) =>
      !o.counter &&
      (o.status === 'REJECTED' || o.status === 'SENT') &&
      !(o.groupId && seated.has(o.groupId)),
  );
}

export interface MoveChoice {
  tableId: string;
  name: string;
  /** "T3 · Free" or "T3 · 2 guests". */
  label: string;
  free: boolean;
}

/**
 * Where a guest can move (web `MoveTableDialog`): active tables other than their own, free ones
 * first. A shop with one customer per table lists only free ones.
 */
export function moveChoices(
  tables: readonly Table[],
  fromTableId: string,
  multiple: boolean,
): MoveChoice[] {
  return tables
    .filter((tb) => tb.id !== fromTableId && tb.active && (multiple || !tb.sessions.length))
    .map((tb) => ({
      tableId: tb.id,
      name: tb.name,
      free: tb.sessions.length === 0,
      label: tb.sessions.length
        ? dotJoin(tb.name, t('cafe.cardGuests', { count: tb.sessions.length }))
        : dotJoin(tb.name, t('cafe.cardFree')),
    }))
    .sort((a, b) => Number(!a.free) - Number(!b.free));
}

/** How often the board, the queue and the kitchen list are read while in front (the web's 5 s). */
export const POLL_MS = 5_000;
