import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

import type {
  AddToCartRequest,
  CartLine,
  CartResponse,
  InventoryItem,
  UpdateBillStatusRequest,
} from '../../api/contracts';
import { ServerRefusal } from '../../api/transport';
import { createSessionStore, memoryStorage } from '../../state/sessionStore';
import { createBillController, lineItemId, paymentSplit, type BillDeps } from './billController';

/** The value, or a failed test when it is missing. */
function only<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('missing value');
  return value;
}

const MAGGI = { id: 'lot-maggi', name: 'Maggi', priceToRetail: 14 } as InventoryItem;
const SALT = { id: 'lot-salt', name: 'Salt', priceToRetail: 27 } as InventoryItem;

/** A fake server keeping one bill the way CheckoutService does: quantities are deltas. */
function fakeServer(options: { delay?: () => number } = {}) {
  const bills = new Map<string, CartResponse>();
  const changes: AddToCartRequest[] = [];
  const statuses: UpdateBillStatusRequest[] = [];
  let next = 1;
  const price: Record<string, number> = { [MAGGI.id]: 14, [SALT.id]: 27 };
  const wait = () => new Promise((r) => setTimeout(r, options.delay ? options.delay() : 0));
  const total = (items: CartLine[]) => items.reduce((s, l) => s + (l.totalAmount ?? 0), 0);
  const client = {
    createBill: vi.fn(async (): Promise<CartResponse> => {
      const bill: CartResponse = {
        purchaseId: `p${next++}`,
        items: [],
        subTotal: 0,
        taxTotal: 0,
        grandTotal: 0,
        status: 'CREATED',
      };
      bills.set(bill.purchaseId, bill);
      return bill;
    }),
    bill: vi.fn(async (id: string) => {
      const bill = bills.get(id);
      if (!bill) throw new ServerRefusal(404, 'Purchase not found');
      return bill;
    }),
    changeBill: vi.fn(async (request: AddToCartRequest) => {
      await wait();
      changes.push(request);
      const bill = bills.get(request.purchaseId);
      if (!bill) throw new ServerRefusal(404, 'Purchase not found');
      const items = bill.items.map((l) => ({ ...l }));
      for (const item of request.items) {
        // Retail lines only here (wave 7 dish lines are tested in cafeBill.test.ts).
        const change = { quantity: item.quantity, id: 'id' in item ? item.id : item.sellableRef };
        const line = items.find((l) => l.inventoryId === change.id);
        if (line) {
          line.quantity += change.quantity;
          line.totalAmount = line.quantity * (line.priceToRetail ?? 0);
        } else if (change.quantity > 0) {
          items.push({
            inventoryId: change.id,
            sellableRef: `inventory:${change.id}`,
            name: change.id,
            quantity: change.quantity,
            maximumRetailPrice: price[change.id],
            priceToRetail: price[change.id],
            totalAmount: change.quantity * price[change.id],
          });
        }
      }
      const kept = items.filter((l) => l.quantity > 0);
      const updated: CartResponse = {
        ...bill,
        items: kept,
        grandTotal: total(kept),
        subTotal: total(kept),
        ...(request.customerId ? { customerId: request.customerId } : {}),
        ...(request.customerName ? { customerName: request.customerName } : {}),
      };
      bills.set(bill.purchaseId, updated);
      return updated;
    }),
    setBillStatus: vi.fn(async (request: UpdateBillStatusRequest): Promise<CartResponse> => {
      statuses.push(request);
      const bill = only(bills.get(request.purchaseId));
      const updated = {
        ...bill,
        status: request.status,
        invoiceNo: request.status === 'COMPLETED' ? 'INV-1' : null,
      };
      bills.set(bill.purchaseId, updated);
      return updated;
    }),
    discardBill: vi.fn(async (id: string) => {
      bills.delete(id);
    }),
  } satisfies BillDeps['client'];
  return { client, bills, changes, statuses };
}

function setup(server = fakeServer(), storage = memoryStorage()) {
  const store = createSessionStore(storage);
  const bill = createBillController({
    client: server.client,
    store,
    shopId: 's1',
    businessType: 'grocery',
  });
  return { bill, server, store };
}

