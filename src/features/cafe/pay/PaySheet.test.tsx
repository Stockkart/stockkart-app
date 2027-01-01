/** The cafe pay sheet's flows, through the screen harness (web `PaySheet.test.tsx`). */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { CartLine } from '../../../api/contracts';
import type { CafeBill } from '../../../api/cafeContracts';
import { NotReachable, ServerRefusal } from '../../../api/transport';
import { fakeClient, renderScreen, SHOP, USER } from '../../../../test-support/screen-harness';
import { memoryDraftStorage } from '../../stock/draftStore';
import { PaySheet, type PayTarget } from './PaySheet';

const CAFE = { phase: 'ready' as const, user: USER, shop: { ...SHOP, verticalId: 'cafe' } };
const text = (el: HTMLElement) => (el.textContent ?? '').replace(/\u00a0/g, ' ');

const line = (over: Partial<CartLine> = {}): CartLine => ({
  sellableRef: 'menu:dosa',
  sellMode: 'menu',
  name: 'Masala Dosa',
  quantity: 2,
  baseQuantity: 2,
  kotSentQuantity: 2,
  maximumRetailPrice: null,
  priceToRetail: 430,
  totalAmount: 819.04,
  cgst: '2.5',
  sgst: '2.5',
  ...over,
});
const bill = (over: Partial<CafeBill> = {}): CafeBill => ({
  purchaseId: 'p1',
  items: [line()],
  subTotal: 819.04,
  cgstAmount: 20.48,
  sgstAmount: 20.48,
  taxTotal: 40.96,
  grandTotal: 860,
  status: 'CREATED',
  ...over,
});
const T1: PayTarget = { purchaseId: 'p1', tableName: 'T1', guest: 'Rahul' };
const KOT = {
  kotId: 'k1',
  purchaseId: 'p1',
  kotNo: 4,
  department: 'KITCHEN',
  kind: 'ISSUE',
  lines: [],
};

function setup(
  calls: Record<string, unknown>,
  options: { target?: PayTarget; shareBill?: 'on' | 'off' } = {},
) {
  const client = fakeClient({ cafeBill: async () => bill(), ...calls });
  const drafts = memoryDraftStorage();
  drafts.files.set('cafe-pref-shareBill', options.shareBill ?? 'off');
  const onPaid = vi.fn();
  const onClose = vi.fn();
  const onSplit = vi.fn();
  const r = renderScreen(
    <PaySheet target={options.target ?? T1} onPaid={onPaid} onClose={onClose} onSplit={onSplit} />,
    { client, state: CAFE, drafts },
  );
  return { ...r, drafts, onPaid, onClose, onSplit };
}

/** Waits until the remembered "Share bill" choice has been read. */
async function ready(state: 'On' | 'Off' = 'Off') {
  await waitFor(() => expect(screen.getByTestId('pay-share-bill-state').textContent).toBe(state));
}

