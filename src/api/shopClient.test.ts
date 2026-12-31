import { describe, expect, it, vi } from 'vitest';

import { createShopClient, queryString, SEARCH_PAGE_SIZE } from './shopClient';
import { NotAuthenticated, ServerRefusal, type Transport } from './transport';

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

  // --- wave 4: reports and accounting ---
  it('wave 4: query strings leave out empty values and join lists', () => {
    expect(
      queryString({
        from: '2026-12-01',
        q: ' ',
        txnTypes: ['SALE', 'REFUND'],
        lowStockOnly: false,
      }),
    ).toBe('from=2026-12-01&txnTypes=SALE%2CREFUND');
    expect(queryString({ txnTypes: [], page: 0 })).toBe('page=0');
  });

  it('wave 4: analytics asks for one small list; MIS and GST paths and files', () => {
    const { client, sent } = setup();
    const range = { startDate: '2026-11-30T18:30:00.000Z', endDate: '2026-12-31T18:29:59.999Z' };
    void client.analyticsSales(range);
    expect(sent[0].url).toBe(
      'https://api.test/api/v1/analytics/sales?startDate=2026-11-30T18%3A30%3A00.000Z&endDate=2026-12-31T18%3A29%3A59.999Z&groupBy=product&topN=10&compare=true',
    );
    void client.misMoney('vendor', { from: '2026-12-01', to: '2026-12-31', txnTypes: ['PAYMENT'] });
    expect(sent[1].url).toBe(
      'https://api.test/api/v1/mis/vendor-money?size=50&page=0&from=2026-12-01&to=2026-12-31&txnTypes=PAYMENT',
    );
    void client.gstr1('2026-12');
    expect(sent[2].url).toBe('https://api.test/api/v1/taxation/gstr1?period=2026-12');
    const file = client.misFile('stock', { lowStockOnly: true, page: 2, size: 50 }, 'excel');
    expect(file.url).toBe('https://api.test/api/v1/mis/stock/excel?lowStockOnly=true');
    expect(file.headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Shop-Id': 'shop1' });
    expect(client.gstFile('gstr1-json', '2026-12').url).toBe(
      'https://api.test/api/v1/taxation/gstr1/download/offline-return?period=2026-12',
    );
  });

  it('wave 4: a journal source filter is sent without dates (the server ignores them)', () => {
    const { client, sent } = setup();
    void client.accountingJournals({ sourceType: 'SALE', from: '2026-11-30', to: '2027-01-01' });
    expect(sent[0].url).toBe(
      'https://api.test/api/v1/accounting/journal-entries?sourceType=SALE&page=0&size=20',
    );
    void client.accountingLedger('a1', { from: '2026-11-30' });
    expect(sent[1].url).toBe('https://api.test/api/v1/accounting/ledger/a1?page=0&size=50');
    void client.accountingTrialBalance();
    expect(sent[2].url).toBe('https://api.test/api/v1/accounting/reports/trial-balance');
  });
});

describe('shopClient wave 2: sales', () => {
  it('a PDF can ask for a layout, so a dot-matrix default never reaches the phone', () => {
    const { client } = setup();
    expect(client.invoicePdf('p1', 'THERMAL_3INCH').url).toBe(
      'https://api.test/api/v1/invoices/p1/pdf?printerType=THERMAL_3INCH',
    );
    expect(client.creditNotePdf('r1', 'NORMAL').url).toBe(
      'https://api.test/api/v1/refund/r1/pdf?printerType=NORMAL',
    );
    expect(client.debitNotePdf('d 1', 'NORMAL').url).toBe(
      'https://api.test/api/v1/vendor-purchase-returns/d%201/pdf?printerType=NORMAL',
    );
  });

  it('sales search is 1-based, skips empty filters and strips regex characters', async () => {
    const { client, sent } = setup(() => ({ purchases: [] }));
    await client.sales({
      from: '2026-12-01',
      to: '2026-12-31',
      invoiceNo: 'INV-1(2',
      customer: ' ',
    });
    expect(sent[0].url).toBe(
      'https://api.test/api/v1/purchases/search?page=1&limit=20&from=2026-12-01&to=2026-12-31&invoiceNo=INV-1%202',
    );
  });

  it('vendor bills are 0-based with an escaped text; returns lists are 1-based', async () => {
    const { client, sent } = setup(() => ({}));
    await client.vendorBills('a.*b', 2);
    await client.customerReturns({ invoiceNo: ' INV-9 ' });
    await client.vendorReturns(3);
    expect(sent.map((s) => s.url)).toEqual([
      'https://api.test/api/v1/vendor-purchase-invoices?page=2&size=20&q=a%20b',
      'https://api.test/api/v1/refund?page=1&limit=20&invoiceNo=INV-9',
      'https://api.test/api/v1/vendor-purchase-returns?page=3&limit=20',
    ]);
  });

  it('lots by ids tags each answer with its batch id; a short answer is read one by one', async () => {
    const { client, sent } = setup(() => [{ lotId: 'bill' }, { lotId: 'bill' }]);
    await expect(client.lotsByIds([])).resolves.toEqual([]);
    await expect(client.lotsByIds(['a', 'b', 'a'])).resolves.toEqual([
      { lotId: 'bill', inventoryId: 'a' },
      { lotId: 'bill', inventoryId: 'b' },
    ]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ method: 'POST', body: { inventoryIds: ['a', 'b'] } });

    const short = setup((call) =>
      call.method === 'POST'
        ? [{ lotId: 'bill' }]
        : call.url.endsWith('/gone')
        ? new ServerRefusal(404, 'Inventory not found')
        : { lotId: 'bill', name: 'kept' },
    );
    await expect(short.client.lotsByIds(['gone', 'kept'])).resolves.toEqual([
      { lotId: 'bill', name: 'kept', inventoryId: 'kept' },
    ]);
  });

  it('sell estimates: list, create, lock, convert, discard, prices', async () => {
    const { client, sent } = setup(() => ({}));
    await client.sellEstimates('OPEN', 'meena');
    await client.sellEstimates(null);
    await client.createSellEstimate({ businessType: 'GROCERY' });
    await client.lockSellEstimate('e1');
    await client.convertSellEstimate('e1');
    await client.discardSellEstimate('e1');
    await client.updatePrices('l1', { priceToRetail: 20 });
    expect(sent.map((s) => `${s.method} ${s.url.replace('https://api.test/api/v1', '')}`)).toEqual([
      'GET /estimates?state=OPEN&q=meena&page=0&size=20',
      'GET /estimates?page=0&size=20',
      'POST /estimates',
      'POST /estimates/e1/lock',
      'POST /estimates/e1/convert',
      'DELETE /estimates/e1',
      'PUT /inventory/l1',
    ]);
    expect(sent[6].body).toEqual({ priceToRetail: 20 });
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
