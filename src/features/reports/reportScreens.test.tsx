import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { JournalEntry, MisMoneyReport, TrialBalance } from '../../api/contracts';
import { NotReachable, ServerRefusal } from '../../api/transport';
import { makePeriod } from '../../lib/reportPeriod';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { AnalyticsReportScreen } from './AnalyticsReportScreen';
import { AnalyticsScreen } from './AnalyticsScreen';
import { BooksScreen } from './BooksScreen';
import { GstReturnsScreen, monthLabel } from './GstReturnsScreen';
import { JournalEntryScreen, JournalScreen } from './JournalScreens';
import { AccountLedgerScreen, LedgerScreen } from './LedgerScreens';
import { CustomerMoneyScreen, VendorMoneyScreen } from './MoneyReportScreen';
import { StockValueScreen } from './StockValueScreen';
import { TrialBalanceScreen } from './TrialBalanceScreen';

const SALES = {
  summary: {
    totalRevenue: 6961,
    totalPurchases: 39,
    averageOrderValue: 178.49,
    totalTax: 838.7,
    totalDiscount: 0,
  },
  topProducts: [],
  timeSeries: [
    { period: '2026-12-30', revenue: 2961, purchaseCount: 19, averageOrderValue: 155.84 },
    { period: '2026-12-31', revenue: 4000, purchaseCount: 20, averageOrderValue: 200 },
  ],
  periodComparison: { revenueChangePercent: 12 },
};

const MONEY: MisMoneyReport = {
  from: '2026-12-01',
  to: '2026-12-31',
  summary: {
    openingBalanceTotal: 0,
    periodCashTotal: 139,
    periodOnlineTotal: 0,
    periodCreditTotal: 547,
    periodPurchaseOrSaleTotal: 686,
    currentBalanceTotal: 547,
  },
  rows: [
    {
      txnId: 't1',
      txnType: 'SALE',
      txnTypeLabel: 'Sale',
      partyName: 'Meena Iyer',
      txnDate: '2026-12-31',
      refNo: 'INV-1',
      totalAmount: 140,
      cashAmount: 0,
      onlineAmount: 0,
      creditAmount: 140,
      balanceAfter: 407,
      opening: false,
    },
  ],
  page: 0,
  size: 50,
  totalItems: 2,
};

const TB: TrialBalance = {
  asOf: '2026-12-31',
  totalDebit: 3009,
  totalCredit: 3009,
  rows: [
    {
      accountId: 'cash',
      accountCode: '1100',
      accountName: 'Cash in Hand',
      accountType: 'ASSET',
      normalBalance: 'DEBIT',
      debitTurnover: 3009,
      creditTurnover: 0,
      debitBalance: 3009,
      creditBalance: 0,
    },
    {
      accountId: 'sales',
      accountCode: '4100',
      accountName: 'Sales',
      accountType: 'REVENUE',
      normalBalance: 'CREDIT',
      debitTurnover: 0,
      creditTurnover: 3009,
      debitBalance: 0,
      creditBalance: 3009,
    },
  ],
};

const ENTRY: JournalEntry = {
  id: 'j1',
  entryNo: 'JE-000039',
  txnDate: '2026-12-31',
  postedAt: '2026-12-31T10:26:02Z',
  sourceType: 'SALE',
  status: 'POSTED',
  narration: 'Sale · INV-00039',
  lines: [
    {
      lineIndex: 0,
      accountId: 'cash',
      accountCode: '1100',
      accountName: 'Cash in Hand',
      debit: 140,
      credit: 0,
    },
    {
      lineIndex: 1,
      accountId: 'sales',
      accountCode: '4100',
      accountName: 'Sales',
      debit: 0,
      credit: 140,
    },
  ],
  totalDebit: 140,
  totalCredit: 140,
};

const JOURNALS = { entries: [ENTRY], page: 0, size: 20, totalItems: 1, totalPages: 1 };

