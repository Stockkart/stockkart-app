/** Parity: cafe (pieces). The phone order block in every state, with its sheets and its paper. */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CafeTableOrder } from '../../../api/cafeContracts';
import { ServerRefusal } from '../../../api/transport';
import { hostOf } from '../../../../test-support/cafe-order-host';
import { fakeClient, renderScreen } from '../../../../test-support/screen-harness';
import { PhoneOrderBlock } from './PhoneOrderBlock';
import { unsharedPaper } from './unsharedPaper';

const plain = (text: string | null | undefined) => (text ?? '').replace(/\u00a0/g, ' ');

const ORDER: CafeTableOrder = {
  id: 'o1',
  orderNo: 12,
  tableId: 't5',
  tableName: 'T5',
  groupId: 'g1',
  status: 'READY',
  customerName: 'Sneha',
  lines: [
    {
      sellableRef: 'menu:chai',
      name: 'Masala Chai',
      quantity: 2,
      lineTotal: 60,
      note: 'less sugar',
    },
    {
      sellableRef: 'menu:pizza@full',
      name: 'Pizza',
      quantity: 1,
      lineTotal: 300,
      extras: [{ name: 'Thin crust', price: 0 }],
    },
  ],
  amount: 360,
  paid: 0,
  balance: 360,
  createdAt: '2026-12-31T13:51:00Z',
  holdState: 'live',
};
const order = (over: Partial<CafeTableOrder>): CafeTableOrder => ({ ...ORDER, ...over });
const PAID = {
  paid: 360,
  balance: 0,
  paidBreakdown: [{ mode: 'UPI', amount: 360 }],
  lastPaidAt: '2026-12-31T05:00:00Z',
};
const SENT = order({ status: 'SENT', purchaseId: 'p1' });
const TICKET = {
  kotId: 'k1',
  purchaseId: 'p1',
  kotNo: 14,
  department: 'KITCHEN',
  kind: 'ISSUE',
  lines: [],
};
const id = (rest = '') => `phone-order-o1${rest}`;
const text = (testId: string) => plain(screen.getByTestId(testId).textContent);

function show(
  o: CafeTableOrder,
  options: {
    client?: ReturnType<typeof fakeClient>;
    others?: Array<{ groupId: string; label: string }>;
    onSharedBill?: boolean;
    busy?: boolean;
  } = {},
) {
  const onChanged = vi.fn();
  const rendered = renderScreen(
    <PhoneOrderBlock
      order={o}
      others={options.others}
      onSharedBill={options.onSharedBill}
      busy={options.busy}
      onChanged={onChanged}
    />,
    { client: options.client ?? fakeClient(), bill: false },
  );
  return { ...rendered, onChanged };
}

beforeEach(() => unsharedPaper.reset());

