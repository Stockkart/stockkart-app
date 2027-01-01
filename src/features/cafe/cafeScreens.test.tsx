/** Wave 7: a render test per cafe screen, through the screen harness. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { useMemo } from 'react';
import { describe, expect, it } from 'vitest';

import type { CartResponse } from '../../api/contracts';
import type {
  CafeTableBoard,
  CafeTableOrder,
  SellCatalog,
  ShopMenu,
} from '../../api/cafeContracts';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../test-support/screen-harness';
import { memoryDraftStorage } from '../stock/draftStore';
import { takeFlash } from './board/boardFlash';
import { CafeBillScreensForTest } from '../../../test-support/cafe-screens';
import { CafeCountScreen } from './CafeCountScreen';
import { CafeOrderScreen } from './CafeOrderScreen';
import { CafeOrdersTab } from './CafeOrdersTab';
import { useCafeBills } from './CafeBills';
import { CafeSoldOutScreen } from './CafeSoldOutScreen';
import { CafeTablesScreen } from './CafeTablesScreen';
import { CafeThrowAwayScreen } from './CafeThrowAwayScreen';

const CAFE = { phase: 'ready' as const, user: USER, shop: { ...SHOP, verticalId: 'cafe' } };

const MENU: ShopMenu = {
  id: 'm',
  revision: 5,
  sections: [
    {
      id: 's1',
      title: 'Drinks',
      items: [
        { id: 'chai', name: 'Masala Chai', sellingPrice: 30, sellMode: 'menu', foodType: 'VEG' },
        {
          id: 'coffee',
          name: 'Cold Coffee',
          sellingPrice: 140,
          sellMode: 'menu',
          foodType: 'VEG',
          extraGroupIds: ['milk', 'addons'],
        },
      ],
    },
  ],
  extraGroups: [
    {
      id: 'milk',
      name: 'Milk',
      required: true,
      min: 1,
      max: 1,
      options: [
        { id: 'dairy', name: 'Dairy', price: 0 },
        { id: 'oat', name: 'Oat', price: 40 },
      ],
    },
    {
      id: 'addons',
      name: 'Add-ons',
      required: false,
      min: 0,
      max: 2,
      options: [
        { id: 'shot', name: 'Extra shot', price: 30 },
        { id: 'honey', name: 'Honey', price: 15, available: false },
      ],
    },
  ],
};
const CATALOG: SellCatalog = { menu: MENU, directStock: [] };

const EMPTY: CartResponse = {
  purchaseId: 'p1',
  items: [],
  subTotal: 0,
  taxTotal: 0,
  grandTotal: 0,
  status: 'CREATED',
};
const withChai = (sent: number): CartResponse => ({
  ...EMPTY,
  items: [
    {
      sellableRef: 'menu:chai',
      sellMode: 'menu',
      name: 'Masala Chai',
      quantity: 2,
      baseQuantity: 2,
      kotSentQuantity: sent,
      maximumRetailPrice: null,
      priceToRetail: 30,
      totalAmount: 60,
    },
  ],
  taxTotal: 2.86,
  grandTotal: 60,
  tokenNo: '12',
});

const BOARD: CafeTableBoard = {
  multipleCustomers: true,
  tables: [
    { id: 't1', name: 'T1', active: true, sessions: [] },
    {
      id: 't2',
      name: 'T2',
      active: true,
      sessions: [
        {
          groupId: 'g2',
          purchaseId: null,
          billStatus: null,
          customerName: 'Sneha',
          openedAt: null,
          amountDue: 280,
          amountPaid: 0,
          amountToReturn: 0,
          waitingCount: 1,
          stalledCount: 0,
          paidOnly: false,
          itemCount: 2,
          unsentCount: 0,
          inKitchenCount: 0,
        },
      ],
    },
    {
      id: 't3',
      name: 'T3',
      active: true,
      color: 'teal',
      sessions: [
        {
          groupId: 'g3',
          purchaseId: 'p3',
          billStatus: 'CREATED',
          customerName: 'Rahul',
          captainName: 'Ravi',
          openedAt: null,
          amountDue: 860,
          amountPaid: 0,
          amountToReturn: 0,
          waitingCount: 0,
          stalledCount: 0,
          paidOnly: false,
          itemCount: 5,
          unsentCount: 0,
          inKitchenCount: 2,
        },
      ],
    },
  ],
};

/** A table of two: Asha paid and her food is out, Vikram has dishes the kitchen has not got. */
const TWO_GUESTS: CafeTableBoard = {
  multipleCustomers: true,
  tables: [
    {
      id: 't5',
      name: 'T5',
      active: true,
      sessions: [
        {
          groupId: 'ga',
          purchaseId: 'pa',
          billStatus: 'COMPLETED',
          customerName: 'Asha',
          openedAt: null,
          amountDue: 0,
          amountPaid: 0,
          waitingCount: 0,
          stalledCount: 0,
          paidOnly: false,
          itemCount: 2,
          unsentCount: 0,
          inKitchenCount: 1,
          paidNotServed: true,
          lastPaymentAmount: 350,
          lastPaymentMode: 'UPI',
        },
        {
          groupId: 'gb',
          purchaseId: 'pb',
          billStatus: 'CREATED',
          customerName: 'Vikram',
          openedAt: null,
          amountDue: 120,
          amountPaid: 0,
          waitingCount: 0,
          stalledCount: 0,
          paidOnly: false,
          itemCount: 2,
          unsentCount: 2,
          inKitchenCount: 0,
        },
      ],
    },
  ],
};

