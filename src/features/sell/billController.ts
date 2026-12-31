/**
 * The open bill of the Sell tab, kept on the server and mirrored here. Every total the screen shows
 * is the server's answer; the phone only sends changes.
 *
 * Facts this relies on (inventory-api `CheckoutService`, Dec 2026):
 * - A line's `quantity` in `POST /cart/upsert` is a **change**: +1 adds one, −1 takes one off, and a
 *   line that reaches 0 is removed. So changes must reach the server in the order they were made:
 *   every step runs through one queue.
 * - A bill is opened with `POST /cart/quotations {businessType}` and paid in two steps,
 *   `PUT /cart/status` PENDING then COMPLETED (the web's Scan & Sell → Checkout does the same).
 *
 * The open bill's id is stored per shop, so closing the app keeps the bill. Pure apart from the
 * injected client and store.
 *
 * Wave 7 (cafe): a dish line is named by its `sellableRef` (`menu:…`), never by `id`; a stock lot
 * keeps `{id: <batch id>}`. A cafe table's bill gets its own controller (`table`): it is opened
 * with `cafeTableId` (the server may answer with the table's bill), found again through the table
 * board rather than the shop's stored bill, and a PENDING table bill is left as it is (a cashier
 * may be taking its payment on the computer).
 *
 * Parity (selling): a line's price, discount, free items or rate is changed with the web's own
 * requests (`lineEditChange`); delivery and other charges go through `PUT /cart/charges`; a payment
 * may be split over two ways (`splitAmounts`: the first way's amount is typed, the rest goes on the
 * second), with the cash the customer handed over; and the Sell tab can hold a bill and take up
 * another open one (`hold`, `open`), like the web's open bills strip.
 */
import type {
  CartItemChange,
  CartLine,
  CartLineEdit,
  CartResponse,
  Customer,
  InventoryItem,
  PaymentAmounts,
  PaymentMethod,
  TenderMethod,
} from '../../api/contracts';
import type { ShopClient } from '../../api/shopClient';
import { isServerRefusal } from '../../api/transport';
import type { SessionStore } from '../../state/sessionStore';

/** Who the bill is for. A saved customer (`customerId`) is needed for Credit. */
export interface BillCustomer {
  customerId?: string;
  name: string;
  phone?: string;
  /** For a business customer; the server checks it and shows it on the GST bill. */
  gstin?: string;
  address?: string;
}

/** What a line edit changes; every part left out stays as it is. */
export interface LineEdit {
  /** The price of one unit. */
  price?: number;
  /** Extra discount in percent; 0 takes it off. */
  discountPercent?: number;
  /** "Buy `payFor`, get `free` free"; null takes the free items off. */
  free?: { payFor: number; free: number } | null;
  /** One of the batch's named rates (the server puts its price and terms on the line). */
  rateName?: string;
}

/** How a payment is taken, when it is not the whole amount on one way. */
export interface PayOptions {
  amounts?: PaymentAmounts;
  /** Cash the customer handed over, when it is more than the cash due. */
  cashReceived?: number;
}

/** Delivery and other charges; a part left out stays as it is, 0 removes it. */
export interface BillCharges {
  delivery?: number;
  other?: number;
}

export interface BillState {
  /** The open bill, or null before the first item. */
  bill: CartResponse | null;
  /** The bill just paid, for the Done screen; null once a new bill starts. */
  paid: CartResponse | null;
  /** True while a step is on its way to the server. */
  busy: boolean;
  /** True until the stored bill (if any) has been read back on start. */
  restoring: boolean;
}

export interface BillController {
  state(): BillState;
  subscribe(listener: (state: BillState) => void): () => void;
  /** Reads back the bill stored for this shop, if it is still open. */
  restore(): Promise<void>;
  add(item: InventoryItem): Promise<void>;
  /** `delta` +1 / −1; −quantity removes the line. */
  change(line: CartLine, delta: number): Promise<void>;
  remove(line: CartLine): Promise<void>;
  setCustomer(customer: BillCustomer): Promise<void>;
  pay(method: TenderMethod, options?: PayOptions): Promise<CartResponse>;
  // --- parity: sales ---
  /** Changes a stock line's price, discount, free items or rate. */
  editLine(line: CartLine, edit: LineEdit): Promise<void>;
  setCharges(charges: BillCharges): Promise<void>;
  /** Sets the bill aside (it stays open on the server); the next item starts a new bill. */
  hold(): Promise<void>;
  /** Takes up another open bill (a held one, or one made from an estimate). */
  open(purchaseId: string): Promise<void>;
  // --- end parity: sales ---
  discard(): Promise<void>;
  /** Leaves the Done screen: the next item opens a new bill. */
  startNew(): void;
  // --- wave 7: cafe ---
  /** Adds one of a dish by its bill reference (`menu:<item>[@<portion>][~<group>=<option>…]`). */
  addDish(sellableRef: string): Promise<void>;
  /** Reads the bill again (after a kitchen ticket, or a change made elsewhere). */
  reload(): Promise<void>;
  /** Waits until every change asked for so far has reached the server. */
  settled(): Promise<void>;
  // --- end wave 7 ---
}

