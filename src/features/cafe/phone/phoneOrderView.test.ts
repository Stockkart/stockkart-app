import { describe, expect, it } from 'vitest';

import type { CafeTableOrder } from '../../../api/cafeContracts';
import {
  badgesOf,
  balanceText,
  billLine,
  buttonsOf,
  cashLeg,
  claimText,
  confirmRequest,
  dueText,
  editedLines,
  editedText,
  handBackText,
  headText,
  hintsOf,
  lineLabel,
  lineText,
  owesMoneyBack,
  paidHowText,
  paperAfterFailure,
  paperAfterSend,
  paymentRequest,
  stateNeedsCashier,
  stateOf,
  stateWord,
  stepQuantity,
  tableWord,
  type PaymentForm,
} from './phoneOrderView';

/** Money and dates carry no-break spaces; the tests read them as plain ones. */
const plain = (text: string) => text.replace(/\u00a0/g, ' ');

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
      extras: [
        { name: 'Thin crust', price: 0 },
        { name: 'Paneer', price: 40 },
      ],
    },
  ],
  amount: 360,
  paid: 0,
  balance: 360,
  createdAt: '2026-12-31T13:51:00Z',
  holdState: 'none',
};
const order = (over: Partial<CafeTableOrder>): CafeTableOrder => ({ ...ORDER, ...over });
const PAID = {
  paid: 360,
  balance: 0,
  paidBreakdown: [{ mode: 'UPI', amount: 360 }],
  lastPaidAt: '2026-12-31T05:00:00Z',
};
const actions = (o: CafeTableOrder, context = {}) => {
  const b = buttonsOf(o, context);
  return {
    short: b.short,
    buttons: b.buttons.map((x) => x.action),
    more: b.more.map((x) => x.action),
  };
};

describe('the state word', () => {
  it.each([
    [{ status: 'REJECTED' }, 'rejected', 'Rejected'],
    [{ status: 'SENT', kotPending: true }, 'unfinished', 'Sending did not finish'],
    [{ status: 'SENT', deliveredAt: '2026-12-31T14:00:00Z' }, 'served', 'Served'],
    [{ status: 'SENT' }, 'inKitchen', 'In kitchen'],
    [{ status: 'CUSTOMER_SAYS_PAID' }, 'checkPayment', 'Check payment'],
    [{ status: 'AWAITING_PAYMENT' }, 'notPaid', 'Not paid yet'],
    [{ status: 'READY' }, 'waiting', 'Waiting for you'],
  ] as const)('%j → %s', (over, state, word) => {
    expect(stateOf(order(over))).toBe(state);
    expect(stateWord(order(over))).toBe(word);
  });

  it('asks for the cashier until the order is with the kitchen', () => {
    expect(stateNeedsCashier(order({}))).toBe(true);
    expect(stateNeedsCashier(order({ status: 'SENT', kotPending: true }))).toBe(true);
    expect(stateNeedsCashier(order({ status: 'SENT' }))).toBe(false);
    expect(stateNeedsCashier(order({ status: 'REJECTED' }))).toBe(false);
  });

  it('the head carries the number and the time in India', () => {
    expect(plain(headText(ORDER))).toBe('Phone order #12 · 7:21 pm');
    expect(headText(order({ createdAt: null }))).toBe('Phone order #12');
  });
});