const PHONE_ORDER: CafeTableOrder = {
  id: 'o1',
  orderNo: 7,
  tableId: 't2',
  tableName: 'T2',
  groupId: 'g2',
  status: 'READY',
  customerName: 'Sneha',
  lines: [{ sellableRef: 'menu:chai', name: 'Masala Chai', quantity: 2, lineTotal: 60 }],
  amount: 60,
  paid: 0,
  balance: 60,
  createdAt: null,
};

/** The text of an element with its no-break spaces as plain spaces. */
const text = (el: HTMLElement) => (el.textContent ?? '').replace(/\u00a0/g, ' ');

describe('Orders tab', () => {
  it('a card per taken table with the board words, tiles for free ones, filters with counts', async () => {
    const client = fakeClient({
      tableBoard: async () => BOARD,
      tableOrders: async () => [PHONE_ORDER],
    });
    renderScreen(<CafeOrdersTab />, { client, state: CAFE });
    const free = await screen.findByTestId('table-t1');
    expect(text(free)).toContain('+ Order');
    const sneha = screen.getByTestId('table-t2-guest-g2');
    expect(text(sneha)).toContain('Sneha');
    expect(text(screen.getByTestId('table-t2-state'))).toBe('Needs you');
    expect(text(screen.getByTestId('table-t2-guest-g2-food'))).toBe('Food: Waiting for you');
    expect(text(screen.getByTestId('table-t2-guest-g2-bill'))).toBe('Bill: ₹ 280 unpaid');
    await waitFor(() => expect(screen.getByTestId('table-t2-guest-g2-phone')).toBeTruthy());
    expect(text(screen.getByTestId('table-t2-guest-g2-main'))).toBe('Accept & KOT');
    const rahul = screen.getByTestId('table-t3-guest-g3');
    expect(text(screen.getByTestId('table-t3-state'))).toBe('Only payment left');
    expect(text(rahul)).toContain('5 items');
    expect(text(screen.getByTestId('table-t3-guest-g3-food'))).toBe('Food: In kitchen');
    expect(text(screen.getByTestId('table-t3-guest-g3-captain'))).toBe('Captain: Ravi');
    expect(text(screen.getByTestId('table-t3-guest-g3-main'))).toBe('Pay ₹ 860');
    expect(text(screen.getByTestId('table-t3-guest-g3-served'))).toBe('Served');
    expect(text(screen.getByTestId('orders-to-collect'))).toBe('₹ 1,140 to collect');
    expect(text(screen.getByTestId('tables-filter-needs'))).toContain('Needs you 1');
    expect(text(screen.getByTestId('tables-filter-kitchen'))).toContain('In kitchen 1');
    expect(text(screen.getByTestId('tables-filter-pay'))).toContain('To pay 1');
    fireEvent.click(screen.getByTestId('tables-filter-free'));
    expect(screen.queryByTestId('table-t2')).toBeNull();
    fireEvent.click(screen.getByTestId('table-t1'));
    expect(navigation.navigate).toHaveBeenCalledWith('CafeOrder', {
      bill: 'table:t1:new-1',
      table: { tableId: 't1', tableName: 'T1', groupId: null, purchaseId: null },
    });
    // Phone only narrows the filter; nothing matches Free + Phone only, and one tap shows all.
    fireEvent.click(screen.getByTestId('tables-phone-only'));
    expect(text(screen.getByTestId('tables-empty'))).toContain('No table is free · Phone only');
    fireEvent.click(screen.getByTestId('tables-show-all'));
    expect(screen.getByTestId('table-t3')).toBeTruthy();
    fireEvent.click(screen.getByTestId('orders-counter'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CafeOrder', { bill: 'counter' });
  });

  it('a tap on a card opens the guest who needs the cashier most; a guest opens that guest', async () => {
    const client = fakeClient({ tableBoard: async () => TWO_GUESTS });
    renderScreen(<CafeOrdersTab />, { client, state: CAFE });
    expect(text(await screen.findByTestId('table-t5-guest-ga'))).toContain('Guest 1');
    expect(text(screen.getByTestId('table-t5-guest-gb'))).toContain('Guest 2');
    fireEvent.click(screen.getByTestId('table-t5-open'));
    expect(navigation.navigate).toHaveBeenLastCalledWith(
      'CafeOrder',
      expect.objectContaining({
        table: expect.objectContaining({ groupId: 'gb', purchaseId: 'pb' }),
      }),
    );
    fireEvent.click(screen.getByTestId('table-t5-guest-ga-open'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CafeOrder', {
      bill: 'table:t5:guest-ga',
      table: { tableId: 't5', tableName: 'T5', groupId: 'ga', purchaseId: null },
    });
  });

  it('KOT from the card presses with a parked key and says so; nothing new says that', async () => {
    let tickets = [
      { kotId: 'k1', purchaseId: 'pb', kotNo: 3, department: 'KITCHEN', kind: 'ISSUE', lines: [] },
    ];
    const client = fakeClient({
      tableBoard: async () => TWO_GUESTS,
      punchKot: async () => tickets,
    });
    renderScreen(<CafeOrdersTab />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('table-t5-guest-gb-main'));
    await waitFor(() => expect(client.punchKot).toHaveBeenCalledTimes(1));
    const [purchaseId, key, orderType] = client.punchKot.mock.calls[0];
    expect([purchaseId, orderType]).toEqual(['pb', 'DINE_IN']);
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(text(await screen.findByTestId('tables-flash'))).toContain('T5 sent to kitchen');
    expect(text(screen.getByTestId('tables-flash-action'))).toContain('Share tickets');
    tickets = [];
    fireEvent.click(screen.getByTestId('table-t5-guest-gb-main'));
    await waitFor(() =>
      expect(text(screen.getByTestId('tables-flash'))).toContain(
        'T5: nothing new to send to the kitchen.',
      ),
    );
  });

  it('accepts a ready phone order, marks food served with a key, and opens the pay sheet', async () => {
    const client = fakeClient({
      tableBoard: async () => BOARD,
      tableOrders: async () => [PHONE_ORDER],
      sendTableOrderToKitchen: async () => ({
        order: { ...PHONE_ORDER, status: 'SENT' },
        tickets: [],
        purchaseId: 'p2',
        billError: null,
      }),
      groupServed: async () => ({ groupId: 'g3', servedAt: 'x', rounds: 1, orders: 0 }),
      cafeBill: async () => ({ ...withChai(2), purchaseId: 'p3', grandTotal: 860 }),
    });
    renderScreen(<CafeOrdersTab />, { client, state: CAFE });
    await screen.findByTestId('table-t2-guest-g2-phone');
    fireEvent.click(screen.getByTestId('table-t2-guest-g2-main'));
    await waitFor(() => expect(client.sendTableOrderToKitchen).toHaveBeenCalledWith('o1'));
    await waitFor(() =>
      expect(text(screen.getByTestId('tables-flash'))).toContain('T2 sent to kitchen'),
    );
    fireEvent.click(screen.getByTestId('table-t3-guest-g3-served'));
    await waitFor(() => expect(client.groupServed).toHaveBeenCalledTimes(1));
    expect(client.groupServed.mock.calls[0].slice(0, 1)).toEqual(['g3']);
    expect(client.groupServed.mock.calls[0][1]).toMatch(/^[0-9a-f]{32}$/);
    expect(client.groupServed.mock.calls[0][2]).toBe(false);
    await waitFor(() => expect(text(screen.getByTestId('tables-flash'))).toContain('T3 served'));
    fireEvent.click(screen.getByTestId('table-t3-guest-g3-main'));
    expect(text(await screen.findByTestId('pay-amount'))).toBe('₹ 860');
    expect(text(screen.getByTestId('pay-sheet-title'))).toBe('Pay · T3 · Rahul');
    expect(client.cafeBill).toHaveBeenCalledWith('p3');
  });

  it('the Guest sheet: facts, Move to another table (free first), Free table asks first', async () => {
    const paidOnly = {
      ...BOARD,
      tables: BOARD.tables.map((tb) =>
        tb.id === 't3' ? { ...tb, sessions: [{ ...tb.sessions[0], paidOnly: true }] } : tb,
      ),
    };
    const client = fakeClient({
      tableBoard: async () => paidOnly,
      bill: async () => ({ ...withChai(2), customerPhone: '9876500000' }),
      moveGroupToTable: async () => undefined,
      closeSession: async () => undefined,
    });
    renderScreen(<CafeOrdersTab />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('table-t3-guest-g3-name'));
    expect(text(screen.getByTestId('guest-sheet-title'))).toBe('T3 · Rahul');
    await waitFor(() =>
      expect(text(screen.getByTestId('guest-customer'))).toContain('Rahul · 9876500000'),
    );
    expect(text(screen.getByTestId('guest-captain'))).toContain('Captain: Ravi');
    expect(text(screen.getByTestId('guest-came'))).toContain('Came');
    expect(text(screen.getByTestId('guest-action-bill'))).toContain('Print bill');
    // Food still in the kitchen: Free table waits in the sheet and asks first.
    fireEvent.click(screen.getByTestId('guest-action-free'));
    expect(text(screen.getByTestId('guest-free'))).toContain('Free T3?');
    expect(text(screen.getByTestId('guest-free'))).toContain(
      'End Rahul’s session? Do this when the guests have left.',
    );
    fireEvent.click(screen.getByTestId('guest-free-confirm'));
    await waitFor(() => expect(client.closeSession).toHaveBeenCalledWith('g3'));
    await waitFor(() => expect(text(screen.getByTestId('tables-flash'))).toContain('Table freed'));
    fireEvent.click(screen.getByTestId('table-t3-guest-g3-name'));
    fireEvent.click(screen.getByTestId('guest-action-move'));
    expect(text(screen.getByTestId('move-explanation'))).toBe(
      'The bill and phone orders go with Rahul. Kitchen tickets already printed keep T3.',
    );
    expect(text(screen.getByTestId('move-list'))).toBe('T1 · FreeT2 · 1 guest');
    fireEvent.click(screen.getByTestId('move-to-t1'));
    await waitFor(() => expect(client.moveGroupToTable).toHaveBeenCalledWith('g3', 't1'));
    await waitFor(() =>
      expect(text(screen.getByTestId('tables-flash'))).toContain('Rahul moved to T1'),
    );
  });

  it('the captain picker: now with Remove, recent chips, staff, and a typed name', async () => {
    const client = fakeClient({
      tableBoard: async () => BOARD,
      captainChoices: async () => ({
        people: [
          { name: 'Asha', kind: 'EMPLOYEE' },
          { name: 'Ravi', kind: 'EMPLOYEE' },
        ],
        recent: ['Ravi', 'Bhola'],
      }),
      setCaptain: async () => undefined,
    });
    renderScreen(<CafeOrdersTab />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('table-t3-guest-g3-captain'));
    expect(text(screen.getByTestId('captain-sheet-title'))).toBe('Pick captain · T3');
    expect(text(await screen.findByTestId('captain-remove'))).toContain('Now: Ravi');
    expect(screen.getByTestId('captain-recent-Bhola')).toBeTruthy();
    fireEvent.click(screen.getByTestId('captain-Asha'));
    await waitFor(() => expect(client.setCaptain).toHaveBeenCalledWith('g3', 'Asha'));
    await waitFor(() => expect(screen.queryByTestId('captain-search')).toBeNull());
    // A name on no list is offered as "Use …"; Remove sends a blank name.
    fireEvent.click(screen.getByTestId('table-t3-guest-g3-captain'));
    fireEvent.change(await screen.findByTestId('captain-search'), { target: { value: 'Mo' } });
    expect(text(screen.getByTestId('captain-use'))).toContain('Use “Mo”');
    fireEvent.click(screen.getByTestId('captain-use'));
    await waitFor(() => expect(client.setCaptain).toHaveBeenLastCalledWith('g3', 'Mo'));
    fireEvent.click(screen.getByTestId('table-t3-guest-g3-captain'));
    fireEvent.click(await screen.findByTestId('captain-remove'));
    await waitFor(() => expect(client.setCaptain).toHaveBeenLastCalledWith('g3', ''));
  });

  it('merge into another guest lists the table’s other sessions and asks first', async () => {
    const client = fakeClient({
      tableBoard: async () => TWO_GUESTS,
      tableGroups: async () => [
        {
          id: 'ga',
          tableId: 't5',
          tableName: 'T5',
          customerName: 'Asha',
          customerPhone: null,
          purchaseId: null,
          openedAt: null,
        },
        {
          id: 'gb',
          tableId: 't5',
          tableName: 'T5',
          customerName: 'Vikram',
          customerPhone: '90000',
          purchaseId: 'pb',
          openedAt: null,
        },
        {
          id: 'gz',
          tableId: 't9',
          tableName: 'T9',
          customerName: 'Other',
          customerPhone: null,
          purchaseId: null,
          openedAt: null,
        },
      ],
      mergeGroup: async () => undefined,
    });
    renderScreen(<CafeOrdersTab />, { client, state: CAFE });
    // A paid guest stays as they are: no Move, no Merge.
    fireEvent.click(await screen.findByTestId('table-t5-guest-ga-name'));
    expect(screen.queryByTestId('guest-action-merge')).toBeNull();
    expect(screen.queryByTestId('guest-action-move')).toBeNull();
    fireEvent.click(screen.getByTestId('guest-sheet-close'));
    fireEvent.click(screen.getByTestId('table-t5-guest-gb-name'));
    fireEvent.click(screen.getByTestId('guest-action-merge'));
    expect(text(await screen.findByTestId('merge-list'))).toBe('Asha');
    fireEvent.click(screen.getByTestId('merge-into-ga'));
    expect(text(screen.getByTestId('merge-confirm'))).toContain('Merge Vikram into Asha');
    fireEvent.click(screen.getByTestId('merge-confirm-confirm'));
    await waitFor(() => expect(client.mergeGroup).toHaveBeenCalledWith('gb', 'ga'));
    await waitFor(() =>
      expect(text(screen.getByTestId('tables-flash'))).toContain('Guests merged'),
    );
  });

  it('Board options: add a table, Tables & QR, the colour key', async () => {
    const client = fakeClient({
      tableBoard: async () => BOARD,
      createCafeTable: async () => ({ id: 't9', name: 'T9', active: true }),
    });
    renderScreen(<CafeOrdersTab />, { client, state: CAFE });
    expect(await screen.findByTestId('tables-key')).toBeTruthy();
    fireEvent.click(screen.getByTestId('orders-options'));
    fireEvent.click(screen.getByTestId('board-key'));
    await waitFor(() => expect(screen.queryByTestId('tables-key')).toBeNull());
    fireEvent.click(screen.getByTestId('board-add'));
    // Save is never dead: without a name it says what is missing.
    fireEvent.click(screen.getByTestId('board-add-save'));
    expect(text(screen.getByTestId('board-add-name-error'))).toBe('Write the table name');
    fireEvent.change(screen.getByTestId('board-add-name-input'), { target: { value: ' T9 ' } });
    fireEvent.click(screen.getByTestId('board-add-save'));
    await waitFor(() => expect(client.createCafeTable).toHaveBeenCalledWith({ name: 'T9' }));
    await waitFor(() => expect(text(screen.getByTestId('tables-flash'))).toContain('Table added'));
    fireEvent.click(screen.getByTestId('orders-options'));
    fireEvent.click(screen.getByTestId('board-tables'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CafeTables');
  });

  it('a cafe without tables, or without Dine In in an enforced plan, opens on the menu', async () => {
    const client = fakeClient({
      planEntitlements: async () => ({ planCode: 'X', features: [], enforcement: 'ENFORCE' }),
      tableBoard: async () => BOARD,
      sellCatalog: async () => CATALOG,
      createBill: async () => EMPTY,
      changeBill: async () => withChai(0),
    });
    renderScreen(<CafeOrdersTab />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('dish-chai'));
    await waitFor(() =>
      expect(client.changeBill).toHaveBeenCalledWith({
        businessType: 'cafe',
        purchaseId: 'p1',
        items: [{ sellableRef: 'menu:chai', quantity: 1 }],
      }),
    );
    expect(client.tableBoard).not.toHaveBeenCalled();
    expect(text(await screen.findByTestId('dish-chai-count'))).toBe('2');
    expect(text(screen.getByTestId('orders-menu-view-order'))).toContain('2 items');
    fireEvent.click(screen.getByTestId('orders-menu-view-order'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CafeOrder', {
      bill: 'counter',
      fromMenu: true,
    });
  });

  it('the choice sheet waits for required picks and sends the sorted ref', async () => {
    const client = fakeClient({
      tableBoard: async () => ({ multipleCustomers: true, tables: [] }),
      sellCatalog: async () => CATALOG,
      createBill: async () => EMPTY,
      changeBill: async () => EMPTY,
    });
    renderScreen(<CafeOrdersTab />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('dish-coffee'));
    // Add is never dead: pressed too early it says what to choose, and adds nothing.
    fireEvent.click(screen.getByTestId('choice-add'));
    expect(screen.getByTestId('choice-problem')).toBeTruthy();
    expect(client.changeBill).not.toHaveBeenCalled();
    expect(screen.getByTestId('choice-addons-honey').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByTestId('choice-milk-oat'));
    fireEvent.click(screen.getByTestId('choice-addons-shot'));
    expect(text(screen.getByTestId('choice-add'))).toContain('₹ 210.00');
    fireEvent.click(screen.getByTestId('choice-add'));
    await waitFor(() =>
      expect(client.changeBill).toHaveBeenCalledWith(
        expect.objectContaining({
          items: [{ sellableRef: 'menu:coffee@~addons=shot~milk=oat', quantity: 1 }],
        }),
      ),
    );
  });
});

describe('Order screen: the counter', () => {
  it('Eat here | Take away and Print KOT · 1 new; the kitchen answer is a short notice', async () => {
    let sent = 0;
    const client = fakeClient({
      bill: async () => withChai(sent),
      punchKot: async () => {
        sent = 2;
        return [
          { kotId: 'k1', purchaseId: 'p1', kotNo: 14, department: 'BAR', kind: 'ISSUE', lines: [] },
        ];
      },
      billKots: async () =>
        sent
          ? [
              {
                kotId: 'k1',
                purchaseId: 'p1',
                kotNo: 14,
                department: 'BAR',
                kind: 'ISSUE',
                lines: [],
              },
            ]
          : [],
    });
    route.params = { bill: 'counter' };
    const drafts = memoryDraftStorage();
    renderScreen(<CafeOrderScreen />, { client, state: CAFE, openBill: 'p1', drafts });
    const kot = await screen.findByTestId('order-kot');
    expect(text(kot)).toBe('Print KOT · 1 new');
    expect(text(screen.getByTestId('order-top-bar-title'))).toBe('Counter order');
    expect(text(screen.getByTestId('order-counter-label'))).toBe('Token 12');
    expect(text(screen.getByTestId('order-line-0-kitchen'))).toBe('Not sent yet');
    // The counter's main button pays; the kitchen has its own row.
    expect(text(screen.getByTestId('order-main'))).toBe('Pay ₹ 60');
    fireEvent.click(screen.getByTestId('order-type-TAKE_AWAY'));
    await waitFor(() => expect(drafts.files.get('cafe-pref-counterTakeAway')).toBe('on'));
    fireEvent.click(kot);
    await waitFor(() => expect(client.punchKot).toHaveBeenCalledTimes(1));
    const [purchaseId, key, orderType] = client.punchKot.mock.calls[0];
    expect([purchaseId, orderType]).toEqual(['p1', 'TAKE_AWAY']);
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(text(await screen.findByTestId('order-flash'))).toContain(
      'Sent 1 kitchen ticket. Share it to print.',
    );
    await waitFor(() => expect(text(screen.getByTestId('order-kot'))).toBe('Print KOT'));
    expect(text(await screen.findByTestId('order-tickets'))).toBe('1 ticket sent · Reprint');
  });

  it('Pay opens the pay sheet in counter mode; after paying a new bill starts for the next customer', async () => {
    const client = fakeClient({
      bill: async () => withChai(2),
      cafeBill: async () => withChai(2),
      setBillStatus: async (request: { status: string }) => ({
        ...withChai(2),
        status: request.status,
      }),
    });
    route.params = { bill: 'counter' };
    const drafts = memoryDraftStorage();
    drafts.files.set('cafe-pref-shareBill', 'off');
    const r = renderScreen(<CafeOrderScreen />, { client, state: CAFE, openBill: 'p1', drafts });
    const main = await screen.findByTestId('order-main');
    await waitFor(() => expect(text(main)).toBe('Pay ₹ 60'));
    fireEvent.click(main);
    expect(text(await screen.findByTestId('pay-sheet-title'))).toBe('Pay · Token 12');
    await waitFor(() => expect(text(screen.getByTestId('pay-share-bill-state'))).toBe('Off'));
    fireEvent.click(await screen.findByTestId('pay-online'));
    await waitFor(() => expect(client.setBillStatus).toHaveBeenCalledTimes(2));
    expect(client.setBillStatus.mock.calls[1][0]).toEqual({
      purchaseId: 'p1',
      status: 'COMPLETED',
      paymentMethod: 'ONLINE',
      cashAmount: 0,
      onlineAmount: 60,
      creditAmount: 0,
    });
    // No table to keep: the board is not read for a counter bill.
    expect(client.tableBoard).not.toHaveBeenCalled();
    expect(text(await screen.findByTestId('order-flash'))).toContain('Token 12 paid ₹ 60 · Online');
    // The next customer's bill: nothing on it, and the paid one is no longer the stored bill.
    await waitFor(() => expect(text(screen.getByTestId('order-main'))).toBe('Add items'));
    expect(r.storage.data.has(`sk.bill.${SHOP.shopId}`)).toBe(false);
  });

  it('Open bills lists the cashier’s other counter bills and switches to one; New bill parks this one', async () => {
    const client = fakeClient({
      bill: async (id: string) => ({
        ...withChai(2),
        purchaseId: id,
        tokenNo: id === 'p9' ? '9' : '12',
      }),
      counterBills: async () => [
        {
          purchaseId: 'p1',
          status: 'CREATED',
          customerName: null,
          tokenNo: '12',
          itemCount: 2,
          grandTotal: 60,
          createdAt: null,
        },
        {
          purchaseId: 'p9',
          status: 'CREATED',
          customerName: 'Meera',
          tokenNo: '9',
          itemCount: 1,
          grandTotal: 140,
          createdAt: null,
        },
      ],
    });
    route.params = { bill: 'counter' };
    const r = renderScreen(<CafeOrderScreen />, { client, state: CAFE, openBill: 'p1' });
    await waitFor(() => expect(text(screen.getByTestId('order-counter-label'))).toBe('Token 12'));
    fireEvent.click(screen.getByTestId('order-more-open'));
    fireEvent.click(screen.getByTestId('order-more-open-bills'));
    expect(text(await screen.findByTestId('open-bill-p9'))).toContain('Token 9 · Meera');
    expect(text(screen.getByTestId('open-bill-p1'))).toContain('On screen now');
    fireEvent.click(screen.getByTestId('open-bill-p9'));
    await waitFor(() => expect(text(screen.getByTestId('order-counter-label'))).toBe('Token 9'));
    expect(r.storage.data.get(`sk.bill.${SHOP.shopId}`)).toBe('p9');
    fireEvent.click(screen.getByTestId('order-more-open'));
    fireEvent.click(screen.getByTestId('order-more-new'));
    await waitFor(() => expect(text(screen.getByTestId('order-counter-label'))).toBe('Counter'));
  });

  it('Clear cart asks first, then takes every line off', async () => {
    const client = fakeClient({ bill: async () => withChai(0), changeBill: async () => EMPTY });
    route.params = { bill: 'counter' };
    renderScreen(<CafeOrderScreen />, { client, state: CAFE, openBill: 'p1' });
    await screen.findByTestId('order-line-0');
    fireEvent.click(screen.getByTestId('order-more-open'));
    fireEvent.click(screen.getByTestId('order-more-clear'));
    expect(text(screen.getByTestId('order-clear'))).toContain(
      'Every item is removed from this bill.',
    );
    fireEvent.click(screen.getByTestId('order-clear-confirm'));
    await waitFor(() =>
      expect(client.changeBill).toHaveBeenCalledWith(
        expect.objectContaining({ items: [{ sellableRef: 'menu:chai', quantity: -2 }] }),
      ),
    );
  });
});

describe('Order screen: a table', () => {
  it('guest tabs, the head with captain and Food, and KOT goes back to the board with the message', async () => {
    const client = fakeClient({
      tableBoard: async () => TWO_GUESTS,
      bill: async () => ({ ...withChai(0), purchaseId: 'pb' }),
      punchKot: async () => [
        {
          kotId: 'k7',
          purchaseId: 'pb',
          kotNo: 7,
          department: 'KITCHEN',
          kind: 'ISSUE',
          lines: [],
        },
      ],
    });
    renderScreen(<TableOrder tableId="t5" groupId="gb" purchaseId="pb" />, { client, state: CAFE });
    expect(text(await screen.findByTestId('order-guests-gb'))).toBe('Guest 2 · Vikram · Not sent');
    expect(text(screen.getByTestId('order-guests-ga'))).toBe('Guest 1 · Asha · In kitchen');
    expect(text(screen.getByTestId('order-guests-+new'))).toBe('+ New guest');
    expect(text(screen.getByTestId('order-top-bar-title'))).toBe('Order');
    expect(text(screen.getByTestId('order-guest'))).toContain('T5 · Vikram');
    expect(text(screen.getByTestId('order-captain'))).toBe('Pick captain');
    expect(text(screen.getByTestId('order-food'))).toBe('Food: Not sent');
    const main = screen.getByTestId('order-main');
    await waitFor(() => expect(text(main)).toBe('KOT'));
    // Take away is a tick for this round.
    fireEvent.click(screen.getByTestId('order-take-away'));
    fireEvent.click(main);
    await waitFor(() => expect(client.punchKot).toHaveBeenCalledTimes(1));
    expect(client.punchKot.mock.calls[0][2]).toBe('TAKE_AWAY');
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalledTimes(1));
    expect(takeFlash()).toMatchObject({
      tone: 'success',
      text: 'T5 sent to kitchen',
      share: { purchaseId: 'pb', kotIds: ['k7'], bill: false },
    });
  });

  it('a paid guest is locked with the desktop’s words; + New guest starts another bill at the table', async () => {
    const client = fakeClient({
      tableBoard: async () => TWO_GUESTS,
      createBill: async () => ({ ...EMPTY, purchaseId: 'pn' }),
    });
    renderScreen(<TableOrder tableId="t5" groupId="ga" purchaseId={null} />, {
      client,
      state: CAFE,
    });
    expect(text(await screen.findByTestId('order-locked'))).toBe(
      'Asha has paid. For a new order, use + New guest.',
    );
    // Paid, food still out: the main button marks it served.
    expect(text(screen.getByTestId('order-main'))).toBe('Served');
    fireEvent.click(screen.getByTestId('order-guests-+new'));
    await waitFor(() => expect(text(screen.getByTestId('order-head'))).toBe('T5 · New guest'));
    expect(screen.queryByTestId('order-locked')).toBeNull();
    expect(text(screen.getByTestId('order-guests-+new'))).toBe('New guest');
    fireEvent.click(screen.getByTestId('order-main'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CafeMenu', {
      bill: 'table:t5:new-1',
      title: 'Add to T5',
    });
  });

  it('a guest with only a phone order: send it first on a shared table; the block is shown', async () => {
    const client = fakeClient({
      tableBoard: async () => BOARD,
      tableOrders: async () => [PHONE_ORDER],
    });
    renderScreen(<TableOrder tableId="t2" groupId="g2" purchaseId={null} />, {
      client,
      state: CAFE,
    });
    expect(text(await screen.findByTestId('order-locked'))).toBe(
      'Send the phone order to the kitchen first; then add more dishes here.',
    );
    await waitFor(() => expect(screen.getByTestId('order-phone-orders')).toBeTruthy());
    // The button is never dead: pressed, it says why nothing can be added.
    fireEvent.click(screen.getByTestId('order-main'));
    expect(navigation.navigate).not.toHaveBeenCalled();
    expect(text(screen.getByTestId('order-flash'))).toContain('Send the phone order');
  });

  it('follows a guest who was moved to another table, and goes back when the table is freed', async () => {
    let board: CafeTableBoard = BOARD;
    const client = fakeClient({
      tableBoard: async () => board,
      bill: async () => ({ ...withChai(2), purchaseId: 'p3' }),
      moveGroupToTable: async () => {
        const rahul = BOARD.tables[2].sessions[0];
        board = {
          ...BOARD,
          tables: [
            { ...BOARD.tables[0], sessions: [rahul] },
            BOARD.tables[1],
            { ...BOARD.tables[2], sessions: [] },
          ],
        };
      },
      closeSession: async () => {
        board = { ...BOARD, tables: BOARD.tables.map((tb) => ({ ...tb, sessions: [] })) };
      },
    });
    renderScreen(<TableOrder tableId="t3" groupId="g3" purchaseId="p3" />, { client, state: CAFE });
    expect(text(await screen.findByTestId('order-guest'))).toContain('T3 · Rahul');
    fireEvent.click(screen.getByTestId('order-more-open'));
    fireEvent.click(screen.getByTestId('order-more-move'));
    fireEvent.click(screen.getByTestId('move-to-t1'));
    await waitFor(() => expect(text(screen.getByTestId('order-guest'))).toContain('T1 · Rahul'));
    expect(navigation.goBack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('order-guest'));
    expect(text(screen.getByTestId('guest-sheet-title'))).toBe('T1 · Rahul');
  });

  it('Pay opens the pay sheet for the table; paid goes back to the board with the message', async () => {
    const client = fakeClient({
      tableBoard: async () => BOARD,
      bill: async () => ({ ...withChai(2), purchaseId: 'p3' }),
      cafeBill: async () => ({ ...withChai(2), purchaseId: 'p3' }),
      setBillStatus: async (request: { status: string }) => ({
        ...withChai(2),
        purchaseId: 'p3',
        status: request.status,
      }),
    });
    const drafts = memoryDraftStorage();
    drafts.files.set('cafe-pref-shareBill', 'off');
    renderScreen(<TableOrder tableId="t3" groupId="g3" purchaseId="p3" />, {
      client,
      state: CAFE,
      drafts,
    });
    const main = await screen.findByTestId('order-main');
    await waitFor(() => expect(text(main)).toBe('Pay ₹ 60'));
    fireEvent.click(main);
    expect(text(await screen.findByTestId('pay-sheet-title'))).toBe('Pay · T3 · Rahul');
    await waitFor(() => expect(text(screen.getByTestId('pay-share-bill-state'))).toBe('Off'));
    fireEvent.click(await screen.findByTestId('pay-cash'));
    fireEvent.click(screen.getByTestId('pay-confirm-cash'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalledTimes(1));
    expect(takeFlash()?.text.replace(/\u00a0/g, ' ')).toBe('T3 paid ₹ 60 · Cash');
  });
});

/** The Order screen of a table's guest, as the board opens it. */
function TableOrder({
  tableId,
  groupId,
  purchaseId,
}: {
  tableId: string;
  groupId: string | null;
  purchaseId: string | null;
}) {
  const bills = useCafeBills();
  const key = useMemo(
    () =>
      purchaseId
        ? bills.table(tableId, purchaseId)
        : groupId
        ? bills.guest(tableId, groupId)
        : bills.newGuest(tableId),
    [bills, tableId, groupId, purchaseId],
  );
  route.params = {
    bill: key,
    table: { tableId, tableName: tableId.toUpperCase(), groupId, purchaseId },
  };
  return <CafeOrderScreen />;
}

describe('table bill screens', () => {
  it('Pay for a table bill uses that bill and goes on to its Done screen', async () => {
    const client = fakeClient({
      bill: async () => withChai(2),
      setBillStatus: async () => ({ ...withChai(2), status: 'COMPLETED', invoiceNo: 'INV-9' }),
    });
    renderScreen(<CafeBillScreensForTest tableId="t3" purchaseId="p3" />, { client, state: CAFE });
    expect((await screen.findByTestId('pay-amount')).textContent).toBe('₹\u00a060.00');
    fireEvent.click(screen.getByTestId('pay-confirm'));
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('CafeDone', { bill: 'table:t3:p3' }),
    );
    expect(client.bill).toHaveBeenCalledWith('p3');
  });
});

describe('More → cafe screens', () => {
  it('Sold out: one tap per dish, saved at once', async () => {
    const client = fakeClient({
      menu: async () => MENU,
      setMenuAvailability: async () => ({ revision: 6 }),
    });
    renderScreen(<CafeSoldOutScreen />, { client, state: CAFE });
    const row = await screen.findByTestId('soldout-chai');
    expect(row.textContent).toContain('On sale');
    fireEvent.click(row);
    await waitFor(() =>
      expect(client.setMenuAvailability).toHaveBeenCalledWith([{ id: 'chai', available: false }]),
    );
    await waitFor(() =>
      expect(screen.getByTestId('soldout-chai').textContent).toContain('Sold out'),
    );
  });

  it('Throw away: ingredient, whole amount and reason, with one request id', async () => {
    const client = fakeClient({
      suggestProducts: async () => [{ id: 'milk', name: 'Toned Milk', baseUnit: 'MLT' }],
      throwAway: async () => ({
        id: 'w1',
        productName: 'Toned Milk',
        baseUnit: 'MLT',
        quantity: 500,
        deducted: 300,
        shortfall: 200,
      }),
    });
    renderScreen(<CafeThrowAwayScreen />, { client, state: CAFE });
    fireEvent.change(screen.getByTestId('waste-search'), { target: { value: 'mil' } });
    fireEvent.click(await screen.findByTestId('waste-pick-milk'));
    expect(screen.getByTestId('waste-item').textContent).toContain('Counted in millilitres');
    fireEvent.change(screen.getByTestId('waste-amount-input'), { target: { value: '500' } });
    // The button is never dead: a press says what is missing, and the pick clears it.
    expect(screen.getByTestId('waste-save').getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.click(screen.getByTestId('waste-save'));
    expect(screen.getByTestId('waste-reason-error').textContent).toBe('Choose why');
    expect(client.throwAway).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('waste-reason-SPILLED'));
    expect(screen.queryByTestId('waste-reason-error')).toBeNull();
    fireEvent.click(screen.getByTestId('waste-save'));
    await waitFor(() => expect(client.throwAway).toHaveBeenCalledTimes(1));
    expect(client.throwAway.mock.calls[0][0]).toMatchObject({
      productId: 'milk',
      quantity: 500,
      reason: 'SPILLED',
    });
    const done = await screen.findByTestId('waste-done');
    expect(done.textContent).toContain('Toned Milk: 300 ml taken off stock.');
    expect(done.textContent).toContain('count this ingredient soon');
  });

  it('Count: the shown stock is frozen per line when typed and sent as systemAtEntry', async () => {
    const client = fakeClient({
      countSheet: async () => ({
        lines: [{ productId: 'milk', name: 'Toned Milk', baseUnit: 'MLT', systemStock: 4200 }],
      }),
      saveStockCount: async () => ({
        id: 'c1',
        countedAt: null,
        lines: [
          {
            productId: 'milk',
            productName: 'Toned Milk',
            baseUnit: 'MLT',
            counted: 3900,
            loss: 300,
          },
        ],
      }),
    });
    renderScreen(<CafeCountScreen />, { client, state: CAFE });
    // Nothing typed: the button says what is needed instead of sitting pale.
    fireEvent.click(await screen.findByTestId('count-save'));
    expect(screen.getByTestId('count-problem').textContent).toContain('at least one');
    expect(client.saveStockCount).not.toHaveBeenCalled();
    fireEvent.change(await screen.findByTestId('count-line-milk-input'), {
      target: { value: '3900' },
    });
    fireEvent.click(screen.getByTestId('count-save'));
    await waitFor(() => expect(client.saveStockCount).toHaveBeenCalledTimes(1));
    expect(client.saveStockCount.mock.calls[0][0]).toMatchObject({
      lines: [{ productId: 'milk', systemAtEntry: 4200, counted: 3900 }],
    });
    expect((await screen.findByTestId('count-result-milk')).textContent).toBe(
      'Toned Milk: Loss 300 ml',
    );
  });

  it('Count is for managers only; a cashier sees why and nothing is called', async () => {
    const client = fakeClient({
      shopAccess: async () => ({
        role: 'CASHIER',
        owner: false,
        stockCorrection: { canCreate: true, canApprove: false },
      }),
    });
    renderScreen(<CafeCountScreen />, { client, state: CAFE });
    expect(await screen.findByTestId('cafe-count-denied')).toBeTruthy();
    expect(client.countSheet).not.toHaveBeenCalled();
  });

  it('Tables: switch taking orders, add a table', async () => {
    const client = fakeClient({
      cafeTables: async () => [{ id: 't1', name: 'T1', active: true }],
      updateCafeTable: async () => ({ id: 't1', name: 'T1', active: false }),
      createCafeTable: async () => ({ id: 't2', name: 'T 5', active: true }),
    });
    renderScreen(<CafeTablesScreen />, { client, state: CAFE });
    fireEvent.click(await screen.findByTestId('cafe-tables-add'));
    // Save is never dead: an empty name says so, and typing clears the message.
    fireEvent.click(screen.getByTestId('table-name-save'));
    expect(screen.getByTestId('table-name-input-error').textContent).toBe('Write the table name');
    expect(client.createCafeTable).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('table-name-input-input'), {
      target: { value: '  T   5 ' },
    });
    fireEvent.click(screen.getByTestId('table-name-save'));
    await waitFor(() => expect(client.createCafeTable).toHaveBeenCalledWith({ name: 'T 5' }));
    fireEvent.click(await screen.findByTestId('cafe-table-t1-switch'));
    await waitFor(() =>
      expect(client.updateCafeTable).toHaveBeenCalledWith('t1', { active: false }),
    );
  });

  it('Tables needs Dine In in an enforced plan; without it nothing is listed', async () => {
    const client = fakeClient({
      planEntitlements: async () => ({ planCode: 'X', features: [], enforcement: 'ENFORCE' }),
    });
    renderScreen(<CafeTablesScreen />, { client, state: CAFE });
    expect(await screen.findByTestId('cafe-tables-plan')).toBeTruthy();
    expect(client.cafeTables).not.toHaveBeenCalled();
  });
});