export interface BillDeps {
  client: Pick<ShopClient, 'createBill' | 'bill' | 'changeBill' | 'setBillStatus' | 'discardBill'> &
    Partial<Pick<ShopClient, 'setBillCharges'>>;
  store: Pick<SessionStore, 'openBill' | 'saveOpenBill'>;
  shopId: string;
  /** The shop's vertical: the bill's `businessType`. */
  businessType: string;
  /** wave 7: a cafe table's bill (its existing bill id, or null until the first dish). */
  table?: { tableId: string; purchaseId: string | null };
}

/** The batch id a bill line points at: `inventoryId`, else the id inside `inventory:<id>`. */
export function lineItemId(line: CartLine): string {
  if (line.inventoryId) return line.inventoryId;
  const ref = line.sellableRef ?? '';
  return ref.startsWith('inventory:') ? ref.slice('inventory:'.length) : ref;
}

/** wave 7: what the counter collects; a table bill paid in part from the guest's phone says so. */
export function billAmountToCollect(bill: CartResponse | null | undefined): number {
  if (!bill) return 0;
  if (bill.prepaidAmount != null) return Number(bill.amountToCollect) || 0;
  return Number(bill.grandTotal) || 0;
}

/** The change a step sends for a line: a dish by its ref (wave 7), anything else by batch id. */
export function lineChange(line: CartLine, quantity: number): CartItemChange {
  const ref = line.sellableRef ?? '';
  if (line.sellMode === 'menu' || ref.startsWith('menu:')) {
    return { sellableRef: ref, quantity, ...(line.lineRef ? { lineRef: line.lineRef } : {}) };
  }
  return { id: lineItemId(line), quantity };
}

/** The split a one-method payment sends: the whole total on that one method. */
export function paymentSplit(method: TenderMethod, total: number): PaymentAmounts {
  const amount = Math.round(total * 100) / 100;
  return {
    // A two-way method with no amounts typed never reaches here from a screen; cash is the fallback.
    cashAmount: method === 'CASH' || method.includes('_') ? amount : 0,
    onlineAmount: method === 'ONLINE' ? amount : 0,
    creditAmount: method === 'CREDIT' ? amount : 0,
  };
}

// --- parity: sales ---
/** The bill asked for was paid or discarded somewhere else. */
export class BillClosedError extends Error {
  constructor() {
    super('bill closed');
    this.name = 'BillClosedError';
  }
}

const paise = (amount: number) => Math.round((Number(amount) || 0) * 100);

/** The two ways a split method is made of, the typed one first. */
export const SPLIT_TENDERS: Record<
  'CASH_ONLINE' | 'ONLINE_CREDIT' | 'CREDIT_CASH',
  readonly [PaymentMethod, PaymentMethod]
> = {
  CASH_ONLINE: ['CASH', 'ONLINE'],
  ONLINE_CREDIT: ['ONLINE', 'CREDIT'],
  CREDIT_CASH: ['CREDIT', 'CASH'],
};

/** The server's name for a payment over two ways, whichever was picked first; null for the same way twice. */
export function splitMethod(
  first: PaymentMethod,
  second: PaymentMethod,
): 'CASH_ONLINE' | 'ONLINE_CREDIT' | 'CREDIT_CASH' | null {
  const pair = new Set([first, second]);
  if (pair.size < 2) return null;
  if (pair.has('CASH') && pair.has('ONLINE')) return 'CASH_ONLINE';
  if (pair.has('ONLINE') && pair.has('CREDIT')) return 'ONLINE_CREDIT';
  return 'CREDIT_CASH';
}

const AMOUNT_KEY: Record<PaymentMethod, keyof PaymentAmounts> = {
  CASH: 'cashAmount',
  ONLINE: 'onlineAmount',
  CREDIT: 'creditAmount',
};

/**
 * A payment over two ways: `firstAmount` on `first`, the rest of `total` on `second`. Null when
 * the typed amount is not between nothing and the total (both ways must carry something, as the
 * web's `validatePaymentSplit` asks).
 */
