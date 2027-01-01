import { describe, expect, it } from 'vitest';

import type { CafeBoardSession, CafeBoardTable, CafeTableOrder } from '../../../api/cafeContracts';
import {
  arrivedAt,
  boardTotals,
  boardView,
  guestFilters,
  guestName,
  guestStatus,
  guestTabWord,
  hasPaidBill,
  isPaidNotServed,
  isPhoneGuest,
  itemsLabel,
  lockOf,
  looseOrders,
  moveChoices,
  openBillOf,
  openFor,
  panelGuest,
  paymentModeText,
  phoneOrdersOf,
  tableFilters,
  tableState,
  toCollectText,
  urgentGuest,
  waitingIds,
  waitingOrders,
} from './boardView';

const session = (over: Partial<CafeBoardSession> = {}): CafeBoardSession => ({
  groupId: 'g1',
  purchaseId: 'p1',
  billStatus: 'CREATED',
  customerName: 'Rahul',
  openedAt: '2026-12-29T14:12:00Z',
  amountDue: 924,
  amountPaid: 0,
  waitingCount: 0,
  stalledCount: 0,
  paidOnly: false,
  ...over,
});
const table = (...sessions: CafeBoardSession[]): CafeBoardTable => ({
  id: 't1',
  name: 'T1',
  active: true,
  sessions,
});
const order = (over: Partial<CafeTableOrder> = {}): CafeTableOrder => ({
  id: 'o1',
  orderNo: 1,
  tableId: 't1',
  tableName: 'T1',
  groupId: 'g1',
  status: 'READY',
  customerName: 'Rahul',
  lines: [],
  amount: 100,
  paid: 0,
  balance: 100,
  createdAt: null,
  ...over,
});
/** The current API: it says what is in the kitchen. */
const now = (over: Partial<CafeBoardSession> = {}) =>
  session({ itemCount: 3, unsentCount: 0, inKitchenCount: 0, cookingCount: 0, ...over });

describe('the Food line', () => {
  it.each([
    [now({ waitingCount: 1 }), 'waiting', 'Waiting for you'],
    [now({ waitingCount: 2 }), 'waiting', 'Waiting for you · 2 orders'],
    [now({ stalledCount: 1 }), 'notFinished', 'Sending did not finish'],
    [now({ unsentCount: 3 }), 'notSent', 'Not sent'],
    [now({ unsentCount: 1, inKitchenCount: 2 }), 'notSent', '1 new item not sent'],
    [now({ unsentCount: 2, servedAt: '2026-12-29T14:30:00Z' }), 'notSent', '2 new items not sent'],
    [now({ inKitchenCount: 2 }), 'inKitchen', 'In kitchen'],
    [now(), 'served', 'Served'],
    [now({ itemCount: 0, purchaseId: null, billStatus: null }), 'none', 'Nothing ordered yet'],
  ] as const)('%#: %s → %s', (s, food, text) => {
    const status = guestStatus(s);
    expect(status.food).toBe(food);
    expect(status.foodText.replace(/\u00a0/g, ' ')).toBe(text);
  });

  it('an older API (no inKitchenCount) says Sent to kitchen and has no Served step', () => {
    const old = guestStatus(session({ itemCount: 2 }));
    expect(old.food).toBe('sent');
    expect(old.foodText).toBe('Sent to kitchen');
    expect(old.served).toBe(false);
    expect(guestStatus(session({ purchaseId: null, billStatus: null })).food).toBe('none');
    // Its cooking count still reads as in the kitchen, with no Served button.
    const cooking = guestStatus(session({ cookingCount: 1, amountDue: 0, amountPaid: 100 }));
    expect(cooking.food).toBe('inKitchen');
    expect(cooking.main).toEqual({ kind: 'closeBill', label: 'Close bill' });
  });
});

