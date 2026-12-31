import { describe, expect, it, vi } from 'vitest';

import { reportQuery } from './reportsCalls';
import { createShopClient } from './shopClient';
import { NotAuthenticated, ServerRefusal, type Transport } from './transport';

interface Sent {
  method: string;
  path: string;
  body: unknown;
}

function setup(answer: (sent: Sent) => unknown = () => ({})) {
  const sent: Sent[] = [];
  const transport: Transport = {
    async send<T>(method: string, url: string, _headers: Record<string, string>, body: unknown) {
      const call = { method, path: url.replace('https://api.test/api/v1', ''), body };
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
    shopId: () => 's1',
    onSessionEnded,
  });
  return { client, sent, onSessionEnded };
}

const RANGE = { startDate: '2026-11-30T18:30:00.000Z', endDate: '2026-12-31T18:29:59.999Z' };
const DATES = 'startDate=2026-11-30T18%3A30%3A00.000Z&endDate=2026-12-31T18%3A29%3A59.999Z';

describe('reportQuery', () => {
  it('leaves out empty values and false flags, joins lists, keeps 0', () => {
    expect(
      reportQuery({ a: 1, b: '', c: undefined, d: false, e: ['x', 'y'], f: [], g: 0, h: ' q ' }),
    ).toBe('a=1&e=x%2Cy&g=0&h=q');
  });
});

describe('analytics calls', () => {
  it('always name one group and a small top-N; the trend bucket only when asked', async () => {
    const { client, sent } = setup();
    await client.salesChart({ ...RANGE, groupBy: 'product', timeSeries: 'week', compare: true });
    await client.salesChart({ ...RANGE, groupBy: 'company', topN: 500 });
    await client.profitChart({ ...RANGE, groupBy: 'businessType', lowMarginThreshold: 15 });
    await client.profitChart({ ...RANGE, groupBy: 'product', timeSeries: 'month' });
    expect(sent.map((s) => s.path)).toEqual([
      `/analytics/sales?${DATES}&groupBy=product&timeSeries=week&topN=10&compare=true`,
      `/analytics/sales?${DATES}&groupBy=company&topN=20`,
      `/analytics/profit?${DATES}&groupBy=businessType&lowMarginThreshold=15`,
      `/analytics/profit?${DATES}&groupBy=product&timeSeries=month`,
    ]);
  });

  it('stock sends only the limits the user set and pages one list at a time', async () => {
    const { client, sent } = setup();
    await client.stockAnalytics();
    await client.stockAnalytics({ lowStockThreshold: 5, deadStockDays: 0, expiringSoonDays: 15.9 });
    await client.stockAnalyticsItems({ list: 'allItems', page: 0, deadStockDays: 60 });
    await client.stockAnalyticsItems({ list: 'lowStockItems', page: 2 });
    expect(sent.map((s) => s.path)).toEqual([
      '/analytics/inventory?listLimit=20',
      '/analytics/inventory?lowStockThreshold=5&expiringSoonDays=15&listLimit=20',
      '/analytics/inventory/items?list=allItems&page=0&size=20&deadStockDays=60',
      '/analytics/inventory/items?list=lowStockItems&page=2&size=20',
    ]);
  });

  it('customers and products: one record by id; a product trend only with a product', async () => {
    const { client, sent } = setup();
    await client.customerChart(RANGE);
    await client.customerChart({ ...RANGE, customerId: 'c 1' });
    await client.productChart({ ...RANGE, timeSeries: 'week' });
    await client.productChart({ ...RANGE, productId: 'p1', timeSeries: 'week' });
    await client.vendorAnalytics(RANGE);
    expect(sent.map((s) => s.path)).toEqual([
      `/analytics/customers?${DATES}&topN=10`,
      `/analytics/customers?${DATES}&topN=10&customerId=c%201`,
      `/analytics/products?${DATES}`,
      `/analytics/products?${DATES}&productId=p1&timeSeries=week`,
      `/analytics/vendors?${DATES}`,
    ]);
  });

  it('a customer balance on a plan without credit balances is nothing, not a failure', async () => {
    const noPlan = setup(() => new ServerRefusal(402, 'Not in your plan', 'FEATURE_NOT_IN_PLAN'));
    expect(await noPlan.client.customerBalance('c1')).toBeNull();
    const refused = setup(() => new ServerRefusal(403, 'No access'));
    await expect(refused.client.customerBalance('c1')).rejects.toThrow('No access');
    const ok = setup(() => ({ customerId: 'c1', status: 'DUE', amount: 407 }));
    expect(await ok.client.customerBalance('c/1')).toEqual({
      customerId: 'c1',
      status: 'DUE',
      amount: 407,
    });
    expect(ok.sent[0].path).toBe('/credit/customers/c%2F1/balance');
    await ok.client.customerBills('c1', { from: '2026-12-01', to: '2026-12-31' }, 2);
    expect(ok.sent[1].path).toBe(
      '/purchases/search?page=2&limit=20&from=2026-12-01&to=2026-12-31&customerId=c1',
    );
  });
});