export function splitAmounts(
  first: PaymentMethod,
  second: PaymentMethod,
  total: number,
  firstAmount: number,
): PaymentAmounts | null {
  const all = paise(total);
  const part = paise(firstAmount);
  if (first === second || !(part > 0) || part >= all) return null;
  const amounts: PaymentAmounts = { cashAmount: 0, onlineAmount: 0, creditAmount: 0 };
  amounts[AMOUNT_KEY[first]] = part / 100;
  amounts[AMOUNT_KEY[second]] = (all - part) / 100;
  return amounts;
}

/**
 * The request that changes one stock line, as the web's Scan & Sell sends it: the batch id, the
 * line's unit and its price each time, with the one part that changed. A rate goes alone. Free
 * items are taken off with "0% extra" (the server refuses a pay-for of 0).
 */
export function lineEditChange(line: CartLine, edit: LineEdit): CartLineEdit {
  const base: CartLineEdit = {
    id: lineItemId(line),
    ...(line.saleUnit ? { unit: line.saleUnit } : {}),
  };
  if (edit.rateName) return { ...base, rateName: edit.rateName };
  const change: CartLineEdit = {
    ...base,
    priceToRetail: edit.price ?? (Number(line.priceToRetail) || 0),
  };
  if (edit.discountPercent !== undefined) change.saleAdditionalDiscount = edit.discountPercent;
  if (edit.free === null) {
    change.schemeType = 'PERCENTAGE';
    change.schemePercentage = 0;
  } else if (edit.free) {
    change.schemeType = 'FIXED_UNITS';
    change.schemePayFor = edit.free.payFor;
    change.schemeFree = edit.free.free;
  }
  return change;
}

/** A line's free items in words' parts, or null when it has none. */
export function lineFree(line: CartLine): { payFor: number; free: number } | null {
  const payFor = Number(line.schemePayFor) || 0;
  const free = Number(line.schemeFree) || 0;
  return line.schemeType === 'FIXED_UNITS' && payFor > 0 && free > 0 ? { payFor, free } : null;
}
// --- end parity: sales ---