describe('the Bill line', () => {
  const text = (s: CafeBoardSession, waiting: CafeTableOrder[] = []) =>
    guestStatus(s, waiting).billText.replace(/\u00a0/g, ' ');

  it('unpaid, to return, nothing yet', () => {
    expect(text(now())).toBe('₹ 924 unpaid');
    expect(text(now({ amountDue: 195.5 }))).toBe('₹ 195.50 unpaid');
    expect(text(now({ amountDue: 0, amountToReturn: 40 }))).toBe('Return ₹ 40 to guest');
    expect(text(now({ amountDue: 0 }))).toBe('Nothing to pay yet');
  });

  it('paid says how and when, in India time', () => {
    const paid = now({
      billStatus: 'COMPLETED',
      amountDue: 0,
      amountPaid: 0,
      lastPaymentAmount: 350,
      lastPaymentMode: 'UPI',
      lastPaymentAt: '2026-12-29T05:00:00Z',
    });
    expect(text(paid)).toBe('Paid ✓ ₹ 350 · UPI · 10:30 am');
    expect(text(now({ amountDue: 0, amountPaid: 200 }))).toBe('Paid ✓ ₹ 200');
    expect(text(now({ billStatus: 'COMPLETED', amountDue: 0 }))).toBe('Paid ✓');
  });

  it("a guest's claim comes first, with its time from the board or the queue", () => {
    const claim = order({ status: 'CUSTOMER_SAYS_PAID', paidClaimedAt: '2026-12-29T05:00:00Z' });
    expect(text(now({ waitingCount: 1 }), [claim])).toBe('Guest says paid at 10:30 am, check it');
    expect(text(now({ waitingCount: 1 }), [order({ status: 'CUSTOMER_SAYS_PAID' })])).toBe(
      'Guest says paid, check it',
    );
    expect(guestStatus(now({ waitingCount: 1 }), [claim]).bill).toBe('claim');
  });

  it('payment modes in words; an unknown one as it came', () => {
    expect(paymentModeText('cash')).toBe('Cash');
    expect(paymentModeText('ONLINE')).toBe('Online');
    expect(paymentModeText('BANK')).toBe('Bank transfer');
    expect(paymentModeText('WALLET')).toBe('WALLET');
    expect(paymentModeText(null)).toBe('');
  });
});

describe('the one main button', () => {
  const main = (s: CafeBoardSession, waiting: CafeTableOrder[] = []) => {
    const m = guestStatus(s, waiting).main;
    return m ? `${m.kind}:${m.label.replace(/\u00a0/g, ' ')}` : null;
  };

  it('a waiting phone order is accepted and sent', () => {
    // Until the queue has loaded the button already reads Accept & KOT.
    expect(main(now({ waitingCount: 1 }))).toBe('accept:Accept & KOT');
    expect(main(now({ waitingCount: 1 }), [order()])).toBe('accept:Accept & KOT');
    expect(main(now({ waitingCount: 1 }), [order({ status: 'SENT', kotPending: true })])).toBe(
      'accept:Accept & KOT',
    );
  });

  it('a claim is checked first; a pay-first order is paid first', () => {
    const waiting = now({ waitingCount: 1, amountDue: 120 });
    expect(main(waiting, [order({ status: 'CUSTOMER_SAYS_PAID' })])).toBe(
      'checkPayment:Check payment',
    );
    expect(main(waiting, [order({ status: 'AWAITING_PAYMENT' })])).toBe('pay:Pay ₹ 120');
    expect(
      main(now({ waitingCount: 1, amountDue: 0 }), [order({ status: 'AWAITING_PAYMENT' })]),
    ).toBe('checkPayment:Check payment');
  });

  it('KOT, then Pay, then Served, then Free table', () => {
    expect(main(now({ unsentCount: 2 }))).toBe('send:KOT');
    expect(main(now({ stalledCount: 1 }))).toBe('send:KOT');
    expect(main(now({ inKitchenCount: 2 }))).toBe('pay:Pay ₹ 924');
    expect(main(now({ amountDue: 0, amountToReturn: 40 }))).toBe('return:Return ₹ 40');
    const paid = { billStatus: 'COMPLETED', amountDue: 0, amountPaid: 924 } as const;
    expect(main(now({ ...paid, inKitchenCount: 1, paidNotServed: true }))).toBe('served:Served');
    expect(main(now({ ...paid, paidOnly: true }))).toBe('free:Free table');
    expect(main(now({ amountDue: 0, amountPaid: 924 }))).toBe('closeBill:Close bill');
    expect(main(now({ amountDue: 0, purchaseId: null, billStatus: null }))).toBeNull();
  });

  it('Served sits beside Pay or Return while food is in the kitchen', () => {
    expect(guestStatus(now({ inKitchenCount: 1 })).served).toBe(true);
    expect(guestStatus(now({ inKitchenCount: 1, amountDue: 0, amountToReturn: 5 })).served).toBe(
      true,
    );
    expect(guestStatus(now()).served).toBe(false);
    expect(guestStatus(now({ inKitchenCount: 1, unsentCount: 1 })).served).toBe(false);
  });

  it('Free table and Not served yet go to the menu when they are not the next step', () => {
    const cooking = guestStatus(
      now({ billStatus: 'COMPLETED', amountDue: 0, inKitchenCount: 1, paidOnly: true }),
    );
    expect(cooking.main?.kind).toBe('served');
    expect(cooking.freeInMenu).toBe(true);
    expect(
      guestStatus(now({ paidOnly: true, amountDue: 0, billStatus: 'COMPLETED' })).freeInMenu,
    ).toBe(false);
    expect(guestStatus(now({ servedAt: '2026-12-29T14:30:00Z' })).undoServed).toBe(true);
    expect(
      guestStatus(now({ servedAt: '2026-12-29T14:30:00Z', inKitchenCount: 1 })).undoServed,
    ).toBe(false);
  });
});

