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

describe('PayScreen: split payment and cash handed over', () => {
  it('pick a second way, type one amount, the rest fills in', async () => {
    const bill = { ...BILL, grandTotal: 840, customerId: 'c1', customerName: 'Meena Iyer' };
    const client = fakeClient({
      bill: async () => bill,
      setBillStatus: async (r: { status: string }) => ({ ...bill, status: r.status }),
    });
    renderScreen(<PayScreen />, { client, openBill: 'p1' });
    await waitFor(() => expect(screen.getByTestId('pay-amount').textContent).toBe('₹\u00a0840.00'));
    fireEvent.click(screen.getByTestId('pay-split'));
    // Nothing typed yet: the button stays live and says what is missing when pressed.
    fireEvent.click(screen.getByTestId('pay-confirm'));
    expect(screen.getByTestId('pay-split-amount-error').textContent).toContain('less than');
    expect(client.setBillStatus).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('pay-split-amount-input'), { target: { value: '500' } });
    fireEvent.click(screen.getByTestId('pay-split-second-CREDIT'));
    expect(screen.getByTestId('pay-split-rest').textContent).toBe('₹\u00a0340.00');
    expect(screen.getByTestId('pay-confirm').textContent).toContain('₹\u00a0500.00 cash');
    fireEvent.click(screen.getByTestId('pay-confirm'));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('Done'));
    expect(client.setBillStatus.mock.calls[1]?.[0]).toEqual({
      purchaseId: 'p1',
      status: 'COMPLETED',
      paymentMethod: 'CREDIT_CASH',
      cashAmount: 500,
      onlineAmount: 0,
      creditAmount: 340,
      creditPaidAmount: 500,
    });
  });

  it('a split with credit still needs a saved customer', async () => {
    const client = fakeClient({ bill: async () => BILL });
    renderScreen(<PayScreen />, { client, openBill: 'p1' });
    await waitFor(() => expect(screen.getByTestId('pay-amount').textContent).toBe('₹\u00a054.00'));
    fireEvent.click(screen.getByTestId('pay-split'));
    fireEvent.change(screen.getByTestId('pay-split-amount-input'), { target: { value: '20' } });
    fireEvent.click(screen.getByTestId('pay-split-second-CREDIT'));
    expect(screen.getByTestId('pay-confirm').textContent).toContain('Choose the customer');
    fireEvent.click(screen.getByTestId('pay-split-off'));
    expect(screen.getByTestId('pay-confirm').textContent).toContain('in cash');
  });

  it('cash handed over shows the change the server answers and is sent with the payment', async () => {
    const client = fakeClient({
      bill: async () => BILL,
      cashChange: async () => 46,
      setBillStatus: async (r: { status: string }) => ({ ...BILL, status: r.status }),
    });
    renderScreen(<PayScreen />, { client, openBill: 'p1' });
    await waitFor(() => expect(screen.getByTestId('pay-amount').textContent).toBe('₹\u00a054.00'));
    fireEvent.change(screen.getByTestId('pay-cash-given-input'), { target: { value: '100' } });
    await waitFor(() => expect(client.cashChange).toHaveBeenCalledWith(54, 100));
    expect((await screen.findByTestId('pay-cash-given-helper')).textContent).toContain(
      '₹\u00a046.00',
    );
    fireEvent.click(screen.getByTestId('pay-confirm'));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('Done'));
    expect(client.setBillStatus.mock.calls[1]?.[0]).toMatchObject({
      paymentMethod: 'CASH',
      cashAmount: 54,
      cashReceived: 100,
    });
  });
});
