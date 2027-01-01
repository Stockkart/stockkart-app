/**
 * Live contract test for the cafe order pieces (parity: cafe): the guest phone order's edit, split
 * payment, move, kitchen send with its paper, stamped reprint, served and its undo, reject and hand
 * back; the kitchen note of a bill line; a round's paper; the counter's waiting list. Every request
 * is built by the app's own code (`shopClient`, `phoneOrderView`, `invoiceFiles`) and sent to a
 * real inventory-api. Skipped unless `SHOP_CONTRACT_URL` is set (same variables as `liveCafe`).
 *
 * It needs Sharma Cafe's menu and tables (`~/shop-test/seed_wave7.py`), guest ordering on with
 * several guests per table, and one free table (`python3 ~/shop-test/free_tables.py`). It writes
 * guest orders, payments, kitchen tickets and bills: point it at a throwaway stack only, and run
 * the contract files one after another (`--no-file-parallelism`).
 *
 * A server older than `origin/main` may lack `GET /cafe/counter/waiting` and the round print: a
 * 404 there passes with a note, as the app treats it as "not there".
 */
import { describe, expect, it } from 'vitest';

import type { CafeTable, CafeTableOrder, MenuItem, SellCatalog } from '../api/cafeContracts';
import { createShopClient, type ShopClient } from '../api/shopClient';
import { isNotThere } from '../api/cafeOrderCalls';
import { createTransport, ServerRefusal } from '../api/transport';
import { waitingLine, waitingName } from '../features/cafe/counter/waitingView';
import { cleanNote } from '../features/cafe/kitchen/lineNote';
import { ticketLine, ticketTitle } from '../features/cafe/kitchen/ticketsView';
import {
  billLine,
  buttonsOf,
  dueText,
  editedLines,
  handBackText,
  paperAfterSend,
  paymentRequest,
  stateOf,
} from '../features/cafe/phone/phoneOrderView';
import { waitingOrderIds } from '../features/cafe/sound/newOrderIds';
import { createBillController } from '../features/sell/billController';
import { attemptId } from '../lib/ids';
import { isMissingDownload, postDownloadBytes, type FileSource } from '../lib/invoiceFiles';
import { createSessionStore, memoryStorage } from '../state/sessionStore';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