describe('PhoneOrderBlock: what it shows', () => {
  it('a waiting order: head, state, badges, lines with notes and extras, the Bill line', () => {
    show(
      order({ orderType: 'TAKE_AWAY', existingCustomerId: 'c1', existingCustomerName: 'Meena' }),
    );
    expect(text(id('-head'))).toBe('Phone order #12 · 7:21 pm');
    expect(text(id('-state'))).toBe('Waiting for you');
    expect(text(id('-badge-takeAway'))).toBe('Take away');
    expect(text(id('-badge-customer'))).toBe('Existing customer: Meena');
    expect(text(id('-badge-hold'))).toBe('Stock held');
    const lines = text(id('-lines'));
    expect(lines).toContain('2 × Masala Chai (less sugar)');
    expect(lines).toContain('Thin crust');
    expect(lines).toContain('₹ 300.00');
    expect(text(id('-bill'))).toBe('Bill: Collect ₹ 360.00 · total ₹ 360.00');
    expect(screen.getByTestId(id('-kot')).textContent).toBe('Accept & KOT');
    expect(screen.getByTestId(id('-pay')).textContent).toBe('Add payment');
    expect(screen.getByTestId(id('-edit')).textContent).toBe('Edit');
    expect(screen.queryByTestId(id('-check'))).toBeNull();
  });

  it('not paid yet: pay first, no KOT button', () => {
    show(order({ status: 'AWAITING_PAYMENT' }));
    expect(text(id('-state'))).toBe('Not paid yet');
    expect(text(id('-hint-payFirst'))).toBe(
      'Pay first: take the payment, then send it to the kitchen.',
    );
    expect(screen.queryByTestId(id('-kot'))).toBeNull();
    expect(screen.getByTestId(id('-pay'))).toBeTruthy();
  });

  it('paid in full: how it was paid and that sending also prints the bill', () => {
    show(order(PAID));
    expect(text(id('-bill'))).toBe('Bill: Paid ✓ ₹ 360 · UPI · 10:30 am');
    expect(text(id('-hint-paidInFull'))).toBe('Paid in full: sending also prints the bill.');
  });

  it('part paid: the paid-how line; a voucher; a sold-out warning', () => {
    show(
      order({
        paid: 100,
        balance: 260,
        paidBreakdown: [{ mode: 'CASH', amount: 100 }],
        voucherCode: 'TEN',
        voucherDiscount: 36,
        soldOut: true,
      }),
    );
    expect(text(id('-paid-how'))).toBe('Paid ✓ ₹ 100 · Cash');
    expect(text(id('-hint-voucher'))).toBe('Voucher TEN: ₹ 36.00 off');
    expect(text(id('-hint-soldOut'))).toContain('Sold out after payment. Refund ₹ 100.00');
    expect(screen.getByTestId(id('-refund')).textContent).toBe('Hand back money');
  });

  it('rejected: the reason, and nothing to do but hand back money that was paid', () => {
    show(order({ ...PAID, status: 'REJECTED', rejectReason: 'Payment not received' }));
    expect(text(id('-state'))).toBe('Rejected');
    expect(text(id('-hint-reason'))).toBe('Reason: Payment not received');
    expect(screen.getByTestId(id('-refund'))).toBeTruthy();
    expect(screen.queryByTestId(id('-more'))).toBeNull();
    expect(screen.queryByTestId(id('-edit'))).toBeNull();
  });

  it('sending did not finish: KOT again and what went wrong', () => {
    show(order({ status: 'SENT', kotPending: true }));
    expect(text(id('-state'))).toBe('Sending did not finish');
    expect(screen.getByTestId(id('-kot')).textContent).toBe('KOT again');
    expect(text(id('-hint-unfinished'))).toContain('The kitchen ticket did not finish');
  });

  it('in the kitchen: Served; served: only More', () => {
    const first = show(SENT);
    expect(text(id('-state'))).toBe('In kitchen');
    expect(screen.getByTestId(id('-delivered')).textContent).toBe('Served');
    first.unmount();
    show(order({ ...SENT, deliveredAt: '2026-12-31T14:00:00Z' }));
    expect(text(id('-state'))).toBe('Served');
    expect(screen.queryByTestId(id('-delivered'))).toBeNull();
    fireEvent.click(screen.getByTestId(id('-more')));
    expect(screen.getByTestId(id('-more-sheet-option-undo')).textContent).toBe('Not served yet');
    expect(screen.getByTestId(id('-more-sheet-option-reprintKot')).textContent).toBe('Reprint KOT');
  });

  it('on the shared bill and sent: one short line with More', () => {
    show(SENT, { onSharedBill: true });
    expect(screen.getByTestId('phone-order-o1').textContent).toContain('On the bill below');
    expect(screen.queryByTestId(id('-lines'))).toBeNull();
    expect(screen.queryByTestId(id('-delivered'))).toBeNull();
    expect(screen.getByTestId(id('-more'))).toBeTruthy();
  });

  it('another write on the screen turns the buttons off', () => {
    show(ORDER, { busy: true });
    expect((screen.getByTestId(id('-kot')) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId(id('-edit')) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('PhoneOrderBlock: check payment', () => {
  const CLAIM = order({ status: 'CUSTOMER_SAYS_PAID', paidClaimedAt: '2026-12-31T05:00:00Z' });

  it('asks whether the money came in and confirms one leg', async () => {
    const client = fakeClient({ payTableOrder: async () => order(PAID) });
    const { onChanged } = show(CLAIM, { client });
    expect(text(id('-state'))).toBe('Check payment');
    expect(text(id('-bill'))).toBe('Bill: Guest says paid at 10:30 am, check it');
    expect(text(id('-check-question'))).toBe('Did ₹ 360.00 come in?');
    expect(screen.queryByTestId(id('-pay'))).toBeNull();
    fireEvent.change(screen.getByTestId(id('-check-amount-input')), { target: { value: '350' } });
    expect(text(id('-check-question'))).toBe('Did ₹ 350.00 come in?');
    fireEvent.click(screen.getByTestId(id('-check-mode-CASH')));
    fireEvent.click(screen.getByTestId(id('-check-confirm')));
    await waitFor(() =>
      expect(client.payTableOrder).toHaveBeenCalledWith('o1', {
        legs: [{ mode: 'CASH', amount: 350 }],
      }),
    );
    await waitFor(() => expect(text(id('-said-0'))).toBe('Payment confirmed'));
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('an amount that is not one is said under the field, and nothing is sent', () => {
    const client = fakeClient();
    show(CLAIM, { client });
    fireEvent.change(screen.getByTestId(id('-check-amount-input')), { target: { value: '' } });
    fireEvent.click(screen.getByTestId(id('-check-confirm')));
    expect(text(id('-check-amount-error'))).toBe('Enter an amount above zero');
    expect(client.payTableOrder).not.toHaveBeenCalled();
  });

  it('Not received opens Reject with its reason filled in', async () => {
    const client = fakeClient({ rejectTableOrder: async () => order({ status: 'REJECTED' }) });
    const { onChanged } = show(CLAIM, { client });
    fireEvent.click(screen.getByTestId(id('-check-not-received')));
    expect(screen.getByTestId(id('-reject-title')).textContent).toBe('Reject order #12');
    const reason = screen.getByTestId(id('-reject-reason-input')) as HTMLInputElement;
    expect(reason.value).toBe('Payment not received');
    fireEvent.click(screen.getByTestId(id('-reject-save')));
    await waitFor(() =>
      expect(client.rejectTableOrder).toHaveBeenCalledWith('o1', 'Payment not received'),
    );
    await waitFor(() => expect(text(id('-said-0'))).toBe('Order rejected'));
    expect(onChanged).toHaveBeenCalled();
  });
});

describe('PhoneOrderBlock: Add payment', () => {
  it('a single payment starts with what is due; cash handed over gets the server’s change', async () => {
    const client = fakeClient({
      payTableOrder: async () => order(PAID),
      cafeCashChange: async () => ({ changeReturned: 140 }),
    });
    const { onChanged } = show(ORDER, { client });
    fireEvent.click(screen.getByTestId(id('-pay')));
    expect(text(id('-pay-due'))).toBe('Collect ₹ 360.00');
    expect((screen.getByTestId(id('-pay-amount-input')) as HTMLInputElement).value).toBe('360');
    fireEvent.change(screen.getByTestId(id('-pay-handed-input')), { target: { value: '500' } });
    await waitFor(() => expect(text(id('-pay-change'))).toBe('Amount refund ₹ 140.00'));
    expect(client.cafeCashChange).toHaveBeenCalledWith(360, 500);
    fireEvent.click(screen.getByTestId(id('-pay-save')));
    await waitFor(() =>
      expect(client.payTableOrder).toHaveBeenCalledWith('o1', {
        legs: [{ mode: 'CASH', amount: 360 }],
        cashReceived: 500,
      }),
    );
    await waitFor(() => expect(text(id('-said-0'))).toBe('Payment saved'));
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(id('-pay-save'))).toBeNull();
  });

  it('a split is cash plus one other way, both typed', async () => {
    const client = fakeClient({ payTableOrder: async () => order(PAID) });
    show(ORDER, { client });
    fireEvent.click(screen.getByTestId(id('-pay')));
    fireEvent.click(screen.getByTestId(id('-pay-how-SPLIT')));
    fireEvent.click(screen.getByTestId(id('-pay-save')));
    expect(text(id('-pay-cash-error'))).toBe('Enter an amount above zero');
    expect(text(id('-pay-other-error'))).toBe('Enter an amount above zero');
    expect(client.payTableOrder).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId(id('-pay-cash-input')), { target: { value: '200' } });
    fireEvent.click(screen.getByTestId(id('-pay-other-mode-CARD')));
    fireEvent.change(screen.getByTestId(id('-pay-other-input')), { target: { value: '160' } });
    fireEvent.click(screen.getByTestId(id('-pay-save')));
    await waitFor(() =>
      expect(client.payTableOrder).toHaveBeenCalledWith('o1', {
        legs: [
          { mode: 'CASH', amount: 200 },
          { mode: 'CARD', amount: 160 },
        ],
      }),
    );
  });

  it('the server’s refusal is shown word for word and the sheet stays', async () => {
    const refusal = new ServerRefusal(
      400,
      'Cash is more than what is due (360.00). Enter what the customer handed over in Customer paid.',
    );
    const client = fakeClient({
      payTableOrder: async () => {
        throw refusal;
      },
      cafeCashChange: async () => {
        throw new ServerRefusal(400, 'Customer paid is less than the cash due');
      },
    });
    const { onChanged } = show(ORDER, { client });
    fireEvent.click(screen.getByTestId(id('-pay')));
    fireEvent.change(screen.getByTestId(id('-pay-amount-input')), { target: { value: '500' } });
    fireEvent.change(screen.getByTestId(id('-pay-handed-input')), { target: { value: '100' } });
    await waitFor(() =>
      expect(text(id('-pay-handed-error'))).toBe('Customer paid is less than the cash due'),
    );
    fireEvent.click(screen.getByTestId(id('-pay-save')));
    await waitFor(() => expect(text(id('-pay-error'))).toContain('Cash is more than what is due'));
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('UPI takes no handed-over cash', () => {
    show(ORDER);
    fireEvent.click(screen.getByTestId(id('-pay')));
    fireEvent.click(screen.getByTestId(id('-pay-how-UPI')));
    expect(screen.queryByTestId(id('-pay-handed-input'))).toBeNull();
  });
});

describe('PhoneOrderBlock: edit, reject, hand back, move', () => {
  it('Edit: steppers, 0 removes; the notes go back as they were; the new total is shown', async () => {
    const client = fakeClient({
      editTableOrder: async () => order({ amount: 330, balance: 330 }),
    });
    const { onChanged } = show(ORDER, { client });
    fireEvent.click(screen.getByTestId(id('-edit')));
    expect(screen.getByTestId(id('-edit-title')).textContent).toBe('Edit order #12');
    fireEvent.click(screen.getByTestId(id('-edit-qty-0-minus')));
    fireEvent.click(screen.getByTestId(id('-edit-qty-1-minus')));
    expect(screen.getByTestId(id('-edit-removed-1')).textContent).toBe('Will be removed');
    fireEvent.click(screen.getByTestId(id('-edit-save')));
    await waitFor(() =>
      expect(client.editTableOrder).toHaveBeenCalledWith('o1', [
        { sellableRef: 'menu:chai', quantity: 1, note: 'less sugar' },
      ]),
    );
    await waitFor(() =>
      expect(text(id('-said-0'))).toBe('Order updated · Collect ₹ 330.00 · total ₹ 330.00'),
    );
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('Edit: removing every item asks to reject instead', () => {
    const client = fakeClient();
    show(order({ lines: [ORDER.lines[1]!] }), { client });
    fireEvent.click(screen.getByTestId(id('-edit')));
    fireEvent.click(screen.getByTestId(id('-edit-qty-0-minus')));
    fireEvent.click(screen.getByTestId(id('-edit-save')));
    expect(text(id('-edit-none'))).toBe('Reject the order instead of removing every item.');
    expect(client.editTableOrder).not.toHaveBeenCalled();
  });

  it('Reject from More: an optional reason, and a warning when money was paid', async () => {
    const client = fakeClient({ rejectTableOrder: async () => order({ status: 'REJECTED' }) });
    show(order(PAID), { client });
    fireEvent.click(screen.getByTestId(id('-more')));
    fireEvent.click(screen.getByTestId(id('-more-sheet-option-reject')));
    expect(text(id('-reject-paid'))).toBe(
      '₹ 360.00 was paid. Hand it back from the order afterwards.',
    );
    fireEvent.change(screen.getByTestId(id('-reject-reason-input')), {
      target: { value: ' Guest left ' },
    });
    fireEvent.click(screen.getByTestId(id('-reject-save')));
    await waitFor(() => expect(client.rejectTableOrder).toHaveBeenCalledWith('o1', 'Guest left'));
  });

  it('Hand back money starts at what the shop owes', async () => {
    const client = fakeClient({ refundTableOrder: async () => order({}) });
    const { onChanged } = show(order({ paid: 400, balance: -40 }), { client });
    expect(text(id('-bill'))).toBe('Bill: Return ₹ 40.00 · total ₹ 360.00');
    fireEvent.click(screen.getByTestId(id('-refund')));
    expect((screen.getByTestId(id('-refund-amount-input')) as HTMLInputElement).value).toBe('40');
    fireEvent.click(screen.getByTestId(id('-refund-mode-UPI')));
    fireEvent.click(screen.getByTestId(id('-refund-save')));
    await waitFor(() =>
      expect(client.refundTableOrder).toHaveBeenCalledWith('o1', { mode: 'UPI', amount: 40 }),
    );
    await waitFor(() => expect(text(id('-said-0'))).toBe('Refund saved'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('Hand back money from More when nothing is owed; a refusal stays in the sheet', async () => {
    const client = fakeClient({
      refundTableOrder: async () => {
        throw new ServerRefusal(400, "Can't hand back more than was paid");
      },
    });
    show(order(PAID), { client });
    fireEvent.click(screen.getByTestId(id('-more')));
    fireEvent.click(screen.getByTestId(id('-more-sheet-option-refund')));
    fireEvent.click(screen.getByTestId(id('-refund-save')));
    expect(text(id('-refund-amount-error'))).toBe('Enter an amount above zero');
    fireEvent.change(screen.getByTestId(id('-refund-amount-input')), { target: { value: '999' } });
    fireEvent.click(screen.getByTestId(id('-refund-save')));
    await waitFor(() =>
      expect(text(id('-refund-error'))).toBe("Can't hand back more than was paid"),
    );
  });

  it('Move to another guest lists the others at the table', async () => {
    const client = fakeClient({ moveTableOrder: async () => order({ groupId: 'g2' }) });
    const { onChanged } = show(ORDER, {
      client,
      others: [{ groupId: 'g2', label: 'Arjun · 98450 00111' }],
    });
    fireEvent.click(screen.getByTestId(id('-more')));
    fireEvent.click(screen.getByTestId(id('-more-sheet-option-move')));
    expect(screen.getByTestId(id('-move-sheet-title')).textContent).toBe('Move order #12');
    fireEvent.click(screen.getByTestId(id('-move-sheet-option-g2')));
    await waitFor(() => expect(client.moveTableOrder).toHaveBeenCalledWith('o1', 'g2'));
    await waitFor(() => expect(text(id('-said-0'))).toBe('Order moved'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('no other guest: no Move', () => {
    show(ORDER);
    fireEvent.click(screen.getByTestId(id('-more')));
    expect(screen.queryByTestId(id('-more-sheet-option-move'))).toBeNull();
  });
});

describe('PhoneOrderBlock: the kitchen and its paper', () => {
  it('Accept & KOT sends, then shares the tickets as ONE PDF (the server decides the stamp)', async () => {
    const client = fakeClient({
      sendTableOrderToKitchen: async () => ({
        order: SENT,
        tickets: [TICKET],
        purchaseId: 'p1',
        billError: null,
      }),
    });
    const { onChanged, services } = show(ORDER, { client });
    fireEvent.click(screen.getByTestId(id('-kot')));
    await waitFor(() => expect(text(id('-said-0'))).toBe('T5 sent to kitchen'));
    expect(client.sendTableOrderToKitchen).toHaveBeenCalledWith('o1');
    expect(client.tableOrderPrintPdf).toHaveBeenCalledWith('o1', { bill: true });
    expect(services.invoices.sharePdf).toHaveBeenCalledWith(
      {
        url: 'https://api.test/cafe/table-orders/o1/print?bill=true',
        headers: {},
        method: 'POST',
      },
      'Order-12.pdf',
    );
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('no ticket and no bill of its own: nothing to share', async () => {
    const client = fakeClient({
      sendTableOrderToKitchen: async () => ({
        order: SENT,
        tickets: [],
        purchaseId: 'p1',
        billError: null,
      }),
    });
    const { services } = show(ORDER, { client });
    fireEvent.click(screen.getByTestId(id('-kot')));
    await waitFor(() => expect(text(id('-said-0'))).toBe('T5 sent to kitchen'));
    expect(services.invoices.sharePdf).not.toHaveBeenCalled();
  });

  it('the ticket went out but the bill was not made: both are said', async () => {
    const client = fakeClient({
      sendTableOrderToKitchen: async () => ({
        order: SENT,
        tickets: [TICKET],
        purchaseId: 'p1',
        billError: 'The shop has no GST number.',
      }),
    });
    show(order(PAID), { client });
    fireEvent.click(screen.getByTestId(id('-kot')));
    await waitFor(() => expect(text(id('-said-0'))).toBe('T5 sent to kitchen'));
    expect(text(id('-said-1'))).toBe('Order #12: bill not made. The shop has no GST number.');
  });

  it('a retry of a failed bill stamps the ticket that went out the first time', async () => {
    const client = fakeClient({
      sendTableOrderToKitchen: async () => ({
        order: SENT,
        tickets: [TICKET],
        purchaseId: 'p1',
        billError: null,
      }),
    });
    show(order({ ...PAID, status: 'SENT', kotPending: true, purchaseId: 'p1' }), { client });
    fireEvent.click(screen.getByTestId(id('-kot')));
    await waitFor(() =>
      expect(client.tableOrderPrintPdf).toHaveBeenCalledWith('o1', { bill: true, reprint: true }),
    );
  });

  it('paper that could not be fetched: "Share ticket again" asks for it unstamped', async () => {
    const client = fakeClient({
      sendTableOrderToKitchen: async () => ({
        order: SENT,
        tickets: [TICKET],
        purchaseId: 'p1',
        billError: null,
      }),
    });
    const sharePdf = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(undefined);
    const onChanged = vi.fn();
    const host = hostOf(ORDER, (o) => <PhoneOrderBlock order={o} onChanged={onChanged} />);
    renderScreen(host.ui, {
      client,
      bill: false,
      services: {
        invoices: { share: vi.fn(), shareFile: vi.fn(), sharePdf, clear: vi.fn() },
      },
    });
    fireEvent.click(screen.getByTestId(id('-kot')));
    await waitFor(() =>
      expect(text(id('-said-0'))).toContain(
        'Order #12 is with the kitchen, but its ticket was not shared.',
      ),
    );
    expect(unsharedPaper.get('o1')).toEqual({ bill: true, reprint: false });
    // The parent read again: the order is with the kitchen now.
    host.set(SENT);
    expect(screen.getByTestId(id('-print')).textContent).toBe('Share ticket again');
    // No stamped reprint is offered yet: the kitchen has no first copy.
    expect(screen.queryByTestId(id('-more'))).toBeNull();
    fireEvent.click(screen.getByTestId(id('-print')));
    await waitFor(() =>
      expect(client.tableOrderPrintPdf).toHaveBeenLastCalledWith('o1', {
        bill: true,
        reprint: false,
      }),
    );
    await waitFor(() => expect(screen.queryByTestId(id('-print'))).toBeNull());
    expect(unsharedPaper.get('o1')).toBeUndefined();
  });

  it('a refused send says why and shares nothing', async () => {
    const client = fakeClient({
      sendTableOrderToKitchen: async () => {
        throw new ServerRefusal(400, 'Hand back 40.00 to the guest first.');
      },
    });
    const { services, onChanged } = show(ORDER, { client });
    fireEvent.click(screen.getByTestId(id('-kot')));
    await waitFor(() => expect(text(id('-said-0'))).toBe('Hand back 40.00 to the guest first.'));
    expect(services.invoices.sharePdf).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('Served, and Not served yet from More', async () => {
    const client = fakeClient({ setTableOrderServed: async () => SENT });
    const first = show(SENT, { client });
    fireEvent.click(screen.getByTestId(id('-delivered')));
    await waitFor(() => expect(client.setTableOrderServed).toHaveBeenCalledWith('o1', true));
    await waitFor(() => expect(text(id('-said-0'))).toBe('T5 served'));
    expect(first.onChanged).toHaveBeenCalledTimes(1);
    first.unmount();
    show(order({ ...SENT, deliveredAt: '2026-12-31T14:00:00Z' }), { client });
    fireEvent.click(screen.getByTestId(id('-more')));
    fireEvent.click(screen.getByTestId(id('-more-sheet-option-undo')));
    await waitFor(() => expect(client.setTableOrderServed).toHaveBeenLastCalledWith('o1', false));
    await waitFor(() => expect(text(id('-said-0'))).toBe('T5: food is in the kitchen again'));
  });

  it('Reprint KOT asks for the stamped tickets without the bill', async () => {
    const client = fakeClient();
    const { services } = show(SENT, { client });
    fireEvent.click(screen.getByTestId(id('-more')));
    fireEvent.click(screen.getByTestId(id('-more-sheet-option-reprintKot')));
    await waitFor(() =>
      expect(client.tableOrderPrintPdf).toHaveBeenCalledWith('o1', { bill: false, reprint: true }),
    );
    await waitFor(() => expect(services.invoices.sharePdf).toHaveBeenCalledTimes(1));
  });

  it('Reprint bill shares the bill’s invoice PDF', async () => {
    const client = fakeClient({
      invoiceSettings: async () => ({ defaultPrinterType: 'THERMAL_3INCH' }),
    });
    const { services } = show(
      order({ ...PAID, status: 'SENT', purchaseId: 'p1', billed: true, invoiceNo: 'INV-77' }),
      { client },
    );
    fireEvent.click(screen.getByTestId(id('-more')));
    fireEvent.click(screen.getByTestId(id('-more-sheet-option-reprintBill')));
    await waitFor(() =>
      expect(services.invoices.share).toHaveBeenCalledWith(
        expect.objectContaining({ url: 'https://api.test/invoices/p1/pdf' }),
        'INV-77',
        'Invoice',
      ),
    );
  });

  it('a download refused with 401 ends the session instead of showing an error', async () => {
    const client = fakeClient();
    const sharePdf = vi.fn(async () => {
      throw new Error('Unable to download file: response has status 401');
    });
    const view = renderScreen(<PhoneOrderBlock order={SENT} onChanged={vi.fn()} />, {
      client,
      bill: false,
      services: {
        invoices: { share: vi.fn(), shareFile: vi.fn(), sharePdf, clear: vi.fn() },
      },
    });
    fireEvent.click(screen.getByTestId(id('-more')));
    fireEvent.click(screen.getByTestId(id('-more-sheet-option-reprintKot')));
    await waitFor(() => expect(view.session.sessionEnded).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.queryByTestId(id('-said-0'))).toBeNull();
  });
});
