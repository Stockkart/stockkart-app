/** Wave 7: the bill controller with cafe dish lines and table bills. */
import { describe, expect, it, vi } from 'vitest';

import type { AddToCartRequest, CartLine, CartResponse } from '../../api/contracts';
import { createSessionStore, memoryStorage } from '../../state/sessionStore';
import { billAmountToCollect, createBillController, lineChange } from './billController';

const DISH: CartLine = {
  sellableRef: 'menu:d1@half',
  lineRef: 'r1',
  sellMode: 'menu',
  name: 'Paneer Tikka (Half)',
  quantity: 2,
  maximumRetailPrice: null,
  priceToRetail: 180,
  totalAmount: 360,
};
const LOT: CartLine = {
  sellableRef: 'inventory:lot1',
  inventoryId: 'lot1',
  sellMode: 'sku',
  name: 'Water',
  quantity: 1,
  maximumRetailPrice: null,
  priceToRetail: 20,
  totalAmount: 20,
};
const bill = (over: Partial<CartResponse> = {}): CartResponse => ({
  purchaseId: 'p1',
  items: [],
  subTotal: 0,
  taxTotal: 0,
  grandTotal: 0,
  status: 'CREATED',
  ...over,
});

function setup(table?: { tableId: string; purchaseId: string | null }) {
  const storage = memoryStorage();
  const client = {
    createBill: vi.fn(async () => bill()),
    bill: vi.fn(async () => bill({ items: [DISH], grandTotal: 360, status: 'PENDING' })),
    changeBill: vi.fn(async (r: AddToCartRequest) => bill({ purchaseId: r.purchaseId })),
    setBillStatus: vi.fn(async () => bill({ status: 'COMPLETED' })),
    discardBill: vi.fn(async () => undefined),
  };
  const controller = createBillController({
    client,
    store: createSessionStore(storage),
    shopId: 's1',
    businessType: 'cafe',
    ...(table ? { table } : {}),
  });
  return { client, controller, storage };
}

describe('cafe dish lines', () => {
  it('a dish line is changed by its sellableRef and lineRef; a lot by its batch id', () => {
    expect(lineChange(DISH, -1)).toEqual({
      sellableRef: 'menu:d1@half',
      lineRef: 'r1',
      quantity: -1,
    });
    expect(lineChange({ ...DISH, sellMode: null, lineRef: null }, 1)).toEqual({
      sellableRef: 'menu:d1@half',
      quantity: 1,
    });
    expect(lineChange(LOT, 1)).toEqual({ id: 'lot1', quantity: 1 });
  });

  it('adding a dish opens a counter bill and sends the ref only', async () => {
    const { client, controller, storage } = setup();
    await controller.addDish('menu:d1@~milk=oat');
    expect(client.createBill).toHaveBeenCalledWith({ businessType: 'cafe' });
    expect(client.changeBill).toHaveBeenCalledWith({
      businessType: 'cafe',
      purchaseId: 'p1',
      items: [{ sellableRef: 'menu:d1@~milk=oat', quantity: 1 }],
    });
    expect(storage.data.get('sk.bill.s1')).toBe('p1');
  });

  it('settled waits for queued changes', async () => {
    const { client, controller } = setup();
    void controller.addDish('menu:d1');
    await controller.settled();
    expect(client.changeBill).toHaveBeenCalledTimes(1);
  });
});

describe('a table bill', () => {
  it('opens with the table id and is not stored as the shop bill', async () => {
    const { client, controller, storage } = setup({ tableId: 't1', purchaseId: null });
    await controller.restore();
    await controller.addDish('menu:d1');
    expect(client.createBill).toHaveBeenCalledWith({ businessType: 'cafe', cafeTableId: 't1' });
    expect(storage.data.size).toBe(0);
  });

  it('restores its own bill and leaves a PENDING one as it is', async () => {
    const { client, controller } = setup({ tableId: 't1', purchaseId: 'p9' });
    await controller.restore();
    expect(client.bill).toHaveBeenCalledWith('p9');
    expect(controller.state().bill?.status).toBe('PENDING');
    expect(client.setBillStatus).not.toHaveBeenCalled();
  });

  it('pays what is left to collect after a phone prepayment', async () => {
    expect(billAmountToCollect(bill({ grandTotal: 500 }))).toBe(500);
    expect(
      billAmountToCollect(bill({ grandTotal: 500, prepaidAmount: 200, amountToCollect: 300 })),
    ).toBe(300);
    const { client, controller } = setup({ tableId: 't1', purchaseId: 'p9' });
    client.bill.mockResolvedValueOnce(
      bill({
        purchaseId: 'p9',
        items: [DISH],
        grandTotal: 500,
        prepaidAmount: 200,
        amountToCollect: 300,
      }),
    );
    await controller.restore();
    await controller.pay('CASH');
    expect(client.setBillStatus).toHaveBeenLastCalledWith({
      purchaseId: 'p9',
      status: 'COMPLETED',
      paymentMethod: 'CASH',
      cashAmount: 300,
      onlineAmount: 0,
      creditAmount: 0,
    });
  });
});