export function createBillController(deps: BillDeps): BillController {
  const { client, store, shopId, businessType, table } = deps;
  const listeners = new Set<(state: BillState) => void>();
  let state: BillState = { bill: null, paid: null, busy: false, restoring: true };
  /** Every step waits for the one before: quantity changes are deltas. */
  let queue: Promise<unknown> = Promise.resolve();
  let pending = 0;

  function set(patch: Partial<BillState>) {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener(state);
  }

  function step<T>(work: () => Promise<T>): Promise<T> {
    pending += 1;
    set({ busy: true });
    const run = queue.then(work, work);
    queue = run.catch(() => undefined);
    return run.finally(() => {
      pending -= 1;
      if (pending === 0) set({ busy: false });
    });
  }

  async function keep(bill: CartResponse | null) {
    set({ bill });
    // A table bill is found again through the table board, not the shop's one stored bill.
    if (!table) await store.saveOpenBill(shopId, bill ? bill.purchaseId : null);
  }

  async function openBill(): Promise<CartResponse> {
    if (state.bill) return state.bill;
    const bill = await client.createBill(
      table ? { businessType, cafeTableId: table.tableId } : { businessType },
    );
    await keep(bill);
    return bill;
  }

  async function send(bill: CartResponse, items: CartItemChange[], customer?: BillCustomer) {
    const next = await client.changeBill({
      businessType,
      purchaseId: bill.purchaseId,
      items,
      ...(customer?.customerId ? { customerId: customer.customerId } : {}),
      ...(customer?.name ? { customerName: customer.name } : {}),
      ...(customer?.phone ? { customerPhone: customer.phone } : {}),
      ...(customer?.gstin ? { customerGstin: customer.gstin } : {}),
      ...(customer?.address ? { customerAddress: customer.address } : {}),
    });
    await keep(next);
  }

  /** An open bill by id; a payment that stopped half way is reopened. Null when it is closed. */
  async function readOpen(id: string): Promise<CartResponse | null> {
    const bill = await client.bill(id);
    if (bill && bill.status === 'CREATED') return bill;
    if (bill && bill.status === 'PENDING') {
      // Reopen it so it can be changed or paid again.
      const reopened = await client.setBillStatus({
        purchaseId: id,
        status: 'CREATED',
        paymentMethod: 'CASH',
      });
      return { ...bill, ...reopened, status: 'CREATED' };
    }
    return null;
  }

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async restore() {
      if (table) {
        try {
          if (table.purchaseId) set({ bill: await client.bill(table.purchaseId) });
        } finally {
          set({ restoring: false });
        }
        return;
      }
      try {
        const id = await store.openBill(shopId);
        if (!id) return;
        try {
          const bill = await readOpen(id);
          if (bill) set({ bill });
          else await store.saveOpenBill(shopId, null);
        } catch (error) {
          // A bill the server no longer has (discarded on the computer, paid) is forgotten.
          if (isServerRefusal(error)) await store.saveOpenBill(shopId, null);
          else throw error;
        }
      } finally {
        set({ restoring: false });
      }
    },

    add: (item) =>
      step(async () => {
        const bill = await openBill();
        await send(bill, [{ id: item.id, quantity: 1 }]);
      }),

    change: (line, delta) =>
      step(async () => {
        if (!state.bill || delta === 0) return;
        await send(state.bill, [lineChange(line, delta)]);
      }),

    remove: (line) =>
      step(async () => {
        if (!state.bill) return;
        await send(state.bill, [lineChange(line, -line.quantity)]);
      }),

    setCustomer: (customer) =>
      step(async () => {
        const bill = await openBill();
        await send(bill, [], customer);
      }),

    pay: (method, options) =>
      step(async () => {
        const bill = state.bill;
        if (!bill) throw new Error('No open bill');
        const total = billAmountToCollect(bill);
        const purchaseId = bill.purchaseId;
        const amounts = options?.amounts ?? paymentSplit(method, total);
        await client.setBillStatus({ purchaseId, status: 'PENDING', paymentMethod: method });
        let paid: CartResponse;
        try {
          paid = await client.setBillStatus({
            purchaseId,
            status: 'COMPLETED',
            paymentMethod: method,
            ...amounts,
            // Older servers read how much of a bill with credit was paid now from this field.
            ...(amounts.creditAmount > 0
              ? {
                  creditPaidAmount: (paise(amounts.cashAmount) + paise(amounts.onlineAmount)) / 100,
                }
              : {}),
            ...(options?.cashReceived && amounts.cashAmount > 0
              ? { cashReceived: options.cashReceived }
              : {}),
          });
        } catch (error) {
          // Back to an open bill, so items can still change (the web's "Back" from Checkout).
          await client
            .setBillStatus({ purchaseId, status: 'CREATED', paymentMethod: method })
            .catch(() => undefined);
          throw error;
        }
        const done: CartResponse = {
          ...bill,
          ...amounts,
          ...paid,
          purchaseId: paid?.purchaseId ?? purchaseId,
          paymentMethod: method,
          status: 'COMPLETED',
        };
        await keep(null);
        set({ paid: done });
        return done;
      }),

    discard: () =>
      step(async () => {
        const bill = state.bill;
        if (!bill) return;
        await client.discardBill(bill.purchaseId);
        await keep(null);
      }),

    startNew() {
      set({ paid: null });
    },

    // --- wave 7: cafe ---
    addDish: (sellableRef) =>
      step(async () => {
        const bill = await openBill();
        await send(bill, [{ sellableRef, quantity: 1 }]);
      }),

    reload: () =>
      step(async () => {
        if (!state.bill) return;
        const bill = await client.bill(state.bill.purchaseId);
        if (bill) set({ bill });
      }),

    settled: () => step(async () => undefined),
    // --- end wave 7 ---

    // --- parity: sales ---
    editLine: (line, edit) =>
      step(async () => {
        if (!state.bill) return;
        await send(state.bill, [lineEditChange(line, edit)]);
      }),

    setCharges: (charges) =>
      step(async () => {
        const bill = state.bill;
        if (!bill || !client.setBillCharges) return;
        const next = await client.setBillCharges({
          purchaseId: bill.purchaseId,
          ...(charges.delivery !== undefined ? { deliveryCharge: charges.delivery } : {}),
          ...(charges.other !== undefined ? { otherCharges: charges.other } : {}),
        });
        await keep(next);
      }),

    hold: () =>
      step(async () => {
        // The bill stays open on the server; it is found again in the open bills list.
        if (state.bill) await keep(null);
      }),

    open: (purchaseId) =>
      step(async () => {
        const bill = await readOpen(purchaseId);
        if (!bill) throw new BillClosedError();
        set({ paid: null });
        await keep(bill);
      }),
    // --- end parity: sales ---
  };
}

/** A saved customer as the bill's customer. */
export function billCustomerOf(customer: Customer): BillCustomer {
  return {
    customerId: customer.customerId,
    name: customer.name ?? '',
    ...(customer.phone ? { phone: customer.phone } : {}),
  };
}
