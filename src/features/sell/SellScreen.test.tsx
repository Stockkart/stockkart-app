import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { CartResponse, InventoryItem } from '../../api/contracts';
import { ServerRefusal } from '../../api/transport';
import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../test-support/screen-harness';
import { sellSearchRequest } from './searchRequest';
import { SellScreen } from './SellScreen';

const MAGGI: InventoryItem = {
  id: 'lot-maggi',
  lotId: 'LOT-1',
  barcode: '8901058851434',
  name: 'Maggi Noodles 70g',
  companyName: 'Nestle',
  maximumRetailPrice: 14,
  priceToRetail: 14,
  currentCount: 170,
  availableCount: 170,
};

const EMPTY: CartResponse = {
  purchaseId: 'p1',
  items: [],
  subTotal: 0,
  taxTotal: 0,
  grandTotal: 0,
  status: 'CREATED',
};
const withMaggi = (quantity: number): CartResponse => ({
  ...EMPTY,
  items: [
    {
      inventoryId: MAGGI.id,
      sellableRef: `inventory:${MAGGI.id}`,
      name: MAGGI.name ?? '',
      quantity,
      maximumRetailPrice: 14,
      priceToRetail: 14,
      totalAmount: 14 * quantity,
    },
  ],
  subTotal: 11.86 * quantity,
  taxTotal: 2.14 * quantity,
  grandTotal: 14 * quantity,
});

const found = (items: InventoryItem[]) => ({
  data: items,
  page: { page: 0, size: 20, totalItems: items.length, totalPages: 1 },
  facets: {},
  appliedSort: null,
});

describe('SellScreen', () => {
  it('starts with an empty bill and the scan button', async () => {
    renderScreen(<SellScreen />);
    expect(await screen.findByTestId('sell-empty')).toBeTruthy();
    fireEvent.click(screen.getByTestId('sell-scan'));
    expect(navigation.navigate).toHaveBeenCalledWith('Scanner');
    expect(screen.queryByTestId('sell-pay')).toBeNull();
  });

  it('typing searches in-stock batches; a tap adds one and shows the server totals', async () => {
    const client = fakeClient({
      searchProducts: async () => found([MAGGI]),
      createBill: async () => EMPTY,
      changeBill: async () => withMaggi(1),
    });
    renderScreen(<SellScreen />, { client });
    fireEvent.change(await screen.findByTestId('sell-search'), { target: { value: 'mag' } });
    fireEvent.click(await screen.findByTestId(`sell-result-${MAGGI.id}`));
    await screen.findByTestId('sell-line-0');
    expect(client.searchProducts).toHaveBeenCalledWith(sellSearchRequest('mag', null, 0));
    expect(client.createBill).toHaveBeenCalledWith({ businessType: 'grocery' });
    expect(client.changeBill).toHaveBeenCalledWith({
      businessType: 'grocery',
      purchaseId: 'p1',
      items: [{ id: MAGGI.id, quantity: 1 }],
    });
    expect(screen.getByTestId('sell-line-0-total').textContent).toBe('₹\u00a014.00');
    // The total is pinned with the button, always in view.
    expect(screen.getByTestId('sell-bar-amount').textContent).toBe('₹\u00a014.00');
    expect(screen.getByTestId('sell-bar-text').textContent).toBe('1 item');
    expect(screen.getByTestId('sell-pay').textContent).toContain('Pay');
    expect((screen.getByTestId('sell-search') as HTMLInputElement).value).toBe('');
  });

  it('+ and − send changes of one', async () => {
    const answers = [withMaggi(2), withMaggi(1)];
    const client = fakeClient({
      bill: async () => withMaggi(1),
      changeBill: async () => answers.shift(),
    });
    renderScreen(<SellScreen />, { client, openBill: 'p1' });
    fireEvent.click(await screen.findByTestId('sell-line-0-qty-plus'));
    await waitFor(() => expect(screen.getByTestId('sell-line-0-qty-value').textContent).toBe('2'));
    fireEvent.click(screen.getByTestId('sell-line-0-qty-minus'));
    await waitFor(() => expect(screen.getByTestId('sell-line-0-qty-value').textContent).toBe('1'));
    expect(client.changeBill.mock.calls.map((c) => c[0].items)).toEqual([
      [{ id: MAGGI.id, quantity: 1 }],
      [{ id: MAGGI.id, quantity: -1 }],
    ]);
  });

  it("shows the server's refusal word for word", async () => {
    const client = fakeClient({
      searchProducts: async () => found([MAGGI]),
      createBill: async () => EMPTY,
      changeBill: async () => {
        throw new ServerRefusal(400, 'Insufficient stock for product: Maggi Noodles 70g');
      },
    });
    renderScreen(<SellScreen />, { client });
    fireEvent.change(await screen.findByTestId('sell-search'), { target: { value: 'mag' } });
    fireEvent.click(await screen.findByTestId(`sell-result-${MAGGI.id}`));
    expect((await screen.findByTestId('sell-error')).textContent).toContain(
      'Insufficient stock for product: Maggi Noodles 70g',
    );
  });

  it('pay opens the payment screen; discard asks first', async () => {
    const client = fakeClient({ bill: async () => withMaggi(1) });
    renderScreen(<SellScreen />, { client, openBill: 'p1' });
    fireEvent.click(await screen.findByTestId('sell-pay'));
    expect(navigation.navigate).toHaveBeenCalledWith('Pay');
    fireEvent.click(screen.getByTestId('sell-discard'));
    fireEvent.click(await screen.findByTestId('sell-discard-sheet-confirm'));
    await waitFor(() => expect(client.discardBill).toHaveBeenCalledWith('p1'));
  });

  it('a cafe shop gets its Orders tab (wave 7)', async () => {
    renderScreen(<SellScreen />, {
      state: { phase: 'ready', user: USER, shop: { ...SHOP, verticalId: 'cafe' } },
    });
    expect(await screen.findByTestId('orders')).toBeTruthy();
  });
});