describe('colours and filters', () => {
  const kitchenUnpaid = now({ inKitchenCount: 2 });
  const servedUnpaid = now({ groupId: 'g2', servedAt: 'x' });
  const waiting = now({ groupId: 'g3', waitingCount: 1, purchaseId: null, billStatus: null });
  const paidCooking = now({
    groupId: 'g4',
    billStatus: 'COMPLETED',
    paidNotServed: true,
    amountDue: 0,
    amountPaid: 300,
    inKitchenCount: 1,
    itemCount: 1,
  });
  const named = (id: string, ...sessions: CafeBoardSession[]): CafeBoardTable => ({
    ...table(...sessions),
    id,
    name: id.toUpperCase(),
  });

  it('a guest state: needs you, only payment left, paid', () => {
    expect(guestStatus(waiting).state).toBe('attention');
    expect(guestStatus(kitchenUnpaid).state).toBe('toPay');
    expect(guestStatus(paidCooking).state).toBe('paid');
    expect(tableState(table(paidCooking, kitchenUnpaid, waiting))).toBe('attention');
    expect(tableState(table(paidCooking, kitchenUnpaid))).toBe('toPay');
    expect(tableState(table())).toBe('free');
  });

  it('a guest who needs the cashier is under Needs you only', () => {
    expect(guestFilters(guestStatus(waiting))).toEqual(['needs']);
  });

  it('food out and money due: under In kitchen and To pay', () => {
    expect(guestFilters(guestStatus(kitchenUnpaid))).toEqual(['kitchen', 'pay']);
    expect(guestFilters(guestStatus(servedUnpaid))).toEqual(['pay']);
    expect(guestFilters(guestStatus(paidCooking))).toEqual(['kitchen', 'paid']);
    expect([...tableFilters(table())]).toEqual(['all', 'free']);
  });

  it('counts every filter and shows the tables of the chosen one', () => {
    const tables = [
      named('t1', kitchenUnpaid),
      named('t2', waiting),
      named('t3', paidCooking, servedUnpaid),
      named('t4'),
    ];
    const view = boardView(tables, { filter: 'pay', phoneOnly: false, isPhone: () => false });
    expect(view.counts).toEqual({ all: 4, needs: 1, kitchen: 2, pay: 2, paid: 1, free: 1 });
    expect(view.shown.map((tb) => tb.id)).toEqual(['t1', 't3']);
  });

  it('Phone only narrows the tables and the counts', () => {
    const tables = [named('t1', kitchenUnpaid), named('t2', waiting), named('t4')];
    const view = boardView(tables, {
      filter: 'all',
      phoneOnly: true,
      isPhone: (s) => s.groupId === 'g3',
    });
    expect(view.shown.map((tb) => tb.id)).toEqual(['t2']);
    expect(view.counts).toEqual({ all: 1, needs: 1, kitchen: 0, pay: 0, paid: 0, free: 0 });
  });

  it("the table's own tap opens the guest who needs the cashier most", () => {
    expect(urgentGuest(table(kitchenUnpaid, waiting))).toBe(waiting);
    expect(urgentGuest(table(paidCooking, kitchenUnpaid))).toBe(kitchenUnpaid);
    expect(urgentGuest(table())).toBeNull();
  });

  it('the word on a guest tab', () => {
    expect(guestTabWord(guestStatus(waiting))).toBe('Waiting for you');
    expect(guestTabWord(guestStatus(kitchenUnpaid))).toBe('In kitchen');
    expect(guestTabWord(guestStatus(servedUnpaid))).toBe('To pay');
    expect(guestTabWord(guestStatus(now({ amountDue: 0, amountPaid: 10 })))).toBe('Paid');
    expect(
      guestTabWord(guestStatus(now({ itemCount: 3 }), [order({ status: 'CUSTOMER_SAYS_PAID' })])),
    ).toBe('Says paid');
  });
});

