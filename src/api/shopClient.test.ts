import { describe, expect, it, vi } from 'vitest';

import { createShopClient, SEARCH_PAGE_SIZE } from './shopClient';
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
  let token: string | null = 'tok';
  let shop: string | null = 'shop1';
  const client = createShopClient({
    transport,
    baseUrl: 'https://api.test/api/v1',
    token: () => token,
    shopId: () => shop,
    onSessionEnded,
  });
  return {
    client,
    sent,
    onSessionEnded,
    signOut: () => {
      token = null;
      shop = null;
    },
  };
}

describe('shopClient', () => {
  it('signed-in calls carry the Bearer token and X-Shop-Id', async () => {
    const { client, sent } = setup(() => ({ verticalId: 'grocery' }));
    await client.shopSchema();
    expect(sent[0]).toMatchObject({
      method: 'GET',
      url: 'https://api.test/api/v1/shops/me/schema',
      headers: { Authorization: 'Bearer tok', 'X-Shop-Id': 'shop1' },
    });
  });

  it('sends no headers it does not have', async () => {
    const { client, sent, signOut } = setup(() => ({ data: [] }));
    signOut();
    await client.myShops();
    expect(sent[0].headers).toEqual({});
  });

  it('login sends no session headers and a 401 there is not a session end', async () => {
    const { client, sent, onSessionEnded } = setup(
      () => new NotAuthenticated('Invalid email or password'),
    );
    await expect(client.login({ email: 'a@b.in', password: 'x' })).rejects.toThrow(
      'Invalid email or password',
    );
    expect(sent[0].headers).toEqual({});
    expect(onSessionEnded).not.toHaveBeenCalled();
  });

  it('a 401 on a signed-in call ends the session and still throws', async () => {
    const { client, onSessionEnded } = setup(() => new NotAuthenticated('Session expired'));
    await expect(client.dashboard()).rejects.toBeInstanceOf(NotAuthenticated);
    expect(onSessionEnded).toHaveBeenCalledTimes(1);
  });

  it('search asks for one page; selling hides sold-out batches, looking up shows them', async () => {
    const { client, sent } = setup(() => ({
      data: [],
      page: { page: 0, size: 20, totalItems: 0, totalPages: 0 },
    }));
    await client.search(' maggi ', 'scan-sell');
    await client.search('maggi', 'product-search', 2);
    expect(sent[0]).toMatchObject({
      method: 'POST',
      url: 'https://api.test/api/v1/inventory/search',
    });
    expect(sent[0].body).toEqual({
      text: 'maggi',
      textMode: 'pattern',
      filters: [],
      match: 'all',
      facets: [],
      sort: null,
      page: 0,
      size: SEARCH_PAGE_SIZE,
      includeZeroStock: false,
      surface: 'scan-sell',
    });
    expect(sent[1].body).toMatchObject({
      page: 2,
      includeZeroStock: true,
      surface: 'product-search',
    });
  });

  it('builds the bill, customer and credit paths with encoded ids', async () => {
    const { client, sent } = setup(() => ({}));
    await client.bill('p/1');
    await client.discardBill('p 2');
    await client.customers(' Meena ');
    await client.creditEntries('acc1');
    expect(sent.map((s) => `${s.method} ${s.url.replace('https://api.test/api/v1', '')}`)).toEqual([
      'GET /cart?purchaseId=p%2F1',
      'DELETE /cart/quotations/p%202',
      'GET /customers?page=0&limit=20&q=Meena',
      'GET /credit/accounts/acc1/entries?page=0&size=30',
    ]);
  });

  it('credit balances arrive as numbers even when the server sends text', async () => {
    const { client } = setup(() => [
      {
        id: 'a',
        partyType: 'CUSTOMER',
        partyId: 'c',
        partyDisplayName: 'M',
        currentBalance: '120.50',
      },
    ]);
    const [account] = await client.creditAccounts();
    expect(account.currentBalance).toBe(120.5);
  });

  it('the invoice PDF address carries the session headers and asks for a PDF', () => {
    const { client } = setup();
    expect(client.invoicePdf('p1')).toEqual({
      url: 'https://api.test/api/v1/invoices/p1/pdf',
      headers: { Authorization: 'Bearer tok', 'X-Shop-Id': 'shop1', Accept: 'application/pdf' },
    });
  });

  it('myShops unwraps the list', async () => {
    const { client } = setup(() => ({
      data: [{ shopId: 's', shopName: 'S', role: 'OWNER', relationship: 'OWNER' }],
    }));
    await expect(client.myShops()).resolves.toHaveLength(1);
  });

  // --- wave 5: HR for owners ---
  it('HR calls use the server paths and bodies the research verified', async () => {
    const { client, sent } = setup(() => ({}));
    await client.approveAttendanceRequest('a/1');
    await client.decideLeave('l1', 'approve-cancel', ' ok ');
    await client.decideLeave('l1', 'keep');
    await client.decideLeave('l1', 'reject', '');
    await client.employees({ q: ' ravi ', status: 'ACTIVE' });
    await client.previewLeave({
      employeeId: 'e1',
      leaveTypeId: 'lt1',
      from: '2027-01-02',
      to: '2027-01-03',
      halfDay: false,
    });
    await client.paySalaries('r1', { lineIds: ['l1'], date: '2026-12-31', method: 'CASH' });
    expect(
      sent.map((c) => [c.method, c.url.replace('https://api.test/api/v1', ''), c.body]),
    ).toEqual([
      ['POST', '/hr/attendance-requests/a%2F1/approve', {}],
      ['POST', '/hr/leave-requests/l1/cancel/approve', { note: 'ok' }],
      ['POST', '/hr/leave-requests/l1/cancel/keep', { note: null }],
      ['POST', '/hr/leave-requests/l1/reject', { note: null }],
      ['GET', '/hr/employees?page=0&size=50&status=ACTIVE&q=ravi', undefined],
      [
        'GET',
        '/hr/leave-requests/preview?employeeId=e1&leaveTypeId=lt1&from=2027-01-02&to=2027-01-03&halfDay=false',
        undefined,
      ],
      [
        'POST',
        '/hr/payroll-runs/r1/payments',
        { lineIds: ['l1'], date: '2026-12-31', method: 'CASH' },
      ],
    ]);
  });

  it('the payslip PDF carries the session headers, like the invoice', () => {
    const { client } = setup();
    expect(client.payslipPdf('r1', 'l1')).toEqual({
      url: 'https://api.test/api/v1/hr/payroll-runs/r1/lines/l1/payslip',
      headers: { Authorization: 'Bearer tok', 'X-Shop-Id': 'shop1', Accept: 'application/pdf' },
    });
  });
});
