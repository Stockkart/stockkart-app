import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { PlanPayment } from '../../api/setupContracts';
import { fakeClient, renderScreen, SHOP, USER } from '../../../test-support/screen-harness';
import { addOnRows, paymentRows, paymentTitle } from './paymentsView';
import { PlanPaymentsScreen } from './PlanPaymentsScreen';

const PAID: PlanPayment = {
  id: 't1',
  planName: 'Pro',
  totalAmount: 9999,
  paymentMethod: 'RAZORPAY',
  createdAt: '2026-12-01T05:00:00Z',
  termEndsAt: '2027-12-01T05:00:00Z',
  items: [
    { name: 'Pro', quantity: 1 },
    { name: 'Extra user', quantity: 2 },
  ],
  paymentOrderId: 'ord1',
  receiptAvailable: true,
  receiptNumber: 'SK/26-27/0012',
};

describe('paymentsView', () => {
  it('a payment row says what was bought, when, how, and has the server amount', () => {
    expect(paymentTitle(PAID)).toBe('Pro, 2 × Extra user');
    expect(paymentTitle({ id: 'x', planName: 'Basic' })).toBe('Basic');
    const [row] = paymentRows([PAID]);
    expect(row).toMatchObject({
      title: 'Pro, 2 × Extra user',
      amount: '₹\u00a09,999.00',
      receiptOrderId: 'ord1',
      receiptName: 'StockKart-receipt-SK-26-27-0012.pdf',
      refunded: false,
    });
    expect(row.line).toContain('Paid online');
    expect(row.line).toContain('Receipt');
  });

  it('a refunded payment says so; one without a receipt cannot be shared', () => {
    const [row] = paymentRows([
      { ...PAID, refundedAt: '2026-12-02T05:00:00Z', receiptAvailable: false },
    ]);
    expect(row.refunded).toBe(true);
    expect(row.line).toContain('Refunded');
    expect(row.receiptOrderId).toBeNull();
  });

  it('an add-on row says whether it is in use and what is left', () => {
    expect(
      addOnRows([
        { id: 'a', name: 'Invoice scans', quantity: 1, remainingCredits: 40, live: true },
        { id: 'b', addOnCode: 'SEAT', quantity: 2, live: false },
      ]),
    ).toEqual([
      { id: 'a', title: 'Invoice scans', line: 'In use\u00a0· 40\u00a0left', live: true },
      { id: 'b', title: '2 × SEAT', line: 'Ended', live: false },
    ]);
  });
});

describe('PlanPaymentsScreen', () => {
  it('lists add-ons and payments; a payment with a receipt shares its PDF', async () => {
    const client = fakeClient({
      planPayments: async () => [PAID],
      shopAddOns: async () => [{ id: 'a', name: 'Invoice scans', live: true }],
    });
    const { services } = renderScreen(<PlanPaymentsScreen />, { client });
    expect((await screen.findByTestId('plan-payment-0-label')).textContent).toBe(
      'Pro, 2 × Extra user',
    );
    expect(screen.getByTestId('plan-addon-0-label').textContent).toBe('Invoice scans');
    fireEvent.click(screen.getByTestId('plan-payment-0'));
    await waitFor(() =>
      expect(services.invoices.sharePdf).toHaveBeenCalledWith(
        { url: 'https://api.test/plans/orders/ord1/receipt', headers: {} },
        'StockKart-receipt-SK-26-27-0012.pdf',
      ),
    );
  });

  it('says so when there are no payments', async () => {
    renderScreen(<PlanPaymentsScreen />);
    expect(await screen.findByTestId('plan-payments-none')).toBeTruthy();
  });

  it('a cashier is told to ask the owner and nothing is asked of the server', async () => {
    const client = fakeClient({
      shopAccess: async () => ({ role: 'CASHIER', owner: false, modules: { paymentPlan: false } }),
    });
    renderScreen(<PlanPaymentsScreen />, {
      client,
      state: { phase: 'ready', user: USER, shop: { ...SHOP, role: 'CASHIER' } },
    });
    expect(await screen.findByTestId('plan-payments-ask-owner')).toBeTruthy();
    expect(client.planPayments).not.toHaveBeenCalled();
  });
});