live('inventory-api takes the cafe order requests the app builds', () => {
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

  async function freeTable(): Promise<CafeTable & { qrToken: string }> {
    const board = await client.tableBoard();
    const free = board.tables.find((t) => t.active && t.sessions.length === 0);
    if (!free) throw new Error('needs a free table: python3 ~/shop-test/free_tables.py');
    const table = (await client.cafeTables()).find((t) => t.id === free.id);
    return table as CafeTable & { qrToken: string };
  }

  /** A guest's phone sends an order through the public QR API. */
  async function guestOrder(
    table: { qrToken: string },
    guest: { name: string; phone: string },
    lines: Array<{ sellableRef: string; quantity: number; note?: string }>,
  ): Promise<string> {
    const base = (URL_ ?? '').replace(/\/api\/v1$/, '');
    const answer = await fetch(`${base}/api/public/cafe/t/${table.qrToken}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': attemptId() },
      body: JSON.stringify({ ...guest, lines }),
    });
    expect(answer.status).toBe(200);
    return ((await answer.json()) as { data: { id: string } }).data.id;
  }

  async function queued(id: string): Promise<CafeTableOrder> {
    const found = (await client.tableOrders()).find((o) => o.id === id);
    if (!found) throw new Error(`order ${id} is not in the queue`);
    return found;
  }

  /** The bytes of a POST download, as the phone fetches them. */
  const bytesOf = (source: FileSource) =>
    postDownloadBytes((input, init) => fetch(input, init), source.url, source.headers);
  const isPdf = (bytes: Uint8Array) => String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-';

  it('a guest order: edit, split payment, kitchen with its paper, reprint, served and back', async () => {
    await ready();
    const table = await freeTable();
    const chai = `menu:${dish('Masala Chai').id}`;
    const soda = `menu:${dish('Lemon Soda').id}`;
    const id = await guestOrder(table, { name: 'Pieces Guest', phone: '9845000222' }, [
      { sellableRef: chai, quantity: 2, note: 'less sugar' },
      { sellableRef: soda, quantity: 1 },
    ]);
    let order = await queued(id);
    expect(waitingOrderIds([order])).toEqual([id]);
    // The fields the block reads, as the server names them.
    expect(Array.isArray(order.paidBreakdown)).toBe(true);
    expect(['live', 'expired', 'none']).toContain(order.holdState);
    expect(order.orderType ?? 'DINE_IN').toBe('DINE_IN');
    expect(order.lines[0]).toMatchObject({ sellableRef: chai, quantity: 2, note: 'less sugar' });
    expect(['waiting', 'notPaid']).toContain(stateOf(order));

    // Edit: 3 chai, the soda removed; the note goes back as it was and the server re-prices.
    const before = order.amount ?? 0;
    const lines = editedLines(order, [3, 0]);
    expect(lines).toEqual([{ sellableRef: chai, quantity: 3, note: 'less sugar' }]);
    order = await client.editTableOrder(id, lines ?? []);
    expect(order.lines.map((l) => [l.sellableRef, l.quantity, l.note])).toEqual([
      [chai, 3, 'less sugar'],
    ]);
    expect(order.amount).not.toBe(before);
    expect(order.balance).toBe(order.amount);
    await expect(client.editTableOrder(id, [])).rejects.toBeInstanceOf(ServerRefusal);
    await expect(client.editTableOrder(id, [{ sellableRef: chai, quantity: 21 }])).rejects.toThrow(
      'Quantity must be between 1 and 20',
    );

    // The change for cash handed over is the server's.
    expect(await client.cafeCashChange(10, 50)).toEqual({ changeReturned: 40 });
    await expect(client.cafeCashChange(10, 5)).rejects.toThrow(
      'Customer paid is less than the cash due',
    );

    // Split: cash plus ONE other mode, saved together.
    const due = order.balance ?? 0;
    expect(dueText(order)).toBe(String(due));
    const split = paymentRequest({
      how: 'SPLIT',
      amount: '',
      cash: '10',
      otherMode: 'UPI',
      other: String(due - 10),
      handed: '50',
    });
    if (!('request' in split)) throw new Error('split not built');
    expect(split.request).toEqual({
      legs: [
        { mode: 'CASH', amount: 10 },
        { mode: 'UPI', amount: due - 10 },
      ],
      cashReceived: 50,
    });
    // What the server refuses, in its words: three parts, two non-cash parts, cash above the due.
    await expect(
      client.payTableOrder(id, {
        legs: [
          { mode: 'UPI', amount: 1 },
          { mode: 'CARD', amount: 1 },
        ],
      }),
    ).rejects.toThrow('A split payment is cash plus one other mode');
    await expect(
      client.payTableOrder(id, { legs: [{ mode: 'CASH', amount: due + 50 }] }),
    ).rejects.toThrow(/Cash is more than what is due/);
    order = await client.payTableOrder(id, split.request);
    expect(order.paid).toBe(due);
    expect(order.balance).toBe(0);
    expect(order.status).toBe('READY');
    expect((order.paidBreakdown ?? []).map((p) => p.mode).sort()).toEqual(['CASH', 'UPI']);
    expect(billLine(order).text).toContain('Paid ✓');
    expect(buttonsOf(order).buttons.map((b) => b.action)).toEqual(['kot', 'pay', 'edit']);

    // Accept & KOT: paid in full, so the same press makes its own bill.
    const sent = await client.sendTableOrderToKitchen(id);
    expect(sent.order.status).toBe('SENT');
    expect(sent.billError ?? null).toBeNull();
    expect(sent.tickets.length).toBeGreaterThan(0);
    const paper = paperAfterSend(order, sent, undefined);
    expect(paper).toEqual({ bill: true });
    // The order's tickets and its bill as ONE PDF, answered to a POST.
    expect(isPdf(await bytesOf(client.tableOrderPrintPdf(id, paper ?? {})))).toBe(true);
    // "Reprint KOT": stamped, without the bill.
    expect(
      isPdf(await bytesOf(client.tableOrderPrintPdf(id, { bill: false, reprint: true }))),
    ).toBe(true);

    // A ticket printed again: POST with an Idempotency-Key answers the stamped PDF.
    const ticket = sent.tickets[0]!;
    expect(isPdf(await bytesOf(client.kotReprintPdf(ticket.kotId, attemptId())))).toBe(true);
    const withoutKey = client.kotReprintPdf(ticket.kotId, '');
    await expect(bytesOf(withoutKey)).rejects.toBeInstanceOf(ServerRefusal);
    const listed = (await client.billKots(sent.purchaseId ?? '')).find(
      (k) => k.kotId === ticket.kotId,
    );
    expect(listed?.reprintCount ?? 0).toBeGreaterThan(0);
    expect(ticketTitle(ticket)).toContain(`KOT ${ticket.kotNo}`);
    expect(ticketLine(listed ?? ticket)).toContain('printed again');

    // Served and "Not served yet".
    const served = await client.setTableOrderServed(id, true);
    expect(served.deliveredAt).toBeTruthy();
    expect(buttonsOf(served).more.map((b) => b.action)).toContain('undo');
    expect((await client.setTableOrderServed(id, false)).deliveredAt ?? null).toBeNull();
    await client.setTableOrderServed(id, true);
    // Billed: money goes back only as a return.
    await expect(client.refundTableOrder(id, { mode: 'CASH', amount: 1 })).rejects.toThrow(
      /already billed/,
    );
    if (sent.order.groupId) await client.closeSession(sent.order.groupId).catch(() => undefined);
  });

  it('a second guest at the table: move, part payment, reject with a reason, hand back', async () => {
    await ready();
    const table = await freeTable();
    const chai = `menu:${dish('Masala Chai').id}`;
    const firstId = await guestOrder(table, { name: 'Guest One', phone: '9845000333' }, [
      { sellableRef: chai, quantity: 1 },
    ]);
    const secondId = await guestOrder(table, { name: 'Guest Two', phone: '9845000444' }, [
      { sellableRef: chai, quantity: 2 },
    ]);
    const first = await queued(firstId);
    let second = await queued(secondId);
    expect(second.groupId).not.toBe(first.groupId);

    // Move to another guest: only to a session at the same table.
    second = await client.moveTableOrder(secondId, first.groupId ?? '');
    expect(second.groupId).toBe(first.groupId);
    await expect(
      client.moveTableOrder(secondId, '000000000000000000000000'),
    ).rejects.toBeInstanceOf(ServerRefusal);

    // A part payment, then "Payment not received": reject with the reason, hand the money back.
    second = await client.payTableOrder(secondId, { legs: [{ mode: 'UPI', amount: 20 }] });
    expect(second.paid).toBe(20);
    const rejected = await client.rejectTableOrder(secondId, 'Payment not received');
    expect(rejected.status).toBe('REJECTED');
    expect(rejected.rejectReason).toBe('Payment not received');
    expect(stateOf(rejected)).toBe('rejected');
    expect(buttonsOf(rejected).buttons.map((b) => b.action)).toEqual(['refund']);
    expect(handBackText(rejected)).toBe('20');
    await expect(client.refundTableOrder(secondId, { mode: 'UPI', amount: 21 })).rejects.toThrow(
      "Can't hand back more than was paid",
    );
    const back = await client.refundTableOrder(secondId, { mode: 'UPI', amount: 20 });
    expect(back.paid).toBe(0);
    // A rejected order takes no edit.
    await expect(
      client.editTableOrder(secondId, [{ sellableRef: chai, quantity: 1 }]),
    ).rejects.toThrow(/already rejected/);

    await client.rejectTableOrder(firstId);
    if (first.groupId) await client.closeSession(first.groupId).catch(() => undefined);
  });

  it("a table bill: a line's kitchen note until it is sent, then the round's paper", async () => {
    await ready();
    const board = await client.tableBoard();
    const free = board.tables.find((t) => t.active && t.sessions.length === 0);
    if (!free) throw new Error('needs a free table: python3 ~/shop-test/free_tables.py');
    const bill = createBillController({
      client,
      store: createSessionStore(memoryStorage()),
      shopId: shopId ?? '',
      businessType: 'cafe',
      table: { tableId: free.id, purchaseId: null },
    });
    await bill.restore();
    const ref = `menu:${dish('Masala Chai').id}`;
    await bill.addDish(ref);
    const purchaseId = bill.state().bill?.purchaseId ?? '';
    const line = bill.state().bill?.items.find((l) => l.sellableRef === ref);
    if (!line?.sellableRef) throw new Error('the dish is not on the bill');

    const note = cleanNote('  less sugar\n');
    let after = await client.setLineNote(purchaseId, {
      sellableRef: line.sellableRef,
      lineRef: line.lineRef,
      note,
    });
    expect(after.items.find((l) => l.sellableRef === ref)?.note).toBe('less sugar');
    // Longer than 120 letters is cut by the server; an empty note takes it off.
    after = await client.setLineNote(purchaseId, {
      sellableRef: line.sellableRef,
      lineRef: line.lineRef,
      note: 'x'.repeat(130),
    });
    expect(after.items.find((l) => l.sellableRef === ref)?.note).toHaveLength(120);
    after = await client.setLineNote(purchaseId, {
      sellableRef: line.sellableRef,
      lineRef: line.lineRef,
      note: '',
    });
    expect(after.items.find((l) => l.sellableRef === ref)?.note ?? null).toBeNull();
    await client.setLineNote(purchaseId, {
      sellableRef: line.sellableRef,
      lineRef: line.lineRef,
      note,
    });

    const tickets = await client.punchKot(purchaseId, attemptId(), 'DINE_IN');
    expect(tickets.length).toBeGreaterThan(0);
    expect(tickets[0]?.lines[0]?.note).toBe('less sugar');
    // Once the whole line is with the kitchen no ticket would carry the note: refused.
    await expect(
      client.setLineNote(purchaseId, {
        sellableRef: line.sellableRef,
        lineRef: line.lineRef,
        note: 'no sugar',
      }),
    ).rejects.toThrow(/already with the kitchen/);

    // The round's paper as one PDF; a server without the call answers 404 (the app falls back).
    const kotIds = tickets.map((k) => k.kotId);
    try {
      expect(isPdf(await bytesOf(client.roundPrintPdf(purchaseId, kotIds, false)))).toBe(true);
      await expect(
        bytesOf(client.roundPrintPdf(purchaseId, ['000000000000000000000000'], false)),
      ).rejects.toThrow('A kitchen ticket is not on this bill');
    } catch (error) {
      if (!isMissingDownload(error)) throw error;
      console.warn('note: this server has no POST /cafe/purchases/{id}/print (404)');
    }

    await bill.reload();
    expect((await bill.pay('ONLINE')).status).toBe('COMPLETED');
    // Paid: the same call now adds the bill after the tickets.
    try {
      expect(isPdf(await bytesOf(client.roundPrintPdf(purchaseId, kotIds, true)))).toBe(true);
    } catch (error) {
      if (!isMissingDownload(error)) throw error;
    }
    const kitchen = await client.tableKitchen();
    for (const o of kitchen.cooking.filter((k) => k.purchaseId === purchaseId)) {
      await client.setTableOrderServed(o.id, true);
    }
    const session = (await client.tableBoard()).tables
      .find((t) => t.id === free.id)
      ?.sessions.find((s) => s.purchaseId === purchaseId);
    if (session) await client.closeSession(session.groupId).catch(() => undefined);
  });

  it('the counter: paid bills waiting for food, Served and its undo (404 on an older server)', async () => {
    await ready();
    const bill = createBillController({
      client,
      store: createSessionStore(memoryStorage()),
      shopId: shopId ?? '',
      businessType: 'cafe',
    });
    await bill.addDish(`menu:${dish('Masala Chai').id}`);
    const purchaseId = bill.state().bill?.purchaseId ?? '';
    await client.punchKot(purchaseId, attemptId(), 'TAKE_AWAY');
    await bill.reload();
    expect((await bill.pay('CASH')).status).toBe('COMPLETED');

    let waiting;
    try {
      waiting = await client.counterWaiting();
    } catch (error) {
      // Not there on this server: the strip draws nothing and nobody is signed out.
      expect(isNotThere(error)).toBe(true);
      console.warn('note: this server has no GET /cafe/counter/waiting (404)');
      const served = await client.setCounterServed(purchaseId, true).catch((e: unknown) => e);
      expect(isNotThere(served)).toBe(true);
      return;
    }
    const mine = waiting.find((w) => w.purchaseId === purchaseId);
    expect(mine).toBeTruthy();
    if (!mine) return;
    expect(mine.takeAway).toBe(true);
    expect(mine.itemCount).toBe(1);
    expect(mine.paymentMethod).toBe('CASH');
    expect(waitingName(mine)).toMatch(/^Token /);
    expect(waitingLine(mine)).toContain('1 item');
    await client.setCounterServed(purchaseId, true);
    expect((await client.counterWaiting()).some((w) => w.purchaseId === purchaseId)).toBe(false);
    await client.setCounterServed(purchaseId, false);
    expect((await client.counterWaiting()).some((w) => w.purchaseId === purchaseId)).toBe(true);
    await client.setCounterServed(purchaseId, true);
  });
});