function busy(seconds: number): NotReachable {
  const error = new NotReachable('SERVER_ERROR', 503);
  error.retryAfterSeconds = seconds;
  return error;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('analytics', () => {
  it('the hub loads one sales call (headline and trend) and opens a report with its period', async () => {
    const client = fakeClient({ salesChart: async () => SALES });
    renderScreen(<AnalyticsScreen />, { client });
    expect(screen.getByTestId('analytics-loading')).toBeTruthy();
    expect((await screen.findByTestId('analytics-headline-revenue-value')).textContent).toBe(
      '₹\u00a06,961.00',
    );
    expect(client.salesChart).toHaveBeenCalledTimes(1);
    expect(client.salesChart).toHaveBeenCalledWith(
      expect.objectContaining({ groupBy: 'product', topN: 1, compare: true }),
    );
    // The trend is drawn from the same answer: the last point is read out.
    expect(screen.getByTestId('analytics-trend-readout-revenue').textContent).toBe(
      '₹\u00a04,000.00',
    );
    expect(client.profitChart).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('analytics-open-profit'));
    expect(navigation.navigate).toHaveBeenCalledWith(
      'AnalyticsReport',
      expect.objectContaining({ kind: 'profit' }),
    );
  });

  it('a busy server is answered calmly, with Try again after its wait', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let calls = 0;
    const client = fakeClient({
      salesChart: async () => {
        calls += 1;
        if (calls === 1) throw busy(10);
        return SALES;
      },
    });
    renderScreen(<AnalyticsScreen />, { client });
    const notice = await screen.findByTestId('analytics-error');
    expect(notice.textContent).toContain('busy with other reports');
    expect(notice.textContent).toContain('try again in 10 seconds');
    expect(screen.queryByTestId('analytics-error-action')).toBeNull();
    // Let the notice's wait timer start, then let the server's 10 seconds pass.
    await act(async () => undefined);
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    fireEvent.click(await screen.findByTestId('analytics-error-action'));
    expect(await screen.findByTestId('analytics-headline')).toBeTruthy();
  });

  it('shows a module refusal word for word', async () => {
    route.params = { kind: 'sales', period: makePeriod('today', '2026-12-31') };
    const client = fakeClient({
      salesChart: async () => {
        throw new ServerRefusal(403, 'You do not have access to this module');
      },
    });
    renderScreen(<AnalyticsReportScreen />, { client });
    expect((await screen.findByTestId('analytics-report-error')).textContent).toContain(
      'You do not have access to this module',
    );
  });
});