describe('the card lines', () => {
  const at = Date.parse('2026-12-29T14:17:30Z');

  it('how long the guest has been there', () => {
    expect(openFor('2026-12-29T14:17:00Z', at)).toBe('Just now');
    expect(openFor('2026-12-29T14:12:00Z', at)).toBe('5 min');
    expect(openFor('2026-12-29T13:12:00Z', at)).toBe('1 h 05 min');
    expect(openFor(null, at)).toBe('');
    expect(openFor('nonsense', at)).toBe('');
  });

  it('when they came: the time today, the day before that', () => {
    expect(arrivedAt('2026-12-29T11:11:00Z', at).replace(/\u00a0/g, ' ')).toBe('4:41 pm');
    expect(arrivedAt('2026-12-28T11:11:00Z', at).replace(/\u00a0/g, ' ')).toBe('28 Dec, 4:41 pm');
    expect(arrivedAt(null, at)).toBe('');
  });

  it('the item count, by quantity; View items without one', () => {
    expect(itemsLabel(session({ itemCount: 5 })).replace(/\u00a0/g, ' ')).toBe('5 items');
    expect(itemsLabel(session({ itemCount: 1 })).replace(/\u00a0/g, ' ')).toBe('1 item');
    expect(itemsLabel(session())).toBe('View items');
  });

  it('a guest without a name is "Guest, opened …"', () => {
    expect(guestName(session())).toBe('Rahul');
    expect(guestName(session({ customerName: ' ' })).replace(/\u00a0/g, ' ')).toBe(
      'Guest, opened 7:42 pm',
    );
    expect(guestName(session({ customerName: null, openedAt: null }))).toBe('Guest');
  });

  it('the board total: money still to collect', () => {
    const totals = boardTotals([
      table(session(), session({ amountDue: 100.5 })),
      table(session({ amountDue: 0 })),
      table(),
    ]);
    expect(totals).toEqual({ taken: 2, free: 1, toCollect: 1024.5 });
    expect(toCollectText(4338).replace(/\u00a0/g, ' ')).toBe('₹ 4,338 to collect');
    expect(toCollectText(0)).toBe('');
  });
});

describe('phone orders', () => {
  const orders = [
    order({ id: 'a' }),
    order({ id: 'b', status: 'REJECTED' }),
    order({ id: 'c', status: 'SENT' }),
    order({ id: 'd', status: 'SENT', kotPending: true }),
    order({ id: 'e', groupId: 'g2' }),
  ];

  it('the orders of a guest still with the cashier', () => {
    expect(waitingOrders(orders, 'g1').map((o) => o.id)).toEqual(['a', 'd']);
  });

  it('the ids a new-order sound listens to', () => {
    expect(waitingIds(orders)).toEqual(['a', 'e']);
  });

  it('a phone guest: by the board count, else by the order lists', () => {
    expect(isPhoneGuest(session({ phoneOrderCount: 1 }), [])).toBe(true);
    expect(isPhoneGuest(session(), orders)).toBe(true);
    expect(isPhoneGuest(session({ groupId: 'g9' }), orders)).toBe(false);
  });

  it("a guest's orders: waiting first, then cooking and served, once each, no kitchen records", () => {
    const list = phoneOrdersOf(session(), {
      orders: [orders[0]],
      cooking: [order({ id: 'k' }), order({ id: 'a' }), order({ id: 'x', counter: true })],
      delivered: [order({ id: 'z' }), order({ id: 'other', groupId: 'g2' })],
    });
    expect(list.map((o) => o.id)).toEqual(['a', 'k', 'z']);
  });

  it('orders whose guest holds no table stay in sight', () => {
    const loose = looseOrders(
      [table(session())],
      [
        order({ id: 'seated', status: 'REJECTED' }),
        order({ id: 'gone', status: 'REJECTED', groupId: 'g7' }),
        order({ id: 'sent', status: 'SENT', groupId: 'g8', kotPending: true }),
        order({ id: 'new', status: 'READY', groupId: 'g9' }),
      ],
    );
    expect(loose.map((o) => o.id)).toEqual(['gone', 'sent']);
  });
});

