/**
 * Live contract test for the reports parity work (charts, drill-downs, full MIS filters,
 * statements, accounting writes, GST lines): every request is built by the app's own code
 * (`reportsCalls`, the view modules) and sent to a real inventory-api. Skipped unless
 * `SHOP_CONTRACT_URL` is set (see `liveStock.contract.test.ts`):
 *
 *   SHOP_CONTRACT_URL=http://127.0.0.1:18110/api/v1 SHOP_CONTRACT_EMAIL=… SHOP_CONTRACT_PASSWORD=… \
 *     SHOP_CONTRACT_SHOP=<shopId> [SHOP_CONTRACT_OPENING_SHOP=<another shopId>] \
 *     pnpm vitest run src/contract/liveReportsParity --no-file-parallelism
 *
 * It writes test records: one account (added, renamed, switched off), one manual entry of ₹ 1
 * between Cash and Bank that it reverses straight away, and, only when
 * `SHOP_CONTRACT_OPENING_SHOP` names a shop, that shop's opening balance (₹ 1, saved once).
 * Point it at a throwaway stack only. Analytics calls are sent one at a time, as the app does.
 */
import { describe, expect, it } from 'vitest';

import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, isServerRefusal } from '../api/transport';
import {
  pickable,
  requestOf,
  linesOf,
  templateOf,
  withAmount,
  accountSections,
} from '../features/reports/accounting/journalDraft';
import {
  balanceSheetFigures,
  partiesFigures,
  partyRows,
  profitLossFigures,
  statementFigures,
} from '../features/reports/accounting/statementsView';
import {
  customerFigures,
  customerRecordFigures,
  customerRows,
  productFigures,
  productSlices,
  productTrend,
  profitFigures,
  profitGroupRows,
  salesFigures,
  salesGroupRows,
  salesTrend,
  stockFigures,
  stockRowItem,
  topProductRows,
  vendorFigures,
  vendorItems,
  VENDOR_LISTS,
} from '../features/reports/analytics/analyticsCharts';
import { periodLong } from '../features/reports/charts/chartText';
import {
  gstLineItem,
  gstr3bMoreGroups,
  gstTables,
  interStateItems,
  tableFigures,
  tableOf,
} from '../features/reports/gstLinesView';
import { dayTrend, paidSlices, salesItem, stockItem } from '../features/reports/misView';
import { canWriteBooks } from '../features/reports/reportAccess';
import { analyticsRange, gstMonth, makePeriod } from '../lib/reportPeriod';
import { addDays, todayIst } from '../lib/today';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

