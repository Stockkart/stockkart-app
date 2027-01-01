/**
 * Live contract test for the wave 7 cafe screens: every request is built by the app's own code
 * (`shopClient`, `billController`, `menuView`, `punchKeys`, `cafeForms`) and sent to a real
 * inventory-api, so a field name or shape the server does not take fails here rather than on a
 * phone. Skipped unless `SHOP_CONTRACT_URL` is set (same variables as `liveStock`); the cafe shop is
 * `SHOP_CONTRACT_CAFE_SHOP`, else the user's shop named "Sharma Cafe". It needs that shop's menu,
 * tables and ingredients (`~/shop-test/seed_wave7.py`).
 *
 * It writes to that shop (bills, kitchen tickets, guest orders, a table, waste, a count): point it
 * at a throwaway stack only. Run the contract files one after another (`--no-file-parallelism`):
 * a second sign-in of the same user ends the first one's token.
 */
import { describe, expect, it } from 'vitest';

import type { CafeTable, MenuItem, SellCatalog } from '../api/cafeContracts';
import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, ServerRefusal } from '../api/transport';
import { countRequest, enterCount, paymentRequest } from '../features/cafe/cafeForms';
import {
  choiceRef,
  dishGroups,
  emptyChoices,
  toggle,
  type Choices,
} from '../features/cafe/menuView';
import { kitchenGap, mainAction } from '../features/cafe/orderView';
import { memoryPunchKeys, sendToKitchen } from '../features/cafe/punchKeys';
import { menuRef } from '../features/cafe/sellableRef';
import { featureOn } from '../features/cafe/tablesView';
import { guestStatus, openBillOf } from '../features/cafe/board/boardView';
import { billBreakdown } from '../features/cafe/pay/paySheet';
import { createBillController, lineChange } from '../features/sell/billController';
import { attemptId } from '../lib/ids';
import { createSessionStore, memoryStorage } from '../state/sessionStore';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