describe('SellScreen parity: line price, charges, held bills', () => {
  it('a line opens its price sheet; Save sends only the changed price', async () => {
    const client = fakeClient({
      bill: async () => withMaggi(2),
      lotsByIds: async () => [],
      changeBill: async () => withMaggi(2),
    });
    renderScreen(<SellScreen />, { client, openBill: 'p1' });
    fireEvent.click(await screen.findByTestId('sell-line-0-edit'));
    expect(screen.getByTestId('sell-line-sheet-name').textContent).toBe(MAGGI.name);
    fireEvent.change(screen.getByTestId('sell-line-sheet-price-input'), {
      target: { value: '12.50' },
    });
    fireEvent.change(screen.getByTestId('sell-line-sheet-discount-input'), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByTestId('sell-line-sheet-save'));
    await waitFor(() =>
      expect(client.changeBill).toHaveBeenCalledWith({
        businessType: 'grocery',
        purchaseId: 'p1',
        items: [{ id: MAGGI.id, priceToRetail: 12.5, saleAdditionalDiscount: 5 }],
      }),
    );
  });

  it('free items need both numbers; the message shows and nothing is sent', async () => {
    const client = fakeClient({ bill: async () => withMaggi(2), lotsByIds: async () => [] });
    renderScreen(<SellScreen />, { client, openBill: 'p1' });
    fireEvent.click(await screen.findByTestId('sell-line-0-edit'));
    fireEvent.change(screen.getByTestId('sell-line-sheet-pay-for-input'), {
      target: { value: '10' },
    });
    fireEvent.click(screen.getByTestId('sell-line-sheet-save'));
    expect(screen.getByTestId('sell-line-sheet-pay-for-error').textContent).toContain('both');
    expect(client.changeBill).not.toHaveBeenCalled();
  });

  it('delivery charge is saved through the charges sheet and shown in the totals', async () => {
    const client = fakeClient({
      bill: async () => withMaggi(2),
      setBillCharges: async () => ({ ...withMaggi(2), deliveryCharge: 40, grandTotal: 68 }),
    });
    renderScreen(<SellScreen />, { client, openBill: 'p1' });
    fireEvent.click(await screen.findByTestId('sell-charges'));
    fireEvent.change(screen.getByTestId('sell-charges-sheet-delivery-input'), {
      target: { value: '40' },
    });
    fireEvent.click(screen.getByTestId('sell-charges-sheet-save'));
    await waitFor(() =>
      expect(client.setBillCharges).toHaveBeenCalledWith({ purchaseId: 'p1', deliveryCharge: 40 }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('sell-totals').textContent).toContain('Delivery charge'),
    );
  });

  it('holds the bill, and shows the held bills row', async () => {
    const client = fakeClient({
      bill: async () => withMaggi(2),
      openBills: async () => [
        {
          purchaseId: 'p0',
          status: 'CREATED',
          customerName: 'Arjun Patel',
          customerPhone: null,
          itemCount: 2,
          grandTotal: 168,
          createdAt: null,
          updatedAt: null,
        },
      ],
    });
    const { storage } = renderScreen(<SellScreen />, { client, openBill: 'p1' });
    fireEvent.click(await screen.findByTestId('sell-held'));
    expect(navigation.navigate).toHaveBeenCalledWith('HeldBills');
    fireEvent.click(screen.getByTestId('sell-hold'));
    expect(await screen.findByTestId('sell-empty')).toBeTruthy();
    // The bill is not discarded: it only leaves the Sell tab.
    expect(client.discardBill).not.toHaveBeenCalled();
    expect(await storage.getItemAsync('sk.bill.s1')).toBeNull();
  });
});