live('inventory-api answers the reports parity requests the app builds', () => {
  let token: string | null = null;
  let shopId = process.env.SHOP_CONTRACT_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });
  const today = todayIst();
  // 90 days back, so the seeded bills are inside whatever today is on the stack.
  const period = makePeriod('custom', today, { from: addDays(today, -90), to: today });
  const range = analyticsRange(period);
  const clean = (text: string | undefined) => expect(text ?? '').not.toMatch(/NaN|undefined|null/);

  async function signIn() {
    if (token) return;
    const login = await client.login({
      email: process.env.SHOP_CONTRACT_EMAIL ?? '',
      password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
    });
    token = login.accessToken;
  }

  it('sales and profit charts: one group per call, the trend in the bucket asked for', async () => {
    await signIn();
    const sales = await client.salesChart({
      ...range,
      groupBy: 'product',
      timeSeries: 'week',
      topN: 10,
      compare: true,
    });
    expect(salesFigures(sales)).toHaveLength(5);
    expect(Array.isArray(sales.salesByProduct)).toBe(true);
    // One group only: the server builds all three when none is named.
    expect(sales.salesByCompany ?? null).toBeNull();
    const points = salesTrend(sales.timeSeries);
    for (const p of points) {
      expect(p.key).toMatch(/^\d{4}-\d{2}-\d{2}_week$/);
      expect(periodLong(p.key)).toContain('Week from');
      expect(Number.isFinite(p.values.revenue)).toBe(true);
    }
    expect((sales.topProducts ?? []).length).toBeLessThanOrEqual(10);
    topProductRows(sales, 'units').forEach((r) => clean(r.text));

    const byCompany = await client.salesChart({ ...range, groupBy: 'company', topN: 1 });
    expect(byCompany.salesByProduct ?? null).toBeNull();
    expect(byCompany.timeSeries ?? null).toBeNull();
    salesGroupRows(byCompany.salesByCompany, 'revenue').forEach((r) => clean(r.text));
    const hours = await client.salesChart({
      startDate: analyticsRange({ from: today, to: today }).startDate,
      endDate: range.endDate,
      groupBy: 'product',
      timeSeries: 'hour',
      topN: 1,
    });
    for (const p of hours.timeSeries ?? [])
      expect(p.period).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:00$/);

    const profit = await client.profitChart({
      ...range,
      groupBy: 'product',
      timeSeries: 'month',
      lowMarginThreshold: 25,
    });
    expect(profitFigures(profit)).toHaveLength(6);
    expect(profit.meta?.lowMarginThreshold).toBe(25);
    expect(profit.profitByBusinessType ?? null).toBeNull();
    for (const p of profit.costPriceTrends ?? []) expect(p.period).toMatch(/^\d{4}-\d{2}$/);
    for (const p of profit.lowMarginProducts ?? []) expect(p.marginPercent).toBeLessThan(25);
    expect(typeof profit.discountImpact?.totalDiscountGiven).toBe('number');
    const byType = await client.profitChart({ ...range, groupBy: 'businessType' });
    expect(byType.costPriceTrends ?? []).toHaveLength(0);
    profitGroupRows(byType.profitByBusinessType, 'profit').forEach((r) => clean(r.text));
    console.log('[contract] charts', {
      weeks: points.length,
      companies: (byCompany.salesByCompany ?? []).length,
      months: (profit.costPriceTrends ?? []).length,
      types: (byType.profitByBusinessType ?? []).length,
    });
  });

  it('stock: the limits change the lists; Show more pages one list', async () => {
    await signIn();
    const stock = await client.stockAnalytics();
    expect(stockFigures(stock).length).toBeGreaterThanOrEqual(8);
    const strict = await client.stockAnalytics({ lowStockThreshold: 99999, deadStockDays: 1 });
    expect(strict.summary.lowStockProducts).toBeGreaterThanOrEqual(stock.summary.lowStockProducts);
    expect(strict.meta?.lowStockThreshold).toBe(99999);
    const all = await client.stockAnalyticsItems({ list: 'allItems', page: 0 });
    expect(all.list).toBe('allItems');
    expect(all.total).toBe(stock.summary.totalProducts);
    expect(all.items.length).toBeLessThanOrEqual(20);
    for (const row of all.items) {
      const item = stockRowItem('allItems', row);
      clean(item.line);
      for (const f of item.more ?? []) clean(f.value);
    }
    const buckets = await client.expiryBuckets(15);
    expect(buckets.expiringSoonDays).toBe(15);
    console.log('[contract] stock', {
      lots: all.total,
      lowAtAnyCount: strict.summary.lowStockProducts,
    });
  });

  it('customers: the top list, then one customer with their balance and bills', async () => {
    await signIn();
    const top = await client.customerChart({ ...range, topN: 5 });
    expect(customerFigures(top).length).toBeGreaterThanOrEqual(5);
    expect((top.topCustomers ?? []).length).toBeLessThanOrEqual(5);
    customerRows(top).forEach((r) => clean(r.text));
    const known = (top.topCustomers ?? []).find((c) => c.customerId);
    if (!known?.customerId) {
      console.log('[contract] no customer with a bill: record not checked');
      return;
    }
    const one = await client.customerChart({ ...range, customerId: known.customerId });
    expect(one.topCustomers).toHaveLength(1);
    expect(one.topCustomers?.[0].customerId).toBe(known.customerId);
    const balance = await client.customerBalance(known.customerId);
    if (balance) expect(['CLEAR', 'DUE', 'ADVANCE']).toContain(balance.status);
    customerRecordFigures(one.topCustomers?.[0], balance).forEach((f) => clean(f.value));
    const bills = await client.customerBills(known.customerId, {
      from: period.from,
      to: period.to,
    });
    expect(bills.page).toBe(1);
    expect(bills.purchases.every((b) => b.customerId === known.customerId)).toBe(true);
    expect(bills.total).toBe(one.topCustomers?.[0].purchaseCountInPeriod);
    console.log('[contract] customer', { bills: bills.total, balance: balance?.status ?? 'none' });
  });

  it('products: the ring rows, then one product with buyers, split and trend', async () => {
    await signIn();
    const all = await client.productChart(range);
    expect(productFigures(all)).toHaveLength(4);
    const slices = productSlices(all);
    slices.forEach((s) => clean(s.text));
    const first = (all.products ?? []).find((p) => p.productId);
    if (!first?.productId) {
      console.log('[contract] no product sold: record not checked');
      return;
    }
    const one = await client.productChart({
      ...range,
      productId: first.productId,
      timeSeries: 'week',
    });
    expect(one.productId).toBe(first.productId);
    expect(productFigures(one)).toHaveLength(8);
    expect(Array.isArray(one.buyers)).toBe(true);
    expect(
      (one.buyerSplit ?? []).every((s) => ['REPEAT', 'ONE_TIME', 'WALK_IN'].includes(s.segment)),
    ).toBe(true);
    for (const p of productTrend(one)) expect(p.key).toMatch(/_week$/);
    expect(one.summary?.quantitySold).toBe(first.quantitySold);
  });

  it('vendors: the five lists read their own fields', async () => {
    await signIn();
    const vendors = await client.vendorAnalytics(range);
    expect(vendorFigures(vendors).length).toBeGreaterThanOrEqual(4);
    for (const { value } of VENDOR_LISTS) {
      for (const item of vendorItems(vendors, value)) {
        clean(item.line);
        clean(item.value);
        for (const f of item.more ?? []) clean(f.value);
      }
    }
    for (const v of vendors.vendorPerformanceAnalytics ?? []) {
      expect(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).toContain(v.riskLevel);
    }
  });

  it('MIS: every web filter narrows the rows; the full columns come back', async () => {
    await signIn();
    const days = { from: period.from, to: period.to };
    const all = await client.misMoneyRows('customer', days);
    const two = await client.misMoneyRows('customer', {
      ...days,
      txnTypes: ['SALE', 'COLLECTION'],
    });
    expect(two.rows.every((r) => r.opening || ['SALE', 'COLLECTION'].includes(r.txnType))).toBe(
      true,
    );
    const credit = await client.misMoneyRows('customer', { ...days, moneyFilter: 'HAS_CREDIT' });
    expect(credit.rows.every((r) => r.opening || r.creditAmount > 0)).toBe(true);
    expect(credit.totalItems).toBeLessThanOrEqual(all.totalItems);
    // The summary cards ignore the row filters.
    expect(credit.summary.periodPurchaseOrSaleTotal).toBe(all.summary.periodPurchaseOrSaleTotal);
    const vendor = await client.misMoneyRows('vendor', {
      ...days,
      moneyFilter: 'FULLY_PAID',
      q: 'a',
    });
    expect(vendor.page).toBe(0);
    const sales = await client.misSalesRows(days);
    paidSlices(sales.summary).forEach((s) => clean(s.text));
    const trend = dayTrend(sales.rows);
    expect(trend.map((p) => p.key)).toEqual([...trend.map((p) => p.key)].sort());
    if (sales.rows[0]) {
      const keys = salesItem(sales.rows[0]).more?.map((f) => f.key) ?? [];
      expect(keys).toEqual(expect.arrayContaining(['subTotal', 'discount', 'cost', 'margin']));
    }
    const both = await client.misStockRows({ lowStockOnly: true, deadStockOnly: true });
    expect(both.rows.every((r) => r.lowStock && r.deadStock)).toBe(true);
    const stock = await client.misStockRows({});
    if (stock.rows[0]) {
      const keys = stockItem(stock.rows[0]).more?.map((f) => f.key) ?? [];
      expect(keys).toEqual(expect.arrayContaining(['onHand', 'costPrice', 'sellPrice', 'sold']));
    }
    console.log('[contract] MIS filters', {
      all: all.totalItems,
      saleOrCollection: two.totalItems,
      hasCredit: credit.totalItems,
      days: sales.totalItems,
      lowAndNeverSold: both.totalItems,
    });
  });

  it('statements and party accounts', async () => {
    await signIn();
    const pl = await client.profitAndLoss(period.from, period.to);
    expect(profitLossFigures(pl)).toHaveLength(3);
    expect(pl.from).toBe(period.from);
    for (const line of [...pl.revenueLines, ...pl.expenseLines]) {
      expect(typeof line.amount).toBe('number');
      expect(line.accountName).toBeTruthy();
    }
    await expect(client.profitAndLoss(period.to, period.from)).rejects.toThrow(
      'from date cannot be after to date',
    );
    const bs = await client.balanceSheet(today);
    expect(balanceSheetFigures(bs)).toHaveLength(4);
    expect(bs.asOf).toBe(today);
    expect(typeof bs.imbalance).toBe('number');
    for (const type of ['CUSTOMER', 'VENDOR'] as const) {
      const parties = await client.parties(type);
      expect(parties.partyType).toBe(type);
      expect(partiesFigures(parties)).toHaveLength(3);
      const [first] = partyRows(parties, '');
      if (first) {
        const statement = await client.partyStatement(type, first.partyRefId);
        expect(statement.partyRefId).toBe(first.partyRefId);
        expect(statementFigures(statement)).toHaveLength(2);
        expect(statement.closingBalance).toBe(first.balance);
        for (const row of statement.entries) expect(typeof row.balanceAfter).toBe('number');
      }
      console.log('[contract] parties', type, parties.parties.length);
    }
    console.log('[contract] statements', { netProfit: pl.netProfit, imbalance: bs.imbalance });
  });

  it('chart of accounts: add, the server refusals, rename, switch off', async () => {
    await signIn();
    expect(canWriteBooks(await client.shopAccess())).toBe(true);
    const accounts = await client.accounts();
    expect(accounts.some((a) => a.code === '1100' && a.system && a.active)).toBe(true);
    expect(accountSections(accounts, '').length).toBeGreaterThanOrEqual(4);
    const code = `T${Date.now().toString(36).toUpperCase()}`;
    const made = await client.createAccount({ code, name: 'Contract test', type: 'EXPENSE' });
    expect(made).toMatchObject({ code, system: false, active: true, normalBalance: 'DEBIT' });
    await expect(client.createAccount({ code, name: 'Again', type: 'EXPENSE' })).rejects.toThrow(
      `Account code already exists: ${code}`,
    );
    await expect(
      client.createAccount({ code: '1100', name: 'Mine', type: 'ASSET' }),
    ).rejects.toSatisfy(isServerRefusal);
    const renamed = await client.updateAccount(made.id, { name: 'Contract test (renamed)' });
    expect(renamed.name).toBe('Contract test (renamed)');
    const off = await client.updateAccount(made.id, { active: false });
    expect(off.active).toBe(false);
    expect(off.name).toBe('Contract test (renamed)');
    const cash = accounts.find((a) => a.code === '1100');
    await expect(client.updateAccount(cash?.id ?? '', { name: 'My cash' })).rejects.toThrow(
      'System accounts cannot be renamed',
    );
    await expect(client.updateAccount(cash?.id ?? '', { active: false })).rejects.toThrow(
      'System accounts cannot be deactivated',
    );
    // A switched-off account is not offered for a new entry.
    expect(pickable(await client.accounts()).some((a) => a.code === code)).toBe(false);
  });

  it("a manual entry from the app's draft, the exact-balance refusal, then Reverse", async () => {
    await signIn();
    const body = requestOf(
      today,
      'Contract test: cash to bank',
      withAmount(linesOf(templateOf('CASH_TO_BANK')!), '1.00'),
    );
    const entry = await client.postJournal(body);
    expect(entry).toMatchObject({ sourceType: 'MANUAL', status: 'POSTED', txnDate: today });
    expect(entry.totalDebit).toBe(1);
    expect(entry.totalCredit).toBe(1);
    expect(entry.lines.map((l) => [l.accountCode, l.debit, l.credit])).toEqual([
      ['1110', 1, 0],
      ['1100', 0, 1],
    ]);
    await expect(
      client.postJournal({
        txnDate: today,
        lines: [
          { accountCode: '1110', debit: 1 },
          { accountCode: '1100', credit: 0.99 },
        ],
      }),
    ).rejects.toThrow(/^Unbalanced journal entry/);
    await expect(
      client.postJournal({ txnDate: today, lines: [{ accountCode: '1110', debit: 1 }] }),
    ).rejects.toSatisfy(isServerRefusal);
    const reversal = await client.reverseJournal(entry.id, 'Contract test');
    expect(reversal).toMatchObject({
      sourceType: 'REVERSAL',
      reversesEntryId: entry.id,
      txnDate: today,
    });
    expect(reversal.narration).toContain('Contract test');
    const after = await client.accountingJournal(entry.id);
    expect(after.status).toBe('REVERSED');
    expect(after.reversedByEntryId).toBe(reversal.id);
    await expect(client.reverseJournal(entry.id)).rejects.toThrow('Journal entry already reversed');
  });

  it('opening balances: the status, and (on the shop named for it) a second post answers the first', async () => {
    await signIn();
    const status = await client.openingBalance();
    console.log('[contract] opening balance', status ? status.entryNo : 'none');
    if (status) expect(status.sourceType).toBe('OPENING_BALANCE');
    const other = process.env.SHOP_CONTRACT_OPENING_SHOP;
    if (!other) return;
    const main = shopId;
    shopId = other;
    try {
      const body = requestOf(today, 'Opening balances', [
        ...withAmount(linesOf(templateOf('CASH_TO_BANK')!), '1'),
      ]);
      const first = await client.postOpeningBalance(body);
      expect(first.sourceType).toBe('OPENING_BALANCE');
      const again = await client.postOpeningBalance({
        ...body,
        lines: body.lines.map((l) => ({ ...l, ...(l.debit ? { debit: 5 } : { credit: 5 }) })),
      });
      // The trap the screen is built around: a later post is not a new entry.
      expect(again.id).toBe(first.id);
      expect(again.totalDebit).toBe(first.totalDebit);
      expect((await client.openingBalance())?.id).toBe(first.id);
    } finally {
      shopId = main;
    }
  });

  it('GST: every table with rows maps to cards; 3B has its other sections', async () => {
    await signIn();
    let checked = 0;
    for (const month of [gstMonth(today), gstMonth(addDays(`${gstMonth(today)}-01`, -1))]) {
      const r1 = await client.gstr1(month);
      const r2 = await client.gstr2(month);
      for (const [ret, report] of [
        ['gstr1', r1],
        ['gstr2', r2],
      ] as const) {
        for (const table of gstTables(ret, report)) {
          const data = tableOf(report, table.key);
          expect(data?.lines?.length).toBe(table.lines);
          tableFigures(data).forEach((f) => clean(f.value));
          (data?.lines ?? []).slice(0, 5).forEach((line, i) => {
            const item = gstLineItem(line, i);
            expect(item.title).not.toMatch(/^Row \d+$/);
            expect((item.more ?? []).length).toBeGreaterThan(1);
            checked += 1;
          });
        }
      }
      const r3 = await client.gstr3b(month);
      gstr3bMoreGroups(r3).forEach((g) => g.figures.forEach((f) => clean(f.value)));
      interStateItems(r3).forEach((item) => clean(item.value));
    }
    console.log('[contract] GST lines mapped', checked);
  });
});