describe('the order screen', () => {
  it('the open bill of a guest; a paid or missing one is none', () => {
    expect(openBillOf(session())).toBe('p1');
    expect(openBillOf(session({ billStatus: 'PENDING' }))).toBe('p1');
    expect(openBillOf(session({ billStatus: null }))).toBe('p1');
    expect(openBillOf(session({ billStatus: 'COMPLETED' }))).toBeNull();
    expect(openBillOf(session({ purchaseId: null }))).toBeNull();
    expect(hasPaidBill(session({ billStatus: 'COMPLETED' }))).toBe(true);
    expect(isPaidNotServed(session({ paidNotServed: true }))).toBe(true);
    expect(isPaidNotServed(session())).toBe(false);
  });

  it('finds the guest the address names, by session or by bill', () => {
    const a = session();
    const b = session({ groupId: 'g2', purchaseId: null, billStatus: null, waitingCount: 1 });
    const tb = table(a, b);
    expect(panelGuest(tb, { purchaseId: null, groupId: 'g2' }, true)).toBe(b);
    expect(panelGuest(tb, { purchaseId: 'p1', groupId: null }, true)).toBe(a);
    expect(panelGuest(tb, { purchaseId: null, groupId: null }, true)).toBeNull();
    expect(panelGuest(tb, { purchaseId: 'new', groupId: null }, true)).toBeNull();
    // One customer per table: the table's guest.
    expect(panelGuest(table(b), { purchaseId: null, groupId: null }, false)).toBe(b);
  });

  it('why dishes cannot be added on a guest (web lockOf)', () => {
    expect(lockOf(null, true, 0)).toBeUndefined();
    expect(lockOf(session(), true, 0)).toBeUndefined();
    const paid = session({ billStatus: 'COMPLETED', paidNotServed: true });
    expect(lockOf(paid, true, 0)).toBe('Rahul has paid. For a new order, use + New guest.');
    expect(lockOf(paid, false, 0)).toBe(
      'Rahul has paid. Mark Served or Free table before a new order.',
    );
    const phone = session({ purchaseId: null, billStatus: null, customerName: null });
    // One customer per table: the API puts the new bill on the holder.
    expect(lockOf(phone, false, 1)).toBeUndefined();
    expect(lockOf(phone, true, 1)).toBe(
      'Send the phone order to the kitchen first; then add more dishes here.',
    );
    expect(lockOf({ ...phone, waitingCount: 1 }, true, 0)).toBe(
      'Send the phone order to the kitchen first; then add more dishes here.',
    );
    expect(lockOf(phone, true, 0)).toBe(
      'This guest paid on the phone. For more dishes, use + New guest.',
    );
  });

  it('where a guest can move: free tables first, taken ones only when the shop allows', () => {
    const tables: CafeBoardTable[] = [
      { ...table(session()), id: 't1', name: 'T1' },
      { ...table(session(), session({ groupId: 'g2' })), id: 't2', name: 'T2' },
      { ...table(), id: 't3', name: 'T3' },
      { ...table(), id: 't4', name: 'T4', active: false },
      { ...table(session()), id: 't5', name: 'T5' },
    ];
    const labels = (multiple: boolean) =>
      moveChoices(tables, 't1', multiple).map((c) => c.label.replace(/\u00a0/g, ' '));
    expect(labels(true)).toEqual(['T3 · Free', 'T2 · 2 guests', 'T5 · 1 guest']);
    expect(labels(false)).toEqual(['T3 · Free']);
  });
});