describe('MIS calls with every web filter', () => {
  it('sends the types as one list, the money filter and the search', async () => {
    const { client, sent } = setup();
    await client.misMoneyRows('vendor', {
      from: '2026-12-01',
      to: '2026-12-31',
      txnTypes: ['PURCHASE', 'PAYMENT'],
      moneyFilter: 'HAS_CREDIT',
      q: ' gt/26 ',
      page: 1,
    });
    await client.misMoneyRows('customer', { from: '2026-12-01', to: '2026-12-31', q: '' });
    await client.misSalesRows({ from: '2026-12-01', to: '2026-12-31' });
    await client.misStockRows({ q: 'atta', lowStockOnly: true, deadStockOnly: false, page: 3 });
    expect(sent.map((s) => s.path)).toEqual([
      '/mis/vendor-money?from=2026-12-01&to=2026-12-31&txnTypes=PURCHASE%2CPAYMENT&moneyFilter=HAS_CREDIT&q=gt%2F26&page=1&size=50',
      '/mis/customer-money?from=2026-12-01&to=2026-12-31&page=0&size=50',
      '/mis/sales?from=2026-12-01&to=2026-12-31&page=0&size=50',
      '/mis/stock?q=atta&lowStockOnly=true&page=3&size=50',
    ]);
  });
});

describe('accounting calls', () => {
  it('reads the statements, the parties and the chart', async () => {
    const { client, sent } = setup(() => null);
    expect(await client.accounts()).toEqual([]);
    await client.profitAndLoss('2026-12-01', '2026-12-31');
    await client.balanceSheet('2026-12-31');
    await client.parties('VENDOR');
    await client.partyStatement('CUSTOMER', 'c/1', 2);
    expect(await client.openingBalance()).toBeNull();
    expect(sent.map((s) => `${s.method} ${s.path}`)).toEqual([
      'GET /accounting/accounts',
      'GET /accounting/reports/profit-and-loss?from=2026-12-01&to=2026-12-31',
      'GET /accounting/reports/balance-sheet?asOf=2026-12-31',
      'GET /accounting/parties?type=VENDOR',
      'GET /accounting/parties/CUSTOMER/c%2F1/statement?page=2&size=50',
      'GET /accounting/opening-balances/status',
    ]);
  });

  it('writes: an account trimmed, only the changed fields patched, a reason cut to 280', async () => {
    const { client, sent } = setup(() => ({ id: 'x' }));
    await client.createAccount({ code: ' 6100 ', name: ' Rent ', type: 'EXPENSE' });
    await client.updateAccount('a1', { name: ' Shop rent ' });
    await client.updateAccount('a1', { active: false });
    const body = {
      txnDate: '2026-12-31',
      narration: 'Cash deposited to bank',
      lines: [
        { accountCode: '1110', debit: 500 },
        { accountCode: '1100', credit: 500 },
      ],
    };
    await client.postJournal(body);
    await client.postOpeningBalance(body);
    await client.reverseJournal('j 1', `  ${'x'.repeat(300)}  `);
    await client.reverseJournal('j1');
    expect(sent.map((s) => `${s.method} ${s.path}`)).toEqual([
      'POST /accounting/accounts',
      'PATCH /accounting/accounts/a1',
      'PATCH /accounting/accounts/a1',
      'POST /accounting/journal-entries',
      'POST /accounting/opening-balances',
      'POST /accounting/journal-entries/j%201/reverse',
      'POST /accounting/journal-entries/j1/reverse',
    ]);
    expect(sent[0].body).toEqual({ code: '6100', name: 'Rent', type: 'EXPENSE' });
    expect(sent[1].body).toEqual({ name: 'Shop rent' });
    expect(sent[2].body).toEqual({ active: false });
    expect(sent[3].body).toBe(body);
    expect((sent[5].body as { reason: string }).reason).toHaveLength(280);
    expect(sent[6].body).toEqual({});
  });

  it('an opening entry is the entry; a 401 ends the session like every other call', async () => {
    const some = setup(() => ({ id: 'j1', entryNo: 'JE-000001' }));
    expect(await some.client.openingBalance()).toMatchObject({ id: 'j1' });
    const out = setup(() => new NotAuthenticated('Token expired'));
    await expect(out.client.postJournal({ txnDate: '2026-12-31', lines: [] })).rejects.toThrow(
      'Token expired',
    );
    expect(out.onSessionEnded).toHaveBeenCalledTimes(1);
  });
});
