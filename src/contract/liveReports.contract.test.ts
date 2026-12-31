/**
 * Live contract test for the wave 4 report screens (read-only): every request is built by the
 * app's own code (`shopClient`, `reportPeriod`, the view modules) and sent to a real
 * inventory-api, so a path, parameter or field the server does not have fails here rather than on
 * a phone. Skipped unless `SHOP_CONTRACT_URL` is set (see `liveStock.contract.test.ts`):
 *
 *   SHOP_CONTRACT_URL=http://127.0.0.1:18110/api/v1 SHOP_CONTRACT_EMAIL=… SHOP_CONTRACT_PASSWORD=… \
 *     SHOP_CONTRACT_SHOP=<shopId> pnpm vitest run src/contract/liveReports
 *
 * It writes nothing. The last case fills the analytics slots on purpose to see the busy answer:
 * point it at a throwaway stack only.
 */
import { describe, expect, it } from 'vitest';

import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, isNotReachable } from '../api/transport';
import { loadAnalytics, ANALYTICS_KINDS } from '../features/reports/analyticsView';
import { accountGroups, keyBalances } from '../features/reports/booksView';
import { gstr1Groups, gstr2Groups, gstr3bGroups } from '../features/reports/gstView';
import { moneyFigures, salesFigures, stockFigures } from '../features/reports/misView';
import { pageOpens } from '../features/reports/reportAccess';
import { busyWait } from '../lib/busy';
import { FILE_TYPES, gstFileName } from '../lib/reportFiles';
import { accountingQueryDays, analyticsRange, gstMonth, makePeriod } from '../lib/reportPeriod';
import { todayIst } from '../lib/today';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;

