import { describe, expect, it, vi } from 'vitest';

import { createShopClient } from './shopClient';
import { NotAuthenticated, type Transport } from './transport';

interface Sent {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

function setup(answer: (sent: Sent) => unknown = () => ({})) {
  const sent: Sent[] = [];
  const transport: Transport = {
    async send<T>(method: string, url: string, headers: Record<string, string>, body: unknown) {
      const call = { method, url, headers, body };
      sent.push(call);
      const value = answer(call);
      if (value instanceof Error) throw value;
      return value as T;
    },
  };
  const onSessionEnded = vi.fn();
  const client = createShopClient({
    transport,
    baseUrl: 'https://api.test/api/v1',
    token: () => 'tok',
    shopId: () => 'shop1',
    onSessionEnded,
  });
  return { client, sent, onSessionEnded };
}

describe('cafe client (wave 7)', () => {
  it('a kitchen press carries its Idempotency-Key next to the session headers', async () => {
    const { client, sent } = setup(() => []);
    await client.punchKot('p1', 'key-123', 'DINE_IN');
    expect(sent[0]).toEqual({
      method: 'POST',
      url: 'https://api.test/api/v1/cafe/purchases/p1/kots',
      headers: { Authorization: 'Bearer tok', 'X-Shop-Id': 'shop1', 'Idempotency-Key': 'key-123' },
      body: undefined,
    });
    await client.punchKot('p1', 'key-124', 'TAKE_AWAY');
    expect(sent[1].body).toEqual({ orderType: 'TAKE_AWAY' });
  });

  it('the key does not leak into the next call', async () => {
    const { client, sent } = setup(() => []);
    await client.punchKot('p1', 'k', 'DINE_IN');
    await client.billKots('p1');
    expect(sent[1].headers).toEqual({ Authorization: 'Bearer tok', 'X-Shop-Id': 'shop1' });
  });

  it('sold-out switches and table changes are PATCH calls', async () => {
    const { client, sent } = setup(() => ({ revision: 4 }));
    expect(await client.setMenuAvailability([{ id: 'd1', available: false }])).toEqual({
      revision: 4,
    });
    await client.updateCafeTable('t 1', { active: false });
    expect(sent.map((s) => [s.method, s.url, s.body])).toEqual([
      [
        'PATCH',
        'https://api.test/api/v1/shops/me/menu/availability',
        { items: [{ id: 'd1', available: false }] },
      ],
      ['PATCH', 'https://api.test/api/v1/cafe/tables/t%201', { active: false }],
    ]);
  });

  it('phone order calls use their own paths; served can be undone', async () => {
    const { client, sent } = setup(() => ({}));
    await client.sendTableOrderToKitchen('o1');
    await client.setTableOrderServed('o1', true);
    await client.setTableOrderServed('o1', false);
    await client.rejectTableOrder('o1');
    await client.payTableOrder('o1', { legs: [{ mode: 'UPI', amount: 120 }] });
    await client.refundTableOrder('o1', { mode: 'CASH', amount: 50 });
    await client.closeSession('g1');
    expect(sent.map((s) => `${s.method} ${s.url.replace('https://api.test/api/v1', '')}`)).toEqual([
      'POST /cafe/table-orders/o1/kot',
      'POST /cafe/table-orders/o1/delivered',
      'DELETE /cafe/table-orders/o1/delivered',
      'POST /cafe/table-orders/o1/reject',
      'POST /cafe/table-orders/o1/payments',
      'POST /cafe/table-orders/o1/refunds',
      'POST /cafe/table-groups/g1/close',
    ]);
  });

  it('a kitchen ticket PDF is a signed download address', () => {
    const { client } = setup();
    expect(client.kotPdf('k:1')).toEqual({
      url: 'https://api.test/api/v1/cafe/kots/k%3A1/document',
      headers: { Authorization: 'Bearer tok', 'X-Shop-Id': 'shop1', Accept: 'application/pdf' },
    });
  });

  it('empty answers read as empty lists', async () => {
    const { client } = setup(() => null);
    expect(await client.tableOrders()).toEqual([]);
    expect(await client.tableKitchen()).toEqual({ cooking: [], delivered: [] });
    expect(await client.stockCounts()).toEqual([]);
  });

  it('a 401 on a cafe call ends the session', async () => {
    const { client, onSessionEnded } = setup(() => new NotAuthenticated('expired'));
    await expect(client.tableBoard()).rejects.toBeInstanceOf(NotAuthenticated);
    expect(onSessionEnded).toHaveBeenCalledTimes(1);
  });
});
