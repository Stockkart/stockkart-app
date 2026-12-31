import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { CartResponse, OpenBillSummary } from '../../api/contracts';
import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { HeldBillsScreen } from './HeldBillsScreen';

const HELD: OpenBillSummary = {
  purchaseId: 'p0',
  status: 'CREATED',
  customerName: 'Arjun Patel',
  customerPhone: null,
  itemCount: 2,
  grandTotal: 168,
  createdAt: null,
  updatedAt: '2026-12-31T05:00:00Z',
};

const BILL: CartResponse = {
  purchaseId: 'p0',
  items: [
    {
      inventoryId: 'a',
      name: 'Maggi',
      quantity: 6,
      priceToRetail: 14,
      maximumRetailPrice: 14,
      totalAmount: 84,
    },
  ],
  subTotal: 84,
  taxTotal: 0,
  grandTotal: 84,
  status: 'CREATED',
};

describe('HeldBillsScreen', () => {
  it('lists the other open bills and takes one up on Sell', async () => {
    const client = fakeClient({
      openBills: async () => [HELD, { ...HELD, purchaseId: 'empty', itemCount: 0 }],
      bill: async () => BILL,
    });
    const { storage } = renderScreen(<HeldBillsScreen />, { client });
    const row = await screen.findByTestId('held-row-p0');
    expect(row.textContent).toContain('Arjun Patel');
    expect(row.textContent).toContain('2 items');
    expect(screen.queryByTestId('held-row-empty')).toBeNull();
    fireEvent.click(row);
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(await storage.getItemAsync('sk.bill.s1')).toBe('p0');
  });

  it('a bill paid somewhere else says so and stays off Sell', async () => {
    const client = fakeClient({
      openBills: async () => [HELD],
      bill: async () => ({ ...BILL, status: 'COMPLETED' }),
    });
    renderScreen(<HeldBillsScreen />, { client });
    fireEvent.click(await screen.findByTestId('held-row-p0'));
    expect((await screen.findByTestId('held-error')).textContent).toContain('no longer open');
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('says so when nothing is held', async () => {
    renderScreen(<HeldBillsScreen />, { client: fakeClient({ openBills: async () => [] }) });
    expect(await screen.findByTestId('held-none')).toBeTruthy();
  });
});