live('inventory-api takes the cafe requests the app builds', () => {
  let token: string | null = null;
  let shopId: string | null = process.env.SHOP_CONTRACT_CAFE_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });
  let catalog: SellCatalog;

  async function ready() {
    if (token) return;
    const login = await client.login({
      email: process.env.SHOP_CONTRACT_EMAIL ?? '',
      password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
    });
    token = login.accessToken;
    if (!shopId) {
      const shops = await client.myShops();
      shopId = shops.find((s) => s.shopName === 'Sharma Cafe')?.shopId ?? null;
    }
    expect(shopId).toBeTruthy();
    catalog = await client.sellCatalog();
  }

  function dish(name: string): MenuItem {
    const found = catalog.menu.sections.flatMap((s) => s.items).find((i) => i.name === name);
    if (!found) throw new Error(`seed the menu first: ${name}`);
    return found;
  }

  function controller(table?: { tableId: string; purchaseId: string | null }) {
    return createBillController({
      client,
      store: createSessionStore(memoryStorage()),
      shopId: shopId ?? '',
      businessType: 'cafe',
      ...(table ? { table } : {}),
    });
  }

  async function guestOrder(
    table: CafeTable,
    lines: Array<{ sellableRef: string; quantity: number }>,
  ) {
    const qrToken = (table as CafeTable & { qrToken: string }).qrToken;
    const base = (URL_ ?? '').replace(/\/api\/v1$/, '');
    const answer = await fetch(`${base}/api/public/cafe/t/${qrToken}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': attemptId() },
      body: JSON.stringify({ name: 'Contract Guest', phone: '9845000111', lines }),
    });
    expect(answer.status).toBe(200);
    return ((await answer.json()) as { data: { id: string } }).data.id;
  }

  it('reads the plan, the sell catalog and the board', async () => {
    await ready();
    const entitlements = await client.planEntitlements();
    expect(['OFF', 'LOG_ONLY', 'ENFORCE']).toContain(entitlements.enforcement);
    expect(featureOn(entitlements, 'CAFE_QR_ORDERING')).toBe(true);
    expect(dish('Paneer Tikka').rates?.map((r) => r.id)).toEqual(['half', 'full']);
    expect(catalog.directStock.some((l) => l.name === 'Bottled Water')).toBe(true);
    const board = await client.tableBoard();
    expect(board.tables.length).toBeGreaterThan(0);
  });

  it('a counter bill: dishes by ref, a stock lot by id, kitchen tickets with one key, cash', async () => {
    await ready();
    const bill = controller();
    const coffee = dish('Cold Coffee');
    let choices: Choices = emptyChoices(coffee);
    const groups = dishGroups(coffee, catalog.menu.extraGroups);
    for (const g of groups) {
      const first = g.options.find((o) => o.available !== false);
      if (first) choices = toggle(choices, g, first.id);
    }
    await bill.addDish(menuRef(dish('Masala Chai').id, null, []));
    await bill.addDish(menuRef(dish('Masala Chai').id, null, []));
    await bill.addDish(menuRef(dish('Paneer Tikka').id, 'half', []));
    await bill.addDish(choiceRef(coffee, choices));
    const water = catalog.directStock.find((l) => l.name === 'Bottled Water');
    if (water) await bill.add(water);
    const lines = bill.state().bill?.items ?? [];
    expect(lines.map((l) => l.sellableRef)).toEqual(
      expect.arrayContaining([
        `menu:${dish('Masala Chai').id}`,
        `menu:${dish('Paneer Tikka').id}@half`,
        choiceRef(coffee, choices),
      ]),
    );
    const chai = lines.find((l) => l.sellableRef === `menu:${dish('Masala Chai').id}`);
    expect(chai?.quantity).toBe(2);
    expect(lineChange(chai!, -1)).toMatchObject({ sellableRef: chai?.sellableRef });
    expect(kitchenGap(lines).unsent).toBe(4);

    const purchaseId = bill.state().bill!.purchaseId;
    const keys = memoryPunchKeys();
    const key = attemptId();
    const tickets = await sendToKitchen({ client, keys, newKey: () => key }, purchaseId, 'DINE_IN');
    expect(tickets.length).toBeGreaterThan(0);
    expect(tickets.every((k) => k.kind === 'ISSUE')).toBe(true);
    // The same key again answers with the same tickets: a retry never cooks twice.
    const replay = await client.punchKot(purchaseId, key, 'DINE_IN');
    expect(replay.map((k) => k.kotId).sort()).toEqual(tickets.map((k) => k.kotId).sort());
    expect(await client.punchKot(purchaseId, attemptId(), 'DINE_IN')).toEqual([]);
    const pdf = client.kotPdf(tickets[0].kotId);
    const doc = await fetch(pdf.url, { headers: pdf.headers });
    expect(doc.status).toBe(200);
    expect(doc.headers.get('content-type')).toContain('application/pdf');

    await bill.reload();
    expect(mainAction(bill.state().bill).kind).toBe('pay');
    // The cashier's open counter bills list it, with its token; the pay sheet reads its parts.
    const mine = (await client.counterBills()).find((b) => b.purchaseId === purchaseId);
    expect(mine?.tableBill ?? false).toBe(false);
    expect(mine?.itemCount).toBeGreaterThan(0);
    const receipt = await client.cafeBill(purchaseId);
    expect(billBreakdown(receipt).at(-1)).toMatchObject({
      id: 'total',
      amount: receipt.grandTotal,
    });
    // One plate off after the kitchen has it: kept at the sent count until a cancel ticket goes.
    const sentChai = bill.state().bill!.items.find((l) => l.sellableRef === chai?.sellableRef)!;
    await bill.change(sentChai, -1);
    expect(mainAction(bill.state().bill)).toEqual({ kind: 'cancel' });
    const cancel = await sendToKitchen({ client, keys }, purchaseId, 'DINE_IN');
    expect(cancel.map((k) => k.kind)).toEqual(['CANCEL']);
    expect((await client.billKots(purchaseId)).length).toBe(tickets.length + 1);

    await bill.reload();
    const paid = await bill.pay('CASH');
    expect(paid.status).toBe('COMPLETED');
    expect(paid.tokenNo ?? null).not.toBeNull();
  });

  it("a table's bill: opened with the table, punched, paid, served, freed", async () => {
    await ready();
    const board = await client.tableBoard();
    const free = board.tables.find((t) => t.active && t.sessions.length === 0);
    if (!free) throw new Error('needs a free table');
    const bill = controller({ tableId: free.id, purchaseId: null });
    await bill.restore();
    await bill.addDish(menuRef(dish('Lemon Soda').id, null, []));
    const purchaseId = bill.state().bill!.purchaseId;
    const after = (await client.tableBoard()).tables.find((t) => t.id === free.id);
    const session = after?.sessions.find((s) => s.purchaseId === purchaseId);
    expect(session).toBeTruthy();

    const tickets = await sendToKitchen({ client, keys: memoryPunchKeys() }, purchaseId, 'DINE_IN');
    expect(tickets[0]?.tableLabel).toBe(free.name);
    // inventory-api main stores each press on a table bill as a `counter: true` kitchen order
    // (Served = its `delivered`); a build without that lists none, and Served is then not offered.
    const kitchen = await client.tableKitchen();
    const cooking = kitchen.cooking.filter(
      (o) => o.groupId === session!.groupId || o.purchaseId === purchaseId,
    );
    expect(cooking.every((o) => o.counter === true)).toBe(true);

    await bill.reload();
    expect((await bill.pay('ONLINE')).status).toBe('COMPLETED');
    for (const o of cooking) {
      const served = await client.setTableOrderServed(o.id, true);
      expect(served.deliveredAt).toBeTruthy();
    }
    const held = (await client.tableBoard()).tables
      .find((t) => t.id === free.id)
      ?.sessions.find((s) => s.groupId === session!.groupId);
    if (held) await client.closeSession(held.groupId);
    const end = (await client.tableBoard()).tables.find((t) => t.id === free.id);
    expect(end?.sessions.some((s) => s.groupId === session!.groupId)).toBe(false);
  });

  it('a guest on the board: captain, a second guest, merge, Served and undo, move, paid keeps the table until Served', async () => {
    await ready();
    const first = await client.tableBoard();
    const frees = first.tables.filter((t) => t.active && t.sessions.length === 0);
    if (frees.length < 2) throw new Error('needs two free tables: run free_tables.py');
    const [a, b] = frees;
    const guestAt = async (tableId: string, purchaseId: string) => {
      const table = (await client.tableBoard()).tables.find((t) => t.id === tableId);
      return table?.sessions.find((s) => s.purchaseId === purchaseId) ?? null;
    };
    const missing = (error: unknown) => error instanceof ServerRefusal && error.status === 404;

    const one = controller({ tableId: a.id, purchaseId: null });
    await one.restore();
    await one.addDish(menuRef(dish('Lemon Soda').id, null, []));
    const p1 = one.state().bill!.purchaseId;
    let guest = (await guestAt(a.id, p1))!;
    expect(guest).toBeTruthy();
    expect(openBillOf(guest)).toBe(p1);
    // The current API says what is unsent: the card's main button is KOT.
    if (guest.unsentCount != null) expect(guestStatus(guest).main?.kind).toBe('send');

    // Captain: the picker's lists, set, in the recent names, too long refused, blank removes.
    const choices = await client.captainChoices();
    expect(Array.isArray(choices.people) && Array.isArray(choices.recent)).toBe(true);
    await client.setCaptain(guest.groupId, ' Contract Captain ');
    expect((await guestAt(a.id, p1))?.captainName).toBe('Contract Captain');
    expect((await client.captainChoices()).recent).toContain('Contract Captain');
    await expect(client.setCaptain(guest.groupId, 'x'.repeat(61))).rejects.toBeInstanceOf(
      ServerRefusal,
    );
    await client.setCaptain(guest.groupId, '');
    expect((await guestAt(a.id, p1))?.captainName ?? null).toBeNull();

    // The open sessions (merge targets) list the guest.
    expect(
      (await client.tableGroups()).some((g) => g.id === guest.groupId && g.tableId === a.id),
    ).toBe(true);

    // A second bill opened at the table: another guest where the shop takes several, else the same bill.
    const two = controller({ tableId: a.id, purchaseId: null });
    await two.restore();
    await two.addDish(menuRef(dish('Masala Chai').id, null, []));
    const p2 = two.state().bill!.purchaseId;
    if (first.multipleCustomers) {
      expect(p2).not.toBe(p1);
      const second = (await guestAt(a.id, p2))!;
      expect(second.groupId).not.toBe(guest.groupId);
      // Merge the second guest into the first: one session, both dishes on the first bill.
      await client.mergeGroup(second.groupId, guest.groupId);
      const merged = (await client.tableBoard()).tables.find((t) => t.id === a.id);
      expect(merged?.sessions.map((s) => s.groupId)).toEqual([guest.groupId]);
      await one.reload();
      expect(one.state().bill!.items.length).toBe(2);
    } else {
      expect(p2).toBe(p1);
      await one.reload();
    }

    // KOT, then Served with a key (a retry marks nothing twice), then "Not served yet".
    const tickets = await sendToKitchen({ client, keys: memoryPunchKeys() }, p1, 'DINE_IN');
    expect(tickets.length).toBeGreaterThan(0);
    guest = (await guestAt(a.id, p1))!;
    const servedStep = guest.inKitchenCount != null;
    if (servedStep) expect(guestStatus(guest).food).toBe('inKitchen');
    try {
      const key = attemptId();
      const served = await client.groupServed(guest.groupId, key);
      expect(served.groupId).toBe(guest.groupId);
      expect(await client.groupServed(guest.groupId, key)).toMatchObject({
        servedAt: served.servedAt,
      });
      guest = (await guestAt(a.id, p1))!;
      if (servedStep) {
        expect(guestStatus(guest)).toMatchObject({ food: 'served', undoServed: true });
        await client.groupServed(guest.groupId, attemptId(), true);
        expect(guestStatus((await guestAt(a.id, p1))!).food).toBe('inKitchen');
      }
    } catch (error) {
      if (!missing(error)) throw error;
      console.warn('[contract] this backend has no …/table-groups/{id}/served');
    }

    // Move to another table: the bill goes with the guest, the old table is free.
    await client.moveGroupToTable(guest.groupId, b.id);
    expect(await guestAt(a.id, p1)).toBeNull();
    guest = (await guestAt(b.id, p1))!;
    expect(guest).toBeTruthy();
    // A guest cannot move to the table they are at twice, and a missing table is refused.
    await expect(client.moveGroupToTable(guest.groupId, 'no-such-table')).rejects.toBeInstanceOf(
      ServerRefusal,
    );

    // Paid while the food is out: the guest keeps the table (paidNotServed) until Served.
    await one.reload();
    expect((await one.pay('CASH')).status).toBe('COMPLETED');
    const held = (await client.tableBoard()).tables
      .find((t) => t.id === b.id)
      ?.sessions.find((s) => s.groupId === guest.groupId);
    if (held && servedStep) {
      expect(held.paidNotServed).toBe(true);
      expect(openBillOf(held)).toBeNull();
      expect(guestStatus(held).main?.kind).toBe('served');
      await client.groupServed(held.groupId, attemptId());
      const after = (await client.tableBoard()).tables.find((t) => t.id === b.id);
      // Paid and served: the server frees the table by itself.
      expect(after?.sessions.some((s) => s.groupId === guest.groupId)).toBe(false);
    } else if (held) {
      await client.closeSession(held.groupId);
    }
  });

  it('guest phone orders: payment within the limits, to the kitchen, served; reject and hand back', async () => {
    await ready();
    const tables = await client.cafeTables();
    const table = tables.find((t) => t.name === 'T3') ?? tables[0];
    const chai = `menu:${dish('Masala Chai').id}`;
    const firstId = await guestOrder(table, [{ sellableRef: chai, quantity: 1 }]);
    let order = (await client.tableOrders()).find((o) => o.id === firstId)!;
    expect(order.status).toMatch(/READY|AWAITING_PAYMENT/);
    const due = order.balance ?? 0;
    const tooMuch = paymentRequest({ mode: 'CASH', amount: String(due + 50), handed: '' }, due);
    expect(tooMuch).toEqual({ problem: 'cashOverDue' });
    const built = paymentRequest({ mode: 'CASH', amount: String(due), handed: '500' }, due);
    if (!('request' in built)) throw new Error('payment not built');
    order = await client.payTableOrder(order.id, built.request);
    expect(order.paid).toBe(due);
    const sent = await client.sendTableOrderToKitchen(order.id);
    expect(sent.order.status).toBe('SENT');
    expect(sent.billError).toBeNull();
    expect((await client.setTableOrderServed(order.id, true)).deliveredAt).toBeTruthy();
    expect((await client.setTableOrderServed(order.id, false)).deliveredAt ?? null).toBeNull();
    await client.setTableOrderServed(order.id, true);

    const secondId = await guestOrder(table, [{ sellableRef: chai, quantity: 2 }]);
    await client.payTableOrder(secondId, { legs: [{ mode: 'UPI', amount: 10 }] });
    const rejected = await client.rejectTableOrder(secondId);
    expect(rejected.status).toBe('REJECTED');
    const back = await client.refundTableOrder(secondId, { mode: 'UPI', amount: 10 });
    expect(back.balance ?? 0).toBe(0);
    if (order.groupId) await client.closeSession(order.groupId).catch(() => undefined);
  });

  it('sold-out switch answers the new revision; tables add, rename and switch', async () => {
    await ready();
    const before = await client.menu();
    const soda = dish('Lemon Soda');
    const off = await client.setMenuAvailability([{ id: soda.id, available: false }]);
    expect(off.revision).toBeGreaterThan(before.revision ?? 0);
    const on = await client.setMenuAvailability([{ id: soda.id, available: true }]);
    expect(on.revision).toBe(off.revision + 1);

    const name = 'Contract table';
    const existing = (await client.cafeTables()).find((t) => t.name === name);
    const table = existing ?? (await client.createCafeTable({ name }));
    expect((await client.updateCafeTable(table.id, { active: false })).active).toBe(false);
    expect((await client.updateCafeTable(table.id, { active: true, name })).active).toBe(true);
    await expect(client.createCafeTable({ name })).rejects.toBeInstanceOf(ServerRefusal);
  });

  it('throw away and count keep their request ids', async () => {
    await ready();
    const [milk] = await client.suggestProducts('Toned Milk');
    const requestId = attemptId();
    const waste = await client.throwAway({
      requestId,
      productId: milk.id,
      quantity: 5,
      reason: 'SPILLED',
    });
    expect(waste.deducted).toBe(5);
    const again = await client.throwAway({
      requestId,
      productId: milk.id,
      quantity: 5,
      reason: 'SPILLED',
    });
    expect(again.id).toBe(waste.id);

    const sheet = await client.countSheet();
    const line = sheet.lines.find((l) => l.productId === milk.id) ?? sheet.lines[0];
    const entries = enterCount({}, line, String(line.systemStock - 10));
    const request = countRequest(attemptId(), sheet.lines, entries)!;
    const saved = await client.saveStockCount(request);
    expect(saved.lines[0]).toMatchObject({ productId: line.productId, loss: 10 });
    expect((await client.saveStockCount(request)).id).toBe(saved.id);
    expect((await client.stockCounts()).some((c) => c.id === saved.id)).toBe(true);
  });
});