describe('MIS', () => {
  it('vendor money: the web filters narrow the rows; share asks PDF or Excel', async () => {
    const client = fakeClient({ misMoneyRows: async () => ({ ...MONEY, totalItems: 1 }) });
    const { services } = renderScreen(<VendorMoneyScreen />, { client });
    expect(await screen.findByTestId('money-row-0')).toBeTruthy();
    expect(client.misMoneyRows).toHaveBeenLastCalledWith(
      'vendor',
      expect.objectContaining({ page: 0, txnTypes: undefined, moneyFilter: undefined, q: '' }),
    );
    // Types (tick several), how it was settled and the search live in the Filters sheet.
    expect(screen.queryByTestId('money-active')).toBeNull();
    fireEvent.click(screen.getByTestId('money-filter'));
    fireEvent.click(screen.getByTestId('money-types-PAYMENT'));
    fireEvent.click(screen.getByTestId('money-types-PURCHASE'));
    fireEvent.click(screen.getByTestId('money-settled-HAS_CREDIT'));
    fireEvent.change(screen.getByTestId('money-search'), { target: { value: ' gt/26 ' } });
    fireEvent.click(screen.getByTestId('money-filters-apply'));
    await waitFor(() =>
      expect(client.misMoneyRows).toHaveBeenLastCalledWith(
        'vendor',
        expect.objectContaining({
          txnTypes: ['PURCHASE', 'PAYMENT'],
          moneyFilter: 'HAS_CREDIT',
          q: 'gt/26',
        }),
      ),
    );
    expect(screen.getByTestId('money-active-type-PAYMENT').textContent).toBe('Payments');
    expect(screen.getByTestId('money-active-settled').textContent).toBe('Has credit');
    // A row is one line and the amount; the split and the balance open in a sheet.
    fireEvent.click(await screen.findByTestId('money-row-0'));
    expect(screen.getByTestId('report-item-more-balance')).toBeTruthy();
    fireEvent.click(screen.getByTestId('money-active-type-PURCHASE'));
    await waitFor(() =>
      expect(client.misMoneyRows).toHaveBeenLastCalledWith(
        'vendor',
        expect.objectContaining({ txnTypes: ['PAYMENT'], moneyFilter: 'HAS_CREDIT' }),
      ),
    );
    await screen.findByTestId('money-row-0');
    fireEvent.click(screen.getByTestId('money-share'));
    fireEvent.click(screen.getByTestId('money-share-sheet-option-xlsx'));
    await waitFor(() =>
      expect(services.invoices.shareFile).toHaveBeenCalledWith(
        expect.objectContaining({ url: 'https://api.test/mis/vendor-money/excel' }),
        expect.stringMatching(/^vendor-money-\d{4}-\d{2}-01/),
        'xlsx',
      ),
    );
    // The file is asked for with the same filters as the rows.
    expect(client.misFile).toHaveBeenLastCalledWith(
      'vendor-money',
      expect.objectContaining({ txnTypes: ['PAYMENT'], moneyFilter: 'HAS_CREDIT' }),
      'excel',
    );
  });

  it('a busy file download says so', async () => {
    const client = fakeClient({ misMoneyRows: async () => ({ ...MONEY, totalItems: 1 }) });
    const { services } = renderScreen(<VendorMoneyScreen />, {
      client,
      services: {
        invoices: {
          share: vi.fn(async () => undefined),
          sharePdf: vi.fn(async () => undefined),
          shareFile: vi.fn(async () => {
            throw new Error('Unable to download file: response has status 503');
          }),
          clear: vi.fn(async () => undefined),
        },
      },
    });
    await screen.findByTestId('money-row-0');
    fireEvent.click(screen.getByTestId('money-share'));
    fireEvent.click(screen.getByTestId('money-share-sheet-option-pdf'));
    expect((await screen.findByTestId('money-share-problem')).textContent).toContain(
      'Another report is being prepared',
    );
    expect(services.invoices.shareFile).toHaveBeenCalledTimes(1);
  });

  it('customer money pages with Show more; Sales by day draws the days and how bills were paid', async () => {
    const day = (date: string, netSales: number, profit: number) => ({
      date,
      orderCount: 2,
      cash: 139,
      online: 0,
      credit: 547,
      grandTotal: netSales,
      tax: 50.44,
      profit,
      refundCount: 0,
      refundAmount: 0,
      netSales,
      subTotal: 635.56,
      discount: 0,
      cost: 580,
      margin: 8.1,
    });
    const client = fakeClient({
      misMoneyRows: async (_side: string, q: { page: number }) =>
        q.page === 0 ? MONEY : { ...MONEY, rows: [{ ...MONEY.rows[0], txnId: 't2' }], page: 1 },
      misSalesRows: async () => ({
        from: '2026-12-01',
        to: '2026-12-31',
        summary: {
          count: 4,
          gross: 986,
          tax: 50.44,
          cashTotal: 139,
          onlineTotal: 0,
          creditTotal: 547,
          profit: 85.56,
          refundCount: 0,
          refundAmount: 0,
          netSales: 986,
        },
        rows: [day('2026-12-31', 686, 55.56), day('2026-12-30', 300, 30)],
        page: 0,
        size: 50,
        totalItems: 2,
      }),
    });
    renderScreen(<CustomerMoneyScreen />, { client });
    expect((await screen.findByTestId('money-figures-now-value')).textContent).toBe(
      '₹\u00a0547.00',
    );
    fireEvent.click(screen.getByTestId('money-more'));
    expect(await screen.findByTestId('money-row-1')).toBeTruthy();
    expect(screen.queryByTestId('money-more')).toBeNull();
    fireEvent.click(screen.getByTestId('money-tabs-sales'));
    expect(await screen.findByTestId('money-day-2026-12-31')).toBeTruthy();
    expect(screen.getByTestId('money-figures-net-value').textContent).toBe('₹\u00a0986.00');
    // How the bills were paid: the server's three totals in the legend.
    expect(screen.getByTestId('money-paid-legend-credit-value').textContent).toBe('₹\u00a0547.00');
    // The days, oldest first; the latest is read out, a tap reads another day.
    expect(screen.getByTestId('money-trend-readout-when').textContent).toBe(
      '31\u00a0Dec\u00a02026',
    );
    fireEvent.click(screen.getByTestId('money-trend-point-0'));
    expect(screen.getByTestId('money-trend-readout-net').textContent).toBe('₹\u00a0300.00');
    expect(screen.getByTestId('money-trend-readout-profit').textContent).toBe('₹\u00a030.00');
    // A day's sheet has the rest of the web's columns.
    fireEvent.click(screen.getByTestId('money-day-2026-12-31'));
    expect(screen.getByTestId('report-item-more-cost-value').textContent).toBe('₹\u00a0580.00');
    expect(screen.getByTestId('report-item-more-margin-value').textContent).toBe('8.1%');
  });

  it('stock value: the web tick boxes as chips; a batch sheet has every column and opens it', async () => {
    const client = fakeClient({
      misStockRows: async () => ({
        summary: {
          lotCount: 1,
          onHandQty: 3,
          costValuation: 765,
          sellValuation: 885,
          potentialProfit: 120,
          lowStockCount: 1,
          deadStockCount: 0,
        },
        rows: [
          {
            inventoryId: 'i1',
            name: 'Atta',
            onHand: 3,
            threshold: 5,
            costPrice: 255,
            sellPrice: 295,
            costValue: 765,
            sellValue: 885,
            potentialProfit: 120,
            soldCount: 7,
            lowStock: true,
            deadStock: false,
          },
        ],
        page: 0,
        size: 50,
        totalItems: 1,
      }),
    });
    renderScreen(<StockValueScreen />, { client });
    fireEvent.click(await screen.findByTestId('stock-value-row-i1'));
    expect(screen.getByTestId('report-item-more-costPrice-value').textContent).toBe(
      '₹\u00a0255.00',
    );
    expect(screen.getByTestId('report-item-more-threshold-value').textContent).toBe('5');
    fireEvent.click(screen.getByTestId('report-item-action'));
    expect(navigation.navigate).toHaveBeenCalledWith('ProductDetail', { id: 'i1' });
    expect(screen.getByTestId('stock-value-split-legend-profit-value').textContent).toBe(
      '₹\u00a0120.00',
    );
    fireEvent.click(screen.getByTestId('stock-value-filter-both'));
    await waitFor(() =>
      expect(client.misStockRows).toHaveBeenLastCalledWith(
        expect.objectContaining({ lowStockOnly: true, deadStockOnly: true }),
      ),
    );
  });
});