describe('billController', () => {
  it('opens the bill on the first item only and keeps its id per shop', async () => {
    const { bill, server, store } = setup();
    await bill.add(MAGGI);
    await bill.add(SALT);
    expect(server.client.createBill).toHaveBeenCalledTimes(1);
    expect(server.client.createBill).toHaveBeenCalledWith({ businessType: 'grocery' });
    expect(bill.state().bill?.items.map((l) => l.inventoryId)).toEqual([MAGGI.id, SALT.id]);
    await expect(store.openBill('s1')).resolves.toBe('p1');
  });

  it('sends a retail line by its batch id, with +1 / −1 changes, and removes a line', async () => {
    const { bill, server } = setup();
    await bill.add(MAGGI);
    await bill.add(MAGGI);
    const line = only(bill.state().bill).items[0];
    expect(line.quantity).toBe(2);
    await bill.change(line, -1);
    expect(only(bill.state().bill).items[0].quantity).toBe(1);
    await bill.remove(only(bill.state().bill).items[0]);
    expect(only(bill.state().bill).items).toEqual([]);
    expect(server.changes.map((c) => c.items)).toEqual([
      [{ id: MAGGI.id, quantity: 1 }],
      [{ id: MAGGI.id, quantity: 1 }],
      [{ id: MAGGI.id, quantity: -1 }],
      [{ id: MAGGI.id, quantity: -1 }],
    ]);
    expect(server.changes.every((c) => c.businessType === 'grocery' && c.purchaseId === 'p1')).toBe(
      true,
    );
  });

  it('taps made quickly reach the server in the order they were made', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.constantFrom(1, -1), { minLength: 1, maxLength: 12 }),
        async (taps) => {
          const server = fakeServer({ delay: () => Math.floor(Math.random() * 3) });
          const { bill } = setup(server);
          await bill.add(MAGGI);
          const line = only(bill.state().bill).items[0];
          await Promise.all(taps.map((d) => bill.change(line, d).catch(() => undefined)));
          const sent = server.changes.slice(1).map((c) => c.items[0].quantity);
          expect(sent).toEqual(taps);
          expect(bill.state().busy).toBe(false);
        },
      ),
      { numRuns: 25 },
    );
  });

  it('attaches a customer without items', async () => {
    const { bill, server } = setup();
    await bill.setCustomer({ customerId: 'c1', name: 'Meena', phone: '9845012345' });
    expect(server.changes[0]).toMatchObject({
      items: [],
      customerId: 'c1',
      customerName: 'Meena',
      customerPhone: '9845012345',
    });
    expect(bill.state().bill?.customerName).toBe('Meena');
  });

  it('pays in two steps with the whole total on the method, then forgets the open bill', async () => {
    const { bill, server, store } = setup();
    await bill.add(SALT);
    const paid = await bill.pay('ONLINE');
    expect(server.statuses).toEqual([
      { purchaseId: 'p1', status: 'PENDING', paymentMethod: 'ONLINE' },
      {
        purchaseId: 'p1',
        status: 'COMPLETED',
        paymentMethod: 'ONLINE',
        cashAmount: 0,
        onlineAmount: 27,
        creditAmount: 0,
      },
    ]);
    expect(paid).toMatchObject({
      invoiceNo: 'INV-1',
      paymentMethod: 'ONLINE',
      status: 'COMPLETED',
    });
    expect(bill.state()).toMatchObject({ bill: null, paid: { purchaseId: 'p1' } });
    await expect(store.openBill('s1')).resolves.toBeNull();
    bill.startNew();
    expect(bill.state().paid).toBeNull();
  });

  it('a refused payment reopens the bill so it can still change', async () => {
    const server = fakeServer();
    const { bill } = setup(server);
    await bill.add(SALT);
    server.client.setBillStatus.mockImplementation(async (r: UpdateBillStatusRequest) => {
      server.statuses.push(r);
      if (r.status === 'COMPLETED') throw new ServerRefusal(400, 'Customer is required for credit');
      return { ...only(server.bills.get('p1')), status: r.status } as CartResponse;
    });
    await expect(bill.pay('CREDIT')).rejects.toThrow('Customer is required for credit');
    expect(server.statuses.map((s) => s.status)).toEqual(['PENDING', 'COMPLETED', 'CREATED']);
    expect(bill.state().bill?.purchaseId).toBe('p1');
  });

  it('restores the stored open bill, and forgets one the server no longer has', async () => {
    const storage = memoryStorage();
    const first = setup(fakeServer(), storage);
    await first.bill.add(MAGGI);
    const again = createBillController({
      client: first.server.client,
      store: createSessionStore(storage),
      shopId: 's1',
      businessType: 'grocery',
    });
    await again.restore();
    expect(again.state()).toMatchObject({ restoring: false, bill: { purchaseId: 'p1' } });

    first.server.bills.clear();
    const third = createBillController({
      client: first.server.client,
      store: createSessionStore(storage),
      shopId: 's1',
      businessType: 'grocery',
    });
    await third.restore();
    expect(third.state()).toMatchObject({ restoring: false, bill: null });
    await expect(createSessionStore(storage).openBill('s1')).resolves.toBeNull();
  });

  it('discard deletes the bill on the server', async () => {
    const { bill, server } = setup();
    await bill.add(MAGGI);
    await bill.discard();
    expect(server.client.discardBill).toHaveBeenCalledWith('p1');
    expect(bill.state().bill).toBeNull();
  });
});

describe('paymentSplit and lineItemId', () => {
  it('puts the rounded total on the one method', () => {
    expect(paymentSplit('CASH', 10.005)).toEqual({
      cashAmount: 10.01,
      onlineAmount: 0,
      creditAmount: 0,
    });
    expect(paymentSplit('CREDIT', 99)).toEqual({
      cashAmount: 0,
      onlineAmount: 0,
      creditAmount: 99,
    });
  });

  it('reads the batch id from inventoryId, else from sellableRef', () => {
    expect(lineItemId({ inventoryId: 'a', sellableRef: 'inventory:b' } as CartLine)).toBe('a');
    expect(lineItemId({ sellableRef: 'inventory:b' } as CartLine)).toBe('b');
  });
});