describe('badges and lines', () => {
  it('take away, a known customer and the stock hold', () => {
    const o = order({
      orderType: 'TAKE_AWAY',
      existingCustomerId: 'c1',
      existingCustomerName: 'Meena Iyer',
      holdState: 'live',
    });
    expect(badgesOf(o).map((b) => b.label)).toEqual([
      'Take away',
      'Existing customer: Meena Iyer',
      'Stock held',
    ]);
    expect(
      badgesOf(order({ existingCustomerId: 'c1', holdState: 'expired' })).map((b) => b.label),
    ).toEqual(['Existing customer', 'Stock hold ended']);
    expect(badgesOf(ORDER)).toEqual([]);
  });

  it('the hold badge goes once the order is sent or rejected', () => {
    expect(badgesOf(order({ status: 'SENT', holdState: 'live' }))).toEqual([]);
    expect(badgesOf(order({ status: 'REJECTED', holdState: 'expired' }))).toEqual([]);
  });

  it('a line reads quantity, name and its note; extras tell two lines apart', () => {
    expect(lineText(ORDER.lines[0]!)).toBe('2 × Masala Chai (less sugar)');
    expect(lineText(ORDER.lines[1]!)).toBe('1 × Pizza');
    expect(lineLabel(ORDER.lines[1]!)).toBe('Pizza (Thin crust, Paneer)');
    expect(lineLabel(ORDER.lines[0]!)).toBe('Masala Chai');
  });
});

describe('the Bill line', () => {
  it('nothing paid: what to collect and the total', () => {
    const line = billLine(ORDER);
    expect(plain(line.text)).toBe('Collect ₹ 360.00 · total ₹ 360.00');
    expect(line.tone).toBe('plain');
    expect(line.paidHow).toBe('');
  });

  it('a claim: the guest says paid, with the time', () => {
    const o = order({ status: 'CUSTOMER_SAYS_PAID', paidClaimedAt: '2026-12-31T05:00:00Z' });
    expect(plain(billLine(o).text)).toBe('Guest says paid at 10:30 am, check it');
    expect(billLine(o).tone).toBe('needs');
    expect(claimText({ paidClaimedAt: null })).toBe('Guest says paid, check it');
  });

  it('paid in full: how and when', () => {
    const line = billLine(order(PAID));
    expect(plain(line.text)).toBe('Paid ✓ ₹ 360 · UPI · 10:30 am');
    expect(line.tone).toBe('paid');
    expect(line.paidHow).toBe('');
  });

  it('two modes are named with their amounts', () => {
    const text = paidHowText({
      paid: 350,
      paidBreakdown: [
        { mode: 'CASH', amount: 200 },
        { mode: 'UPI', amount: 150 },
      ],
      lastPaidAt: '2026-12-31T05:00:00Z',
    });
    expect(plain(text)).toBe('Paid ✓ Cash ₹ 200 · UPI ₹ 150 · 10:30 am');
    expect(paidHowText({ paid: 0, paidBreakdown: [] })).toBe('');
  });

  it('part paid: collect the rest, with how it was paid underneath', () => {
    const line = billLine(
      order({ paid: 100, balance: 260, paidBreakdown: [{ mode: 'CASH', amount: 100 }] }),
    );
    expect(plain(line.text)).toBe('Collect ₹ 260.00 · total ₹ 360.00');
    expect(plain(line.paidHow)).toBe('Paid ✓ ₹ 100 · Cash');
  });

  it('overpaid: return the difference; billed with money still due says Billed', () => {
    expect(plain(balanceText({ balance: -40 }))).toBe('Return ₹ 40.00');
    expect(balanceText({ balance: 0 })).toBe('Settled');
    expect(billLine(order({ billed: true, balance: 20 })).text).toBe('Billed');
  });

  it('the small lines: voucher, reason, sold out, an unfinished send, the two hints', () => {
    const ids = (o: CafeTableOrder) => hintsOf(o).map((h) => h.id);
    expect(ids(ORDER)).toEqual([]);
    expect(plain(hintsOf(order({ voucherCode: 'TEN', voucherDiscount: 36 }))[0]!.text)).toBe(
      'Voucher TEN: ₹ 36.00 off',
    );
    expect(
      hintsOf(order({ status: 'REJECTED', rejectReason: 'Payment not received' }))[0]!.text,
    ).toBe('Reason: Payment not received');
    const soldOut = hintsOf(order({ ...PAID, soldOut: true }));
    expect(plain(soldOut[0]!.text)).toBe(
      'Sold out after payment. Refund ₹ 360.00 or reject the order.',
    );
    expect(soldOut[0]!.warning).toBe(true);
    expect(ids(order({ status: 'REJECTED', soldOut: true }))).toEqual([]);
    expect(hintsOf(order({ status: 'SENT', kotPending: true }))[0]!.text).toBe(
      'The kitchen ticket did not finish. Retry the KOT, or reject the order.',
    );
    expect(hintsOf(order({ ...PAID, status: 'SENT', kotPending: true }))[0]!.text).toBe(
      'Bill not made. Retry, or reject the order.',
    );
    expect(hintsOf(order(PAID)).map((h) => h.text)).toEqual([
      'Paid in full: sending also prints the bill.',
    ]);
    expect(hintsOf(order({ status: 'AWAITING_PAYMENT' })).map((h) => h.text)).toEqual([
      'Pay first: take the payment, then send it to the kitchen.',
    ]);
  });
});