describe('books', () => {
  it('overview: server balances, latest entries, the statements; only Rebuild on the computer', async () => {
    const client = fakeClient({
      accountingTrialBalance: async () => TB,
      accountingJournals: async () => JOURNALS,
    });
    const { services } = renderScreen(<BooksScreen />, { client });
    // Plain money on the overview: no Dr / Cr.
    expect((await screen.findByTestId('books-account-1100-amount')).textContent).toBe(
      '₹\u00a03,009.00',
    );
    expect(client.accountingJournals).toHaveBeenCalledWith({ page: 0, size: 10 });
    fireEvent.click(screen.getByTestId('books-entry-j1'));
    expect(navigation.navigate).toHaveBeenCalledWith('JournalEntry', { id: 'j1' });
    fireEvent.click(screen.getByTestId('books-account-1100'));
    expect(navigation.navigate).toHaveBeenCalledWith(
      'AccountLedger',
      expect.objectContaining({ accountId: 'cash', balance: '₹\u00a03,009.00 Dr' }),
    );
    fireEvent.click(screen.getByTestId('books-open-profit-loss'));
    expect(navigation.navigate).toHaveBeenCalledWith('ProfitLoss');
    fireEvent.click(screen.getByTestId('books-open-vendors'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorAccounts');
    // The owner may write to the books: New entry and Opening balances are offered.
    fireEvent.click(screen.getByTestId('books-new-entry'));
    expect(navigation.navigate).toHaveBeenCalledWith('JournalNew');
    expect(screen.getByTestId('books-opening')).toBeTruthy();
    // Rebuild books is the one thing left on the computer.
    expect(screen.queryByTestId('books-computer-1')).toBeNull();
    fireEvent.click(screen.getByTestId('books-computer-0'));
    expect(services.openUrl).toHaveBeenCalledWith('https://stockkart.co.in/dashboard/accounting');
  });

  it('a plan without accounting shows the server text and the plan line', async () => {
    const client = fakeClient({
      accountingTrialBalance: async () => {
        throw new ServerRefusal(402, 'Accounting is not in your plan', 'FEATURE_NOT_IN_PLAN');
      },
    });
    renderScreen(<BooksScreen />, { client });
    const notice = await screen.findByTestId('books-error');
    expect(notice.textContent).toContain('Accounting is not in your plan');
    expect(notice.textContent).toContain('My Plan');
  });

  it('entries: dates are widened a day each side; a source chip drops the dates', async () => {
    const client = fakeClient({ accountingJournals: async () => JOURNALS });
    renderScreen(<JournalScreen />, { client });
    expect(await screen.findByTestId('journal-entry-j1')).toBeTruthy();
    const first = client.accountingJournals.mock.calls[0][0] as { from: string; to: string };
    expect(first.from < `${first.to}`).toBe(true);
    expect(first.from.endsWith('-01')).toBe(false);
    fireEvent.click(screen.getByTestId('journal-filter-SALE'));
    await waitFor(() =>
      expect(client.accountingJournals).toHaveBeenLastCalledWith({ sourceType: 'SALE', page: 0 }),
    );
    expect(screen.queryByTestId('journal-period')).toBeNull();
  });

  it('an entry shows its lines with Dr / Cr and the server totals', async () => {
    route.params = { id: 'j1' };
    const client = fakeClient({ accountingJournal: async () => ENTRY });
    renderScreen(<JournalEntryScreen />, { client });
    expect((await screen.findByTestId('journal-line-0')).textContent).toContain('₹\u00a0140.00 Dr');
    expect(screen.getByTestId('journal-line-1').textContent).toContain('₹\u00a0140.00 Cr');
    expect(screen.getByTestId('journal-entry-totals').textContent).toContain('₹\u00a0140.00');
    expect(screen.getByTestId('journal-entry-reverse')).toBeTruthy();
  });

  it('ledger lists accounts with entries; an account shows its rows', async () => {
    const client = fakeClient({
      accountingTrialBalance: async () => TB,
      accountingLedger: async () => ({
        account: {
          id: 'cash',
          code: '1100',
          name: 'Cash in Hand',
          type: 'ASSET',
          normalBalance: 'DEBIT',
        },
        entries: [
          {
            id: 'l1',
            journalEntryId: 'j1',
            journalEntryNo: 'JE-000039',
            sourceType: 'SALE',
            txnDate: '2026-12-31',
            postedAt: '2026-12-31T10:26:02Z',
            debit: 139,
            credit: 0,
            balanceAfter: 3009,
          },
        ],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      }),
    });
    renderScreen(<LedgerScreen />, { client });
    fireEvent.click(await screen.findByTestId('ledger-account-4100'));
    expect(navigation.navigate).toHaveBeenCalledWith(
      'AccountLedger',
      expect.objectContaining({ accountId: 'sales', balance: '₹\u00a03,009.00 Cr' }),
    );
    route.params = {
      accountId: 'cash',
      name: 'Cash in Hand',
      code: '1100',
      balance: '₹\u00a03,009.00 Dr',
    };
    renderScreen(<AccountLedgerScreen />, { client });
    expect((await screen.findByTestId('account-ledger-row-l1')).textContent).toContain(
      'Balance ₹\u00a03,009.00',
    );
    expect(client.accountingLedger).toHaveBeenCalledWith(
      'cash',
      expect.objectContaining({ page: 0 }),
    );
  });

  it('trial balance: the two server totals and accounts by type, no subtotals', async () => {
    const client = fakeClient({ accountingTrialBalance: async () => TB });
    renderScreen(<TrialBalanceScreen />, { client });
    expect((await screen.findByTestId('trial-total-dr')).textContent).toBe('₹\u00a03,009.00');
    expect(client.accountingTrialBalance).toHaveBeenCalledWith(undefined);
    expect(screen.getByTestId('trial-account-4100').textContent).toContain('₹\u00a03,009.00 Cr');
    fireEvent.click(screen.getByTestId('trial-as-of-day'));
    expect(await screen.findByTestId('trial-day')).toBeTruthy();
  });
});

describe('GST returns', () => {
  it('loads one return; GSTR-1 shares Excel or the portal JSON; HSN issues listed', async () => {
    const client = fakeClient({
      gstr1: async () => ({
        period: '2026-12',
        b2cs: { summary: { totalTaxableValue: 6122.44 } },
        hsnIssues: [{ documentNo: 'INV-1', itemName: 'Maggi', hsn: null }],
      }),
      gstr3b: async () => ({
        period: '2026-12',
        section61: { cgstPayable: 419.35, cgstPaidByCash: 419.35 },
      }),
    });
    const { services } = renderScreen(<GstReturnsScreen />, { client });
    expect((await screen.findByTestId('gst-b2cs')).textContent).toContain('₹\u00a06,122.44');
    expect(client.gstr3b).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('See the lines'));
    expect(screen.getByTestId('gst-hsn-0').textContent).toBe('INV-1 · Maggi · no HSN');
    fireEvent.click(screen.getByTestId('gst-share'));
    fireEvent.click(screen.getByTestId('gst-file-option-gstr1-json'));
    await waitFor(() =>
      expect(services.invoices.shareFile).toHaveBeenCalledWith(
        expect.objectContaining({ url: expect.stringContaining('gstr1-json') }),
        expect.stringMatching(/^GSTR1_\d{6}\.json$/),
        'json',
      ),
    );
    fireEvent.click(screen.getByTestId('gst-return-gstr3b'));
    expect((await screen.findByTestId('gst-cgst')).textContent).toContain('Paid in cash');
  });

  it('a missing shop state is the server text word for word; share stays off', async () => {
    const client = fakeClient({
      gstr1: async () => {
        throw new ServerRefusal(422, 'Shop state is not configured.', 'GST_CONFIGURATION_MISSING');
      },
    });
    renderScreen(<GstReturnsScreen />, { client });
    expect((await screen.findByTestId('gst-error')).textContent).toContain(
      'Shop state is not configured.',
    );
    expect(screen.getByTestId('gst-share').getAttribute('aria-disabled')).toBe('true');
  });

  it('month labels', () => {
    expect(monthLabel('2026-12')).toBe('Dec\u00a02026');
  });
});