live('inventory-api answers the report requests the app builds', () => {
  let token: string | null = null;
  const shopId = process.env.SHOP_CONTRACT_SHOP ?? null;
  const client: ShopClient = createShopClient({
    transport: createTransport((input, init) => fetch(input, init)),
    baseUrl: URL_ ?? '',
    token: () => token,
    shopId: () => shopId,
    onSessionEnded: () => undefined,
  });
  const today = todayIst();
  const month = makePeriod('month', today);

  async function signIn() {
    if (token) return;
    const login = await client.login({
      email: process.env.SHOP_CONTRACT_EMAIL ?? '',
      password: process.env.SHOP_CONTRACT_PASSWORD ?? '',
    });
    token = login.accessToken;
  }

  async function download(source: { url: string; headers: Record<string, string> }) {
    const response = await fetch(source.url, { headers: source.headers });
    const bytes = new Uint8Array(await response.arrayBuffer());
    return {
      status: response.status,
      type: response.headers.get('Content-Type') ?? '',
      disposition: response.headers.get('Content-Disposition') ?? '',
      size: bytes.length,
    };
  }

  it('access and plan: the owner opens every wave 4 area', async () => {
    await signIn();
    const access = await client.shopAccess();
    const plan = await client.planEntitlements();
    expect(Array.isArray(plan.features)).toBe(true);
    expect(['OFF', 'LOG_ONLY', 'ENFORCE']).toContain(plan.enforcement);
    for (const module of ['analytics', 'mis', 'accounting', 'taxes']) {
      expect(typeof access.modules?.[module], module).toBe('boolean');
      expect(pageOpens({ module }, access, plan), module).toBe(true);
    }
  });

  it('analytics: each report loads on its own and maps to server figures', async () => {
    await signIn();
    for (const kind of ANALYTICS_KINDS) {
      const view = await loadAnalytics(client, kind, analyticsRange(month));
      expect(view.figures.length, kind).toBeGreaterThan(0);
      expect(view.lists.length, kind).toBeGreaterThan(0);
      for (const f of view.figures)
        expect(f.value, `${kind} ${f.key}`).not.toMatch(/NaN|undefined/);
    }
  });

  it('MIS: money, sales by day and stock; today alone is one inclusive day', async () => {
    await signIn();
    const vendor = await client.misMoney('vendor', { from: month.from, to: month.to });
    expect(moneyFigures(vendor.summary, 'vendor')).toHaveLength(6);
    expect(vendor.page).toBe(0);
    const customer = await client.misMoney('customer', {
      from: month.from,
      to: month.to,
      txnTypes: ['SALE'],
    });
    expect(customer.rows.every((r) => r.txnType === 'SALE' || r.opening)).toBe(true);
    const day = await client.misSales({ from: today, to: today });
    expect(salesFigures(day.summary)).toHaveLength(9);
    if (day.summary.count > 0) expect(day.rows.map((r) => r.date)).toEqual([today]);
    const stock = await client.misStock({ lowStockOnly: true });
    expect(stockFigures(stock.summary)).toHaveLength(6);
    expect(stock.rows.every((r) => r.lowStock)).toBe(true);
    console.log('[contract] MIS', {
      vendorRows: vendor.totalItems,
      customerSaleRows: customer.totalItems,
      todaySales: day.summary.count,
      lowStockLots: stock.totalItems,
    });
  });

  it('MIS files: PDF and Excel with the report filters', async () => {
    await signIn();
    const pdf = await download(client.misFile('stock', { lowStockOnly: true }, 'pdf'));
    expect(pdf.status).toBe(200);
    expect(pdf.type).toContain(FILE_TYPES.pdf.mimeType);
    expect(pdf.size).toBeGreaterThan(0);
    const xlsx = await download(
      client.misFile('customer-money', { from: month.from, to: month.to }, 'excel'),
    );
    expect(xlsx.status).toBe(200);
    expect(xlsx.type).toContain(FILE_TYPES.xlsx.mimeType);
  });

  it('accounting: the widened dates bring back the chosen days the raw filter drops', async () => {
    await signIn();
    const tb = await client.accountingTrialBalance();
    expect(keyBalances(tb)).toHaveLength(5);
    expect(accountGroups(tb, false).length).toBeGreaterThan(0);
    const raw = await client.accountingJournals({ from: today, to: today });
    const widened = await client.accountingJournals({
      ...accountingQueryDays({ from: today, to: today }),
    });
    const todays = widened.entries.filter((e) => e.txnDate === today);
    expect(todays.length).toBe(widened.entries.length);
    console.log('[contract] journal today', { raw: raw.totalItems, widened: widened.totalItems });
    if (widened.totalItems > 0) {
      // The server's TxnDateBetween leaves both end days out; the phone widens by a day.
      expect(raw.totalItems).toBe(0);
      const entry = await client.accountingJournal(widened.entries[0].id);
      expect(entry.lines.length).toBeGreaterThanOrEqual(2);
      const line = entry.lines[0];
      const ledger = await client.accountingLedger(line.accountId, {
        ...accountingQueryDays({ from: today, to: today }),
      });
      expect(ledger.account.id).toBe(line.accountId);
      expect(ledger.entries.length).toBeGreaterThan(0);
      expect(typeof ledger.entries[0].balanceAfter).toBe('number');
    }
    const bySource = await client.accountingJournals({ sourceType: 'SALE' });
    expect(bySource.entries.every((e) => e.sourceType === 'SALE')).toBe(true);
  });

  it('GST: the three returns for this month and their files', async () => {
    await signIn();
    const period = gstMonth(today);
    const r1 = await client.gstr1(period);
    expect(Array.isArray(r1.hsnIssues)).toBe(true);
    gstr1Groups(r1);
    gstr2Groups(await client.gstr2(period));
    expect(gstr3bGroups(await client.gstr3b(period)).length).toBeGreaterThan(0);
    const excel = await download(client.gstFile('gstr1', period));
    expect(excel.status).toBe(200);
    expect(excel.disposition).toContain(gstFileName('gstr1', period));
    const json = await download(client.gstFile('gstr1-json', period));
    expect(json.status).toBe(200);
    expect(json.disposition).toContain(gstFileName('gstr1-json', period));
    const b3 = await download(client.gstFile('gstr3b', period));
    expect(b3.disposition).toContain(gstFileName('gstr3b', period));
  });

  it('a busy analytics server answers 503 with Retry-After, which the app reads', async () => {
    await signIn();
    const results = await Promise.allSettled(
      Array.from({ length: 40 }, () => client.analyticsInventory()),
    );
    const busy = results
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map((r) => r.reason as unknown);
    console.log('[contract] busy answers', busy.length, 'of', results.length);
    expect(busy.length).toBeGreaterThan(0);
    expect(busy.every((e) => isNotReachable(e) && e.status === 503)).toBe(true);
    expect(busyWait(busy[0])).toBe(10);
  });
});