describe('the buttons, as the desktop shows them', () => {
  it('ready: Accept & KOT, Add payment, Edit; More has Reject', () => {
    expect(actions(ORDER)).toEqual({
      short: false,
      buttons: ['kot', 'pay', 'edit'],
      more: ['reject'],
    });
    const b = buttonsOf(ORDER);
    expect(b.buttons.map((x) => [x.label, x.solid])).toEqual([
      ['Accept & KOT', true],
      ['Add payment', false],
      ['Edit', false],
    ]);
  });

  it('awaiting payment: no KOT, Add payment is the solid one', () => {
    const b = buttonsOf(order({ status: 'AWAITING_PAYMENT' }));
    expect(b.buttons.map((x) => [x.action, x.solid])).toEqual([
      ['pay', true],
      ['edit', false],
    ]);
  });

  it('a claim: only Edit beside the check; More has Reject', () => {
    expect(actions(order({ status: 'CUSTOMER_SAYS_PAID' }))).toEqual({
      short: false,
      buttons: ['edit'],
      more: ['reject'],
    });
  });

  it('Move shows when another guest sits at the table', () => {
    expect(actions(ORDER, { canMove: true }).more).toEqual(['move', 'reject']);
    expect(actions(order({ status: 'SENT' }), { canMove: true }).more).toEqual(['reprintKot']);
  });

  it('paid but not owing: Hand back money sits in More; owing it is a button', () => {
    expect(actions(order(PAID)).more).toEqual(['refund', 'reject']);
    const owing = order({ paid: 400, balance: -40 });
    expect(actions(owing).buttons).toEqual(['kot', 'pay', 'edit', 'refund']);
    expect(actions(owing).more).toEqual(['reject']);
    expect(actions(order({ ...PAID, status: 'REJECTED' }))).toEqual({
      short: false,
      buttons: ['refund'],
      more: [],
    });
  });

  it('an unfinished send: KOT again; a failed bill keeps the money until it is rejected', () => {
    const stalled = order({ status: 'SENT', kotPending: true });
    expect(buttonsOf(stalled).buttons[0]).toMatchObject({ action: 'kot', label: 'KOT again' });
    expect(actions(stalled)).toEqual({
      short: false,
      buttons: ['kot', 'pay', 'edit'],
      more: ['reject'],
    });
    expect(actions(order({ ...PAID, status: 'SENT', kotPending: true })).more).toEqual(['reject']);
  });

  it('in the kitchen: Served; More has Reprint KOT, and Reprint bill once billed', () => {
    expect(actions(order({ status: 'SENT' }))).toEqual({
      short: false,
      buttons: ['delivered'],
      more: ['reprintKot'],
    });
    const billed = order({ ...PAID, status: 'SENT', billed: true, purchaseId: 'p1' });
    expect(actions(billed).more).toEqual(['reprintKot', 'reprintBill']);
    expect(actions(order({ ...PAID, status: 'SENT' })).more).toEqual(['refund', 'reprintKot']);
  });

  it('served: Not served yet in More', () => {
    const served = order({ status: 'SENT', deliveredAt: '2026-12-31T14:00:00Z' });
    expect(actions(served)).toEqual({ short: false, buttons: [], more: ['reprintKot', 'undo'] });
  });

  it('paper that did not get shared: Share ticket again, and no stamped reprint yet', () => {
    expect(actions(order({ status: 'SENT' }), { printPending: true })).toEqual({
      short: false,
      buttons: ['delivered', 'print'],
      more: [],
    });
    expect(buttonsOf(order({ status: 'SENT' }), { printPending: true }).buttons[1]!.label).toBe(
      'Share ticket again',
    );
  });

  it('on the shared bill and sent: one short line with its More', () => {
    const served = order({ status: 'SENT', deliveredAt: '2026-12-31T14:00:00Z' });
    expect(actions(served, { onSharedBill: true })).toEqual({
      short: true,
      buttons: [],
      more: ['reprintKot'],
    });
    expect(actions(order({ status: 'SENT' }), { onSharedBill: true, printPending: true })).toEqual({
      short: true,
      buttons: ['print'],
      more: [],
    });
    expect(actions(ORDER, { onSharedBill: true }).short).toBe(false);
  });
});

