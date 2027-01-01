/** Parity: cafe (order pieces). The requests of `cafeOrderCalls.ts`, as the server takes them. */
import { describe, expect, it } from 'vitest';

import { isNotThere } from './cafeOrderCalls';
import { createShopClient } from './shopClient';
import { NotReachable, ServerRefusal, type Transport } from './transport';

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
      return answer(call) as T;
    },
  };
  const client = createShopClient({
    transport,
    baseUrl: 'https://api.test/api/v1',
    token: () => 'tok',
    shopId: () => 'shop1',
    onSessionEnded: () => undefined,
  });
  return { client, sent };
}

const SIGNED = { Authorization: 'Bearer tok', 'X-Shop-Id': 'shop1' };

describe('cafe order calls', () => {
  it('an edit replaces the lines with PATCH', async () => {
    const { client, sent } = setup();
    await client.editTableOrder('o 1', [{ sellableRef: 'menu:chai', quantity: 2, note: 'hot' }]);
    expect(sent[0]).toMatchObject({
      method: 'PATCH',
      url: 'https://api.test/api/v1/cafe/table-orders/o%201',
      body: { lines: [{ sellableRef: 'menu:chai', quantity: 2, note: 'hot' }] },
    });
  });

  it('a move names the other guest’s session', async () => {
    const { client, sent } = setup();
    await client.moveTableOrder('o1', 'g2');
    expect(sent[0]).toMatchObject({
      method: 'POST',
      url: 'https://api.test/api/v1/cafe/table-orders/o1/move',
      body: { groupId: 'g2' },
    });
  });

  it('an order’s paper is a signed binary POST; `reprint` is left out unless it is said', () => {
    const { client, sent } = setup();
    expect(client.tableOrderPrintPdf('o1')).toEqual({
      url: 'https://api.test/api/v1/cafe/table-orders/o1/print?bill=true',
      headers: { ...SIGNED, Accept: 'application/pdf' },
      method: 'POST',
    });
    expect(client.tableOrderPrintPdf('o1', { bill: false, reprint: true }).url).toBe(
      'https://api.test/api/v1/cafe/table-orders/o1/print?bill=false&reprint=true',
    );
    expect(client.tableOrderPrintPdf('o1', { bill: true, reprint: false }).url).toBe(
      'https://api.test/api/v1/cafe/table-orders/o1/print?bill=true&reprint=false',
    );
    expect(sent).toEqual([]);
  });

  it('a stamped reprint carries its Idempotency-Key next to the session headers', () => {
    const { client } = setup();
    expect(client.kotReprintPdf('k/1', 'key-9')).toEqual({
      url: 'https://api.test/api/v1/cafe/kots/k%2F1/reprint',
      headers: { ...SIGNED, 'Idempotency-Key': 'key-9', Accept: 'application/pdf' },
      method: 'POST',
    });
  });

  it('a round’s paper repeats `kotIds` and says whether the bill is wanted', () => {
    const { client } = setup();
    expect(client.roundPrintPdf('p1', ['k1', 'k2'], true).url).toBe(
      'https://api.test/api/v1/cafe/purchases/p1/print?kotIds=k1&kotIds=k2&bill=true',
    );
    expect(client.roundPrintPdf('p1', [], false).url).toBe(
      'https://api.test/api/v1/cafe/purchases/p1/print?bill=false',
    );
  });

  it('a line note names the line by its ref when it has one', async () => {
    const { client, sent } = setup();
    await client.setLineNote('p1', { sellableRef: 'menu:chai', lineRef: 'l1', note: 'less sugar' });
    await client.setLineNote('p1', { sellableRef: 'menu:chai', lineRef: null, note: '' });
    expect(sent[0]).toMatchObject({
      method: 'PUT',
      url: 'https://api.test/api/v1/cafe/purchases/p1/line-note',
      body: { sellableRef: 'menu:chai', lineRef: 'l1', note: 'less sugar' },
    });
    expect(sent[1]?.body).toEqual({ sellableRef: 'menu:chai', note: '' });
  });

  it('the counter’s waiting list, Served and its undo', async () => {
    const { client, sent } = setup((call) => (call.method === 'GET' ? null : {}));
    expect(await client.counterWaiting()).toEqual([]);
    await client.setCounterServed('p1', true);
    await client.setCounterServed('p1', false);
    expect(sent.map((s) => `${s.method} ${s.url.replace('https://api.test/api/v1', '')}`)).toEqual([
      'GET /cafe/counter/waiting',
      'POST /cafe/counter/p1/served',
      'DELETE /cafe/counter/p1/served',
    ]);
  });

  it('the change for cash handed over is asked, never worked out here', async () => {
    const { client, sent } = setup(() => ({ changeReturned: 140 }));
    expect(await client.cafeCashChange(360, 500)).toEqual({ changeReturned: 140 });
    expect(sent[0]).toMatchObject({
      method: 'POST',
      url: 'https://api.test/api/v1/cart/cash-change',
      body: { cashDue: 360, cashReceived: 500 },
    });
  });

  it('"not there" is a 404 of either kind, and nothing else', () => {
    expect(isNotThere(new ServerRefusal(404, 'Not Found'))).toBe(true);
    expect(isNotThere(new NotReachable('BAD_ANSWER', 404))).toBe(true);
    expect(isNotThere(new ServerRefusal(400, 'No'))).toBe(false);
    expect(isNotThere(new NotReachable('SERVER_ERROR', 503))).toBe(false);
    expect(isNotThere(new NotReachable('CONNECTION'))).toBe(false);
    expect(isNotThere(new Error('x'))).toBe(false);
  });
});
