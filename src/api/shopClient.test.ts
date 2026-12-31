import { describe, expect, it, vi } from 'vitest';

import { createShopClient, queryString, SEARCH_PAGE_SIZE } from './shopClient';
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