describe('the pay sheet', () => {
  it('shows the amount once, the receipt on demand, and two tenders', async () => {
    setup({});
    expect(text(await screen.findByTestId('pay-amount'))).toBe('₹ 860');
    expect(screen.getByTestId('pay-sheet-title').textContent).toBe('Pay · T1 · Rahul');
    expect(text(screen.getByTestId('pay-summary'))).toBe('2 items · incl. ₹ 40.96 GST');
    expect(screen.queryByTestId('pay-receipt')).toBeNull();
    fireEvent.click(screen.getByTestId('pay-summary'));
    const receipt = text(screen.getByTestId('pay-receipt'));
    expect(receipt).toContain('2 × Masala Dosa');
    expect(text(screen.getByTestId('pay-row-subtotal'))).toBe('Subtotal₹ 819.04');
    expect(text(screen.getByTestId('pay-row-cgst'))).toBe('CGST 2.5%₹ 20.48');
    expect(text(screen.getByTestId('pay-row-sgst'))).toBe('SGST 2.5%₹ 20.48');
    // The total is the big amount above.
    expect(screen.queryByTestId('pay-row-total')).toBeNull();
    expect(screen.getByTestId('pay-cash').textContent).toBe('Cash');
    expect(screen.getByTestId('pay-online').textContent).toBe('OnlineUPI or card');
  });

  it('a bill partly paid from the table says To collect and lists what was paid', async () => {
    setup({ cafeBill: async () => bill({ prepaidAmount: 500, amountToCollect: 360 }) });
    expect(text(await screen.findByTestId('pay-amount'))).toBe('₹ 360');
    expect(screen.getByTestId('pay-sheet').textContent).toContain('To collect');
    fireEvent.click(screen.getByTestId('pay-summary'));
    expect(text(screen.getByTestId('pay-row-total'))).toBe('Total₹ 860.00');
    expect(text(screen.getByTestId('pay-row-prepaid'))).toBe('Paid at the table−₹ 500.00');
    expect(text(screen.getByTestId('pay-row-toCollect'))).toBe('To collect₹ 360.00');
  });

  it('Online is one tap: PENDING, then COMPLETED with the whole amount; one request per tap', async () => {
    const { client, onPaid, onClose } = setup({
      setBillStatus: async (request: { status: string }) => bill({ status: request.status }),
      tableBoard: async () => ({ multipleCustomers: true, tables: [] }),
    });
    await ready();
    const online = screen.getByTestId('pay-online');
    fireEvent.click(online);
    fireEvent.click(online);
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(true));
    expect(client.setBillStatus.mock.calls.map((c) => c[0])).toEqual([
      { purchaseId: 'p1', status: 'PENDING', paymentMethod: 'CASH' },
      {
        purchaseId: 'p1',
        status: 'COMPLETED',
        paymentMethod: 'ONLINE',
        cashAmount: 0,
        onlineAmount: 860,
        creditAmount: 0,
      },
    ]);
    expect(onPaid.mock.calls[0][0].replace(/\u00a0/g, ' ')).toBe('T1 paid ₹ 860 · Online');
  });

  it('Cash asks what was received: blank is exact, a note shows the change, short cannot be confirmed', async () => {
    const { client, onPaid } = setup({
      setBillStatus: async (request: { status: string }) => bill({ status: request.status }),
      tableBoard: async () => ({
        multipleCustomers: true,
        tables: [
          {
            id: 't1',
            name: 'T1',
            active: true,
            sessions: [
              {
                groupId: 'g1',
                purchaseId: 'p1',
                billStatus: 'COMPLETED',
                customerName: 'Rahul',
                openedAt: null,
                amountDue: 0,
                amountPaid: 0,
                waitingCount: 0,
                stalledCount: 0,
                paidOnly: false,
                paidNotServed: true,
              },
            ],
          },
        ],
      }),
    });
    await ready();
    fireEvent.click(screen.getByTestId('pay-cash'));
    expect(client.setBillStatus).not.toHaveBeenCalled();
    expect(text(screen.getByTestId('pay-change'))).toBe('Return to guest₹ 0');
    expect(text(screen.getByTestId('pay-confirm-cash'))).toBe('Confirm cash ₹ 860');
    expect(screen.getByTestId('pay-quick-900')).toBeTruthy();
    expect(screen.getByTestId('pay-quick-2000')).toBeTruthy();
    fireEvent.change(screen.getByTestId('pay-cash-received-input'), { target: { value: '800' } });
    expect(text(screen.getByTestId('pay-change'))).toBe('Short by₹ 60');
    fireEvent.click(screen.getByTestId('pay-confirm-cash'));
    expect(client.setBillStatus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('pay-quick-1000'));
    expect(text(screen.getByTestId('pay-change'))).toBe('Return to guest₹ 140');
    fireEvent.click(screen.getByTestId('pay-confirm-cash'));
    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
    expect(client.setBillStatus.mock.calls[1][0]).toMatchObject({
      status: 'COMPLETED',
      paymentMethod: 'CASH',
      cashAmount: 860,
      onlineAmount: 0,
    });
    // The board still holds the guest as paid, food not served: the message says what is left.
    expect(onPaid.mock.calls[0][0].replace(/\u00a0/g, ' ')).toBe(
      'T1 paid ₹ 860 · Cash · mark Served when the food is out · return ₹ 140',
    );
  });

  it('Send & pay: the new items go to the kitchen first, with a parked key, then the payment', async () => {
    const order: string[] = [];
    const { client, onPaid, services } = setup(
      {
        cafeBill: async () => bill({ items: [line({ kotSentQuantity: 0 })] }),
        punchKot: async () => {
          order.push('kot');
          return [KOT];
        },
        setBillStatus: async (request: { status: string }) => {
          order.push(request.status);
          return bill({ status: request.status });
        },
        tableBoard: async () => ({ multipleCustomers: true, tables: [] }),
      },
      { target: { ...T1, orderType: 'TAKE_AWAY' } },
    );
    await ready();
    expect(screen.getByTestId('pay-sends-first').textContent).toBe(
      '1 new item goes to the kitchen when you pay.',
    );
    fireEvent.click(screen.getByTestId('pay-cash'));
    expect(text(screen.getByTestId('pay-confirm-cash'))).toBe('Send & pay ₹ 860');
    fireEvent.click(screen.getByTestId('pay-confirm-cash'));
    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['kot', 'PENDING', 'COMPLETED']);
    expect(client.punchKot.mock.calls[0][0]).toBe('p1');
    expect(client.punchKot.mock.calls[0][1]).toMatch(/^[0-9a-f]{32}$/);
    expect(client.punchKot.mock.calls[0][2]).toBe('TAKE_AWAY');
    expect(onPaid.mock.calls[0][0].replace(/\u00a0/g, ' ')).toBe('T1 paid ₹ 860 · Cash · KOT sent');
    // The key was answered, so nothing stays parked.
    expect(await services.punchKeys.get('p1')).toBeNull();
  });

  it('a kitchen failure takes no payment and keeps the key for the next press', async () => {
    const { client, onPaid, services } = setup({
      cafeBill: async () => bill({ items: [line({ kotSentQuantity: 0 })] }),
      punchKot: async () => {
        throw new NotReachable('TIMEOUT');
      },
    });
    await ready();
    fireEvent.click(screen.getByTestId('pay-online'));
    expect((await screen.findByTestId('pay-error')).textContent).toContain(
      'Not sent to the kitchen, so the payment was not taken.',
    );
    expect(client.setBillStatus).not.toHaveBeenCalled();
    expect(onPaid).not.toHaveBeenCalled();
    expect(await services.punchKeys.get('p1')).not.toBeNull();
  });

  it('a bill that changed since the sheet opened goes back to CREATED and is not charged', async () => {
    const { client, onPaid } = setup({
      setBillStatus: async (request: { status: string }) =>
        bill({ status: request.status, grandTotal: 900 }),
    });
    await ready();
    fireEvent.click(screen.getByTestId('pay-online'));
    expect((await screen.findByTestId('pay-error')).textContent).toBe(
      'This bill changed. Check the new total and pay again.',
    );
    expect(client.setBillStatus.mock.calls.map((c) => c[0].status)).toEqual(['PENDING', 'CREATED']);
    expect(onPaid).not.toHaveBeenCalled();
    // The bill is read again: the new total is on screen.
    await waitFor(() => expect(client.cafeBill).toHaveBeenCalledTimes(2));
  });

  it('a payment the server refuses rolls the bill back to CREATED and says why, word for word', async () => {
    const { client, onPaid } = setup({
      setBillStatus: async (request: { status: string }) => {
        if (request.status === 'COMPLETED')
          throw new ServerRefusal(400, 'Stock ran out for Masala Dosa');
        return bill({ status: request.status });
      },
    });
    await ready();
    fireEvent.click(screen.getByTestId('pay-online'));
    expect((await screen.findByTestId('pay-error')).textContent).toBe(
      'Stock ran out for Masala Dosa',
    );
    expect(client.setBillStatus.mock.calls.map((c) => c[0].status)).toEqual([
      'PENDING',
      'COMPLETED',
      'CREATED',
    ]);
    expect(onPaid).not.toHaveBeenCalled();
    // The tenders are back: the cashier can try again.
    expect(screen.getByTestId('pay-online').getAttribute('aria-disabled')).not.toBe('true');
  });

  it('a bill already PENDING is not moved again', async () => {
    const { client, onPaid } = setup({
      cafeBill: async () => bill({ status: 'PENDING' }),
      setBillStatus: async (request: { status: string }) => bill({ status: request.status }),
      tableBoard: async () => ({ multipleCustomers: true, tables: [] }),
    });
    await ready();
    fireEvent.click(screen.getByTestId('pay-online'));
    await waitFor(() => expect(onPaid).toHaveBeenCalled());
    expect(client.setBillStatus.mock.calls.map((c) => c[0].status)).toEqual(['COMPLETED']);
  });

  it('Share bill, remembered on the phone: the paid bill is shared; a failed share offers Share again', async () => {
    let fail = true;
    const { onClose, services, drafts } = setup(
      {
        setBillStatus: async (request: { status: string }) => bill({ status: request.status }),
        tableBoard: async () => ({ multipleCustomers: true, tables: [] }),
        invoicePdf: (id: string) => ({ url: `https://api.test/invoices/${id}/pdf`, headers: {} }),
      },
      { shareBill: 'on' },
    );
    (services.invoices.share as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      if (fail) throw new Error('no share sheet');
    });
    await ready('On');
    fireEvent.click(screen.getByTestId('pay-online'));
    expect((await screen.findByTestId('pay-not-shared')).textContent).toBe('Paid. Bill not shared');
    expect(onClose).not.toHaveBeenCalled();
    fail = false;
    fireEvent.click(screen.getByTestId('pay-share-again'));
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(true));
    expect(services.invoices.share).toHaveBeenLastCalledWith(
      { url: 'https://api.test/invoices/p1/pdf', headers: {} },
      'p1',
      'Invoice',
    );
    expect(drafts.files.get('cafe-pref-shareBill')).toBe('on');
  });

  it('the Share bill switch is saved when changed', async () => {
    const { drafts } = setup({});
    await ready();
    fireEvent.click(screen.getByTestId('pay-share-bill'));
    expect(screen.getByTestId('pay-share-bill-state').textContent).toBe('On');
    await waitFor(() => expect(drafts.files.get('cafe-pref-shareBill')).toBe('on'));
  });

  it('Split / Credit moves the bill to PENDING and hands over to the Pay screen', async () => {
    const { client, onSplit } = setup({
      setBillStatus: async (request: { status: string }) => bill({ status: request.status }),
    });
    await ready();
    fireEvent.click(screen.getByTestId('pay-split'));
    await waitFor(() => expect(onSplit).toHaveBeenCalledWith('p1'));
    expect(client.setBillStatus.mock.calls.map((c) => c[0])).toEqual([
      { purchaseId: 'p1', status: 'PENDING', paymentMethod: 'CASH' },
    ]);
  });

  it('a closed bill, or nothing left to collect, cannot be paid here', async () => {
    setup({ cafeBill: async () => bill({ status: 'COMPLETED' }) });
    expect((await screen.findByTestId('pay-closed')).textContent).toBe(
      'This bill is already closed.',
    );
    expect(screen.getByTestId('pay-cash').getAttribute('aria-disabled')).toBe('true');
  });
});
