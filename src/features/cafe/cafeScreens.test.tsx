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

describe('Orders tab', () => {
  it('shows the tables two to a row with board words, and opens a free table', async () => {
    const client = fakeClient({ tableBoard: async () => BOARD });
    renderScreen(<CafeOrdersTab />, { client, state: CAFE });
    expect((await screen.findByTestId('table-t1')).textContent).toContain('Free');
    expect(screen.getByTestId('table-t2').textContent).toContain('1 new from phone');
    expect(screen.getByTestId('table-t2').textContent).toContain('₹\u00a0280.00 to pay');
    expect(screen.getByTestId('tables-filter-needs').textContent).toContain('Needs you 1');
    fireEvent.click(screen.getByTestId('tables-filter-free'));
    expect(screen.queryByTestId('table-t2')).toBeNull();
    fireEvent.click(screen.getByTestId('table-t1'));
    expect(navigation.navigate).toHaveBeenCalledWith(
      'CafeOrder',
      expect.objectContaining({
        table: { tableId: 't1', tableName: 'T1', groupId: null, purchaseId: null },
      }),
    );
    fireEvent.click(screen.getByTestId('orders-counter'));
    expect(navigation.navigate).toHaveBeenLastCalledWith('CafeOrder', { bill: 'counter' });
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
    expect((await screen.findByTestId('dish-chai-count')).textContent).toBe('2');
    expect(screen.getByTestId('orders-menu-view-order').textContent).toContain('2 items');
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
    expect(screen.getByTestId('choice-add').textContent).toContain('₹\u00a0210.00');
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

describe('Order screen', () => {
  it('Send to kitchen presses with a key, then offers the tickets to share', async () => {
    let sent = 0;
    const client = fakeClient({
      bill: async () => withChai(sent),
      punchKot: async () => {
        sent = 2;
        return [
          {
            kotId: 'k1',
            purchaseId: 'p1',
            kotNo: 14,
            department: 'BAR',
            kind: 'ISSUE',
            lines: [],
          },
        ];
      },
    });
    route.params = { bill: 'counter' };
    const r = renderScreen(<CafeOrderScreen />, { client, state: CAFE, openBill: 'p1' });
    const main = await screen.findByTestId('order-main');
    await waitFor(() => expect(main.textContent).toBe('Send to kitchen (2)'));
    expect(screen.getByTestId('order-top-bar-title').textContent).toBe('Counter · Token 12');
    expect(screen.getByTestId('order-line-0-kitchen').textContent).toBe('Not sent yet');
    // One pinned bar: the total and the main button. Add items sits under the lines.
    expect(screen.getByTestId('order-summary-amount')).toBeTruthy();
    expect(screen.getByTestId('order-add')).toBeTruthy();
    fireEvent.click(main);
    await waitFor(() => expect(client.punchKot).toHaveBeenCalledTimes(1));
    const [purchaseId, key, orderType] = client.punchKot.mock.calls[0];
    expect([purchaseId, orderType]).toEqual(['p1', 'DINE_IN']);
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect((await screen.findByTestId('order-sent')).textContent).toContain(
      'Kitchen ticket 14 (Bar)',
    );
    await waitFor(() => expect(main.textContent).toBe('Pay ₹\u00a060.00'));
    fireEvent.click(screen.getByTestId('order-sent-action'));
    await waitFor(() =>
      expect(r.services.invoices.share).toHaveBeenCalledWith(
        { url: 'https://api.test/cafe/kots/k1/document', headers: {} },
        '14-BAR',
        'KOT',
      ),
    );
    fireEvent.click(main);
    expect(navigation.navigate).toHaveBeenCalledWith('Pay');
  });

  it("a table's phone order is sent to the kitchen with its own call", async () => {
    const client = fakeClient({
      tableOrders: async () => [PHONE_ORDER],
      sendTableOrderToKitchen: async () => ({
        order: { ...PHONE_ORDER, status: 'SENT' },
        tickets: [],
        purchaseId: 'p2',
        billError: null,
      }),
    });
    renderScreen(<TableOrder />, { client, state: CAFE });
    const card = await screen.findByTestId('phone-order-o1');
    expect(card.textContent).toContain('Phone order #7 · Sneha');
    expect(card.textContent).toContain('Waiting for you');
    expect(screen.getByTestId('order-main').getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByTestId('order-empty').textContent).toContain('Send the phone order');
    fireEvent.click(screen.getByTestId('phone-order-o1-action'));
    await waitFor(() => expect(client.sendTableOrderToKitchen).toHaveBeenCalledWith('o1'));
  });

  it('a phone payment is checked: one leg, cash handed over as cashReceived', async () => {
    const claimed = {
      ...PHONE_ORDER,
      status: 'CUSTOMER_SAYS_PAID',
      paidClaimedAt: '2026-12-31T05:00:00Z',
    };
    const client = fakeClient({
      tableOrders: async () => [claimed],
      payTableOrder: async () => ({ ...claimed, status: 'READY', paid: 60, balance: 0 }),
    });
    renderScreen(<TableOrder />, { client, state: CAFE });
    expect((await screen.findByTestId('phone-order-o1')).textContent).toContain(
      'Guest says paid at 10:30\u00a0am, check it',
    );
    fireEvent.click(screen.getByTestId('phone-order-o1-action'));
    expect((screen.getByTestId('money-amount-input') as HTMLInputElement).value).toBe('60');
    fireEvent.change(screen.getByTestId('money-handed-input'), { target: { value: '100' } });
    fireEvent.click(screen.getByTestId('money-save'));
    await waitFor(() =>
      expect(client.payTableOrder).toHaveBeenCalledWith('o1', {
        legs: [{ mode: 'CASH', amount: 60 }],
        cashReceived: 100,
      }),
    );
  });

  it('served marks every cooking order of the session; the table can then be freed', async () => {
    let cooking = [{ ...PHONE_ORDER, status: 'SENT', counter: true, id: 'c1' }];
    const client = fakeClient({
      tableKitchen: async () => ({ cooking, delivered: [] }),
      setTableOrderServed: async () => {
        cooking = [];
        return PHONE_ORDER;
      },
      closeSession: async () => undefined,
    });
    renderScreen(<TableOrder />, { client, state: CAFE });
    const main = await screen.findByTestId('order-main');
    await waitFor(() => expect(main.textContent).toBe('Served'));
    fireEvent.click(main);
    await waitFor(() => expect(client.setTableOrderServed).toHaveBeenCalledWith('c1', true));
    await waitFor(() => expect(main.textContent).toBe('Free table'));
    fireEvent.click(main);
    fireEvent.click(screen.getByTestId('order-free-confirm'));
    await waitFor(() => expect(client.closeSession).toHaveBeenCalledWith('g2'));
  });
});

/** The Order screen of table T2's guest (session g2, no bill yet), as the Tables screen opens it. */
function TableOrder() {
  const bills = useCafeBills();
  const key = useMemo(() => bills.table('t2', null), [bills]);
  route.params = {
    bill: key,
    table: { tableId: 't2', tableName: 'T2', groupId: 'g2', purchaseId: null },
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