describe('paper after a send', () => {
  const tickets = [{}];
  it('a first send prints the tickets and lets the server decide the stamp', () => {
    expect(paperAfterSend(ORDER, { tickets }, undefined)).toEqual({ bill: true });
  });

  it('nothing to print: no ticket and no bill of its own', () => {
    expect(paperAfterSend(ORDER, { tickets: [] }, undefined)).toBeNull();
    expect(
      paperAfterSend(order(PAID), { tickets: [], billError: 'No GST number' }, undefined),
    ).toBeNull();
    expect(paperAfterSend(order(PAID), { tickets: [] }, undefined)).toEqual({ bill: true });
  });

  it('a retry of a failed bill stamps the ticket that went out the first time', () => {
    const retry = order({ ...PAID, status: 'SENT', kotPending: true, purchaseId: 'p1' });
    expect(paperAfterSend(retry, { tickets }, undefined)).toEqual({ bill: true, reprint: true });
  });

  it('unless the first share gave the kitchen nothing', () => {
    const retry = order({ ...PAID, status: 'SENT', kotPending: true, purchaseId: 'p1' });
    expect(paperAfterSend(retry, { tickets }, { bill: true, reprint: false })).toEqual({
      bill: true,
      reprint: false,
    });
    expect(paperAfterFailure({ bill: true })).toEqual({ bill: true, reprint: false });
    expect(paperAfterFailure({ bill: false, reprint: true })).toEqual({
      bill: false,
      reprint: true,
    });
  });
});

