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
 */
import type {
  CartItemChange,
  CartLine,
  CartResponse,
  Customer,
  InventoryItem,
  PaymentMethod,
} from '../../api/contracts';
import type { ShopClient } from '../../api/shopClient';
import { isServerRefusal } from '../../api/transport';
import type { SessionStore } from '../../state/sessionStore';

/** Who the bill is for. A saved customer (`customerId`) is needed for Credit. */
export interface BillCustomer {
  customerId?: string;
  name: string;
  phone?: string;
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
  pay(method: PaymentMethod): Promise<CartResponse>;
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
  client: Pick<ShopClient, 'createBill' | 'bill' | 'changeBill' | 'setBillStatus' | 'discardBill'>;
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
export function paymentSplit(
  method: PaymentMethod,
  total: number,
): { cashAmount: number; onlineAmount: number; creditAmount: number } {
  const amount = Math.round(total * 100) / 100;
  return {
    cashAmount: method === 'CASH' ? amount : 0,
    onlineAmount: method === 'ONLINE' ? amount : 0,
    creditAmount: method === 'CREDIT' ? amount : 0,
  };
}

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
    });
    await keep(next);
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
          const bill = await client.bill(id);
          if (bill && bill.status === 'CREATED') {
            set({ bill });
          } else if (bill && bill.status === 'PENDING') {
            // A payment that stopped half way: reopen it so it can be changed or paid again.
            const reopened = await client.setBillStatus({
              purchaseId: id,
              status: 'CREATED',
              paymentMethod: 'CASH',
            });
            set({ bill: { ...bill, ...reopened, status: 'CREATED' } });
          } else {
            await store.saveOpenBill(shopId, null);
          }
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

    pay: (method) =>
      step(async () => {
        const bill = state.bill;
        if (!bill) throw new Error('No open bill');
        const total = billAmountToCollect(bill);
        const purchaseId = bill.purchaseId;
        await client.setBillStatus({ purchaseId, status: 'PENDING', paymentMethod: method });
        let paid: CartResponse;
        try {
          paid = await client.setBillStatus({
            purchaseId,
            status: 'COMPLETED',
            paymentMethod: method,
            ...paymentSplit(method, total),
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
