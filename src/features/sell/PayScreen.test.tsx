import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { CartResponse } from '../../api/contracts';
import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { PayScreen } from './PayScreen';

const BILL: CartResponse = {
  purchaseId: 'p1',
  items: [
    {
      inventoryId: 'a',
      name: 'Salt',
      quantity: 2,
      maximumRetailPrice: 28,
      priceToRetail: 27,
      totalAmount: 54,
    },
  ],
  subTotal: 54,
  taxTotal: 0,
  grandTotal: 54,
  status: 'CREATED',
};

describe('PayScreen', () => {
  it('cash by default: the button names the amount, and paying opens Done', async () => {
    const client = fakeClient({
      bill: async () => BILL,
      setBillStatus: async (r: { status: string }) => ({
        ...BILL,
        status: r.status,
        invoiceNo: 'INV-7',
      }),
    });
    renderScreen(<PayScreen />, { client, openBill: 'p1' });
    await waitFor(() => expect(screen.getByTestId('pay-amount').textContent).toBe('₹\u00a054.00'));
    expect(screen.getByTestId('pay-confirm').textContent).toContain(
      'Received ₹\u00a054.00 in cash',
    );
    fireEvent.click(screen.getByTestId('pay-confirm'));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('Done'));
    expect(client.setBillStatus.mock.calls.map((c) => c[0])).toEqual([
      { purchaseId: 'p1', status: 'PENDING', paymentMethod: 'CASH' },
      {
        purchaseId: 'p1',
        status: 'COMPLETED',
        paymentMethod: 'CASH',
        cashAmount: 54,
        onlineAmount: 0,
        creditAmount: 0,
      },
    ]);
  });

  it('credit needs a saved customer on the bill', async () => {
    const client = fakeClient({ bill: async () => BILL });
    renderScreen(<PayScreen />, { client, openBill: 'p1' });
    await waitFor(() => expect(screen.getByTestId('pay-amount').textContent).toBe('₹\u00a054.00'));
    fireEvent.click(screen.getByTestId('pay-method-CREDIT'));
    expect(screen.getByTestId('pay-credit-customer')).toBeTruthy();
    // Never a dead button: the main button goes to choosing the customer, and nothing is paid.
    expect(screen.getByTestId('pay-confirm').textContent).toContain('Choose the customer');
    fireEvent.click(screen.getByTestId('pay-confirm'));
    expect(navigation.navigate).toHaveBeenCalledWith('Customer');
    expect(client.setBillStatus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('pay-credit-customer-action'));
    expect(navigation.navigate).toHaveBeenCalledTimes(2);
  });

  it('credit with a customer names them on the button', async () => {
    const client = fakeClient({
      bill: async () => ({ ...BILL, customerId: 'c1', customerName: 'Meena Iyer' }),
    });
    renderScreen(<PayScreen />, { client, openBill: 'p1' });
    await waitFor(() => expect(screen.getByTestId('pay-amount').textContent).toBe('₹\u00a054.00'));
    fireEvent.click(screen.getByTestId('pay-method-CREDIT'));
    expect(screen.getByTestId('pay-confirm').textContent).toContain(
      "Put ₹\u00a054.00 on Meena Iyer's credit",
    );
    expect(screen.queryByTestId('pay-credit-customer')).toBeNull();
  });
});