describe('the sheets', () => {
  const form = (over: Partial<PaymentForm>): PaymentForm => ({
    how: 'CASH',
    amount: '',
    cash: '',
    otherMode: 'UPI',
    other: '',
    handed: '',
    ...over,
  });

  it('amount fields start with what is due or owed', () => {
    expect(dueText({ balance: 360 })).toBe('360');
    expect(dueText({ balance: 12.5 })).toBe('12.5');
    expect(dueText({ balance: -40 })).toBe('');
    expect(handBackText({ balance: -40, paid: 400, status: 'READY' })).toBe('40');
    expect(handBackText({ balance: 0, paid: 360, status: 'REJECTED' })).toBe('360');
    expect(handBackText({ balance: 0, paid: 360, status: 'READY', soldOut: true })).toBe('360');
    expect(handBackText({ balance: 0, paid: 360, status: 'READY' })).toBe('');
    expect(owesMoneyBack({ balance: 0, paid: 360, status: 'READY' })).toBe(false);
  });

  it('one leg', () => {
    expect(paymentRequest(form({ how: 'UPI', amount: '360' }))).toEqual({
      request: { legs: [{ mode: 'UPI', amount: 360 }] },
    });
  });

  it('cash with what the guest handed over', () => {
    expect(paymentRequest(form({ amount: '360', handed: '500' }))).toEqual({
      request: { legs: [{ mode: 'CASH', amount: 360 }], cashReceived: 500 },
    });
    expect(cashLeg(form({ amount: '360' }))).toBe(360);
    expect(cashLeg(form({ how: 'UPI', amount: '360' }))).toBeNull();
  });

  it('a split is cash plus ONE other mode', () => {
    expect(
      paymentRequest(
        form({ how: 'SPLIT', cash: '200', otherMode: 'CARD', other: '160', handed: '500' }),
      ),
    ).toEqual({
      request: {
        legs: [
          { mode: 'CASH', amount: 200 },
          { mode: 'CARD', amount: 160 },
        ],
        cashReceived: 500,
      },
    });
    expect(cashLeg(form({ how: 'SPLIT', cash: '200' }))).toBe(200);
  });

  it('what is missing is said per field', () => {
    expect(paymentRequest(form({ how: 'SPLIT', cash: '200' }))).toEqual({
      problems: { other: 'Enter an amount above zero' },
    });
    expect(paymentRequest(form({ how: 'SPLIT', other: '0' }))).toEqual({
      problems: { cash: 'Enter an amount above zero', other: 'Enter an amount above zero' },
    });
    expect(paymentRequest(form({ amount: '12.345' }))).toEqual({
      problems: { amount: 'Enter an amount above zero' },
    });
    expect(paymentRequest(form({ amount: '360', handed: 'abc' }))).toEqual({
      problems: { handed: 'Enter the amount as a number, like 1500' },
    });
  });

  it('handed-over cash is never sent beside a payment without cash', () => {
    expect(paymentRequest(form({ how: 'UPI', amount: '360', handed: '500' }))).toEqual({
      request: { legs: [{ mode: 'UPI', amount: 360 }] },
    });
  });

  it('Check payment confirms one leg', () => {
    expect(confirmRequest('UPI', '350')).toEqual({ legs: [{ mode: 'UPI', amount: 350 }] });
    expect(confirmRequest('UPI', '')).toBeNull();
    expect(confirmRequest('CASH', '0')).toBeNull();
  });

  it('steppers stay between 0 and the server limit of 20', () => {
    expect(stepQuantity(0, -1)).toBe(0);
    expect(stepQuantity(1, -1)).toBe(0);
    expect(stepQuantity(20, 1)).toBe(20);
    expect(stepQuantity(2, 1)).toBe(3);
  });

  it('an edit sends every line left, with its note as it was', () => {
    expect(editedLines(ORDER, [1, 1])).toEqual([
      { sellableRef: 'menu:chai', quantity: 1, note: 'less sugar' },
      { sellableRef: 'menu:pizza@full', quantity: 1, note: null },
    ]);
    expect(editedLines(ORDER, [0, 3])).toEqual([
      { sellableRef: 'menu:pizza@full', quantity: 3, note: null },
    ]);
    expect(editedLines(ORDER, [0, 0])).toBeNull();
  });

  it('after an edit the new total and what to collect are the server’s', () => {
    expect(plain(editedText(order({ amount: 330, balance: 330 })))).toBe(
      'Order updated · Collect ₹ 330.00 · total ₹ 330.00',
    );
    expect(plain(editedText(order({ amount: 300, paid: 360, balance: -60 })))).toBe(
      'Order updated · Return ₹ 60.00 · total ₹ 300.00',
    );
  });

  it('messages name the table, or the order without one', () => {
    expect(tableWord(ORDER)).toBe('T5');
    expect(tableWord({ tableName: null, orderNo: 12 })).toBe('Order #12');
  });
});
