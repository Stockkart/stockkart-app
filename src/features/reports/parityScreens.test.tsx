/**
 * Parity: reports, analytics and accounting. The analytics reports with their charts and
 * drill-downs, Profit & loss, Balance sheet, the chart of accounts, a manual entry, Reverse,
 * opening balances, the party accounts and the GST line lists, rendered with a fake client.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { JournalEntry } from '../../api/contracts';
import type { AccountFull } from '../../api/reportsContracts';
import { NotReachable, ServerRefusal } from '../../api/transport';
import { makePeriod } from '../../lib/reportPeriod';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { ChartOfAccountsScreen } from './accounting/ChartOfAccountsScreen';
import { JournalNewScreen, OpeningBalancesScreen } from './accounting/JournalNewScreen';
import { CustomerAccountsScreen, PartyStatementScreen } from './accounting/PartyScreens';
import { BalanceSheetScreen, ProfitLossScreen } from './accounting/StatementScreens';
import { CustomerRecordScreen, ProductRecordScreen } from './analytics/RecordScreens';
import { AnalyticsReportScreen } from './AnalyticsReportScreen';
import { BooksScreen } from './BooksScreen';
import { GstLinesScreen } from './GstLinesScreen';
import { GstReturnsScreen } from './GstReturnsScreen';
import { JournalEntryScreen, JournalScreen } from './JournalScreens';

const PERIOD = makePeriod('custom', '2026-12-31', { from: '2026-12-01', to: '2026-12-31' });

const SALES = {
  summary: {
    totalRevenue: 6961,
    totalPurchases: 39,
    averageOrderValue: 178.49,
    totalTax: 838.7,
    totalDiscount: 0,
  },
  topProducts: [
    {
      inventoryId: 'i1',
      productName: 'Surf Excel 1kg',
      companyName: 'HUL',
      totalQuantitySold: 21,
      totalRevenue: 2940,
      numberOfSales: 10,
    },
    {
      inventoryId: 'i2',
      productName: 'Maggi',
      companyName: 'Nestle',
      totalQuantitySold: 60,
      totalRevenue: 840,
      numberOfSales: 22,
    },
  ],
  timeSeries: [
    { period: '2026-12-30', revenue: 2961, purchaseCount: 19, averageOrderValue: 155.84 },
    { period: '2026-12-31', revenue: 4000, purchaseCount: 20, averageOrderValue: 200 },
  ],
  periodComparison: {
    previousPeriod: {
      totalRevenue: 5800,
      totalPurchases: 30,
      averageOrderValue: 193.33,
      totalTax: 0,
      totalDiscount: 0,
    },
    revenueChangePercent: 20,
  },
};

describe('analytics reports with charts', () => {
  it('Sales: one call for the summary, trend and top products; by company loads after it; another bucket asks only for the trend', async () => {
    route.params = { kind: 'sales', period: PERIOD };
    const client = fakeClient({
      salesChart: async (q: { groupBy: string; timeSeries?: string }) =>
        q.groupBy === 'company'
          ? {
              ...SALES,
              salesByCompany: [
                { groupKey: 'HUL', totalQuantitySold: 21, totalRevenue: 2940, numberOfSales: 10 },
                { groupKey: 'Nestle', totalQuantitySold: 60, totalRevenue: 840, numberOfSales: 22 },
              ],
            }
          : q.timeSeries === 'week'
          ? {
              ...SALES,
              timeSeries: [
                {
                  period: '2026-12-28_week',
                  revenue: 6961,
                  purchaseCount: 39,
                  averageOrderValue: 178.49,
                },
              ],
            }
          : SALES,
    });
    renderScreen(<AnalyticsReportScreen />, { client });
    expect((await screen.findByTestId('analytics-report-figures-revenue-value')).textContent).toBe(
      '₹\u00a06,961.00',
    );
    expect(client.salesChart.mock.calls[0][0]).toMatchObject({
      groupBy: 'product',
      timeSeries: 'day',
      topN: 10,
      compare: true,
    });
    // The trend and the top products come from that same answer.
    expect(screen.getByTestId('sales-trend-readout-revenue').textContent).toBe('₹\u00a04,000.00');
    expect(screen.getByTestId('sales-products-bars-0-value').textContent).toBe('₹\u00a02,940.00');
    expect(screen.getByTestId('sales-before-revenue-value').textContent).toBe('₹\u00a05,800.00');
    // Units instead of value re-ranks the same rows, no new call.
    fireEvent.click(screen.getByTestId('sales-products-figure-units'));
    expect(screen.getByTestId('sales-products-bars-0-value').textContent).toBe('60');
    // The same rows as a ring: the legend carries the numbers.
    fireEvent.click(screen.getByTestId('sales-products-view-ring'));
    expect(screen.getByTestId('sales-products-ring-legend-i2-value').textContent).toBe('60');
    // By company is its own call, made after the first.
    expect((await screen.findByTestId('sales-company-chart-bars-0-value')).textContent).toBe(
      '₹\u00a02,940.00',
    );
    expect(client.salesChart.mock.calls[1][0]).toMatchObject({ groupBy: 'company', topN: 1 });
    expect(client.salesChart.mock.calls[1][0].timeSeries).toBeUndefined();
    // Another bucket: one more call, for the trend alone.
    fireEvent.click(screen.getByTestId('sales-trend-grain-week'));
    await waitFor(() =>
      expect(screen.getByTestId('sales-trend-readout-when').textContent).toBe(
        'Week from 28\u00a0Dec\u00a02026',
      ),
    );
    expect(client.salesChart).toHaveBeenCalledTimes(3);
    expect(client.salesChart.mock.calls[2][0]).toMatchObject({ timeSeries: 'week', topN: 1 });
    expect(client.salesChart.mock.calls[2][0].compare).toBeUndefined();
  });

  it('Profit: groups, the cost trend, selling below MRP, and a low-margin line the user picks', async () => {
    route.params = { kind: 'profit', period: PERIOD };
    const profit = {
      totalRevenue: 5000,
      totalCost: 4000,
      totalGrossProfit: 1000,
      overallMarginPercent: 20,
      totalItemsSold: 80,
      totalPurchases: 39,
      lowMarginProducts: [
        {
          inventoryId: 'i9',
          productName: 'Sugar',
          totalQuantitySold: 10,
          totalRevenue: 400,
          totalCost: 390,
          grossProfit: 10,
          marginPercent: 2.5,
        },
      ],
      profitByProduct: [
        {
          groupKey: 'Sugar',
          totalQuantitySold: 10,
          totalRevenue: 400,
          totalCost: 390,
          grossProfit: 10,
          marginPercent: 2.5,
          numberOfSales: 4,
        },
      ],
      profitByBusinessType: [
        {
          groupKey: 'GROCERY',
          totalQuantitySold: 80,
          totalRevenue: 5000,
          totalCost: 4000,
          grossProfit: 1000,
          marginPercent: 20,
          numberOfSales: 39,
        },
      ],
      discountImpact: {
        totalDiscountGiven: 120,
        totalRevenueWithDiscount: 5000,
        estimatedRevenueWithoutDiscount: 5120,
        revenueLostToDiscount: 120,
        discountPercentOfRevenue: 2.4,
        totalItemsWithDiscount: 12,
        totalItemsSold: 80,
        averageDiscountPerItem: 10,
      },
      costPriceTrends: [
        {
          period: '2026-12-31',
          averageCostPrice: 50,
          averagePriceToRetail: 62.5,
          averageMargin: 12.5,
          averageMarginPercent: 20,
          totalItemsSold: 80,
        },
      ],
      meta: { lowMarginThreshold: 10 },
    };
    const client = fakeClient({ profitChart: async () => profit });
    renderScreen(<AnalyticsReportScreen />, { client });
    expect((await screen.findByTestId('analytics-report-figures-profit-value')).textContent).toBe(
      '₹\u00a01,000.00',
    );
    expect(screen.getByTestId('profit-products-bars-0-value').textContent).toBe('₹\u00a010.00');
    expect(screen.getByTestId('profit-trend-readout-price').textContent).toBe('₹\u00a062.50');
    expect(screen.getByTestId('profit-discount-given-value').textContent).toBe('₹\u00a0120.00');
    expect((await screen.findByTestId('profit-type-chart-bars-0-value')).textContent).toBe(
      '₹\u00a01,000.00',
    );
    expect(screen.getByTestId('analytics-item-i9').textContent).toContain('2.5%');
    fireEvent.click(screen.getByTestId('profit-margin-20'));
    await waitFor(() =>
      expect(client.profitChart).toHaveBeenLastCalledWith(
        expect.objectContaining({ groupBy: 'product', lowMarginThreshold: 20 }),
      ),
    );
  });

  it('Stock: no dates; the value split, the expiry counts, Show more pages, and the limits', async () => {
    route.params = { kind: 'stock', period: PERIOD };
    const row = (id: string, name: string) => ({
      inventoryId: id,
      productName: name,
      currentCount: 3,
      daysSinceReceived: 2,
      costValue: 30,
    });
    const client = fakeClient({
      stockAnalytics: async () => ({
        summary: {
          totalProducts: 10,
          lowStockProducts: 4,
          expiredProducts: 0,
          expiringSoonProducts: 0,
          deadStockProducts: 4,
          totalCostValue: 24596,
          totalRetailValue: 29227,
          totalPotentialProfit: 4631,
        },
        lowStockItems: [row('i1', 'Maggi')],
        listTotals: { lowStockItems: 2, allItems: 10 },
      }),
      stockAnalyticsItems: async () => ({
        list: 'lowStockItems',
        items: [row('i1', 'Maggi'), row('i2', 'Atta')],
        page: 1,
        size: 20,
        total: 2,
      }),
      expiryBuckets: async () => ({
        expired: 2,
        expiringWithin7Days: 1,
        expiringWithinSoonDays: 5,
        expiringSoonTotal: 6,
        expiringSoonDays: 30,
      }),
    });
    renderScreen(<AnalyticsReportScreen />, { client });
    expect(await screen.findByTestId('analytics-item-lowStockItems-i1')).toBeTruthy();
    expect(screen.queryByTestId('analytics-report-period')).toBeNull();
    expect(screen.getByTestId('stock-value-legend-profit-value').textContent).toBe(
      '₹\u00a04,631.00',
    );
    expect((await screen.findByTestId('stock-expiry-bars-2-value')).textContent).toBe('5');
    expect(screen.getByTestId('analytics-report-more').textContent).toBe('Showing 1 of 2');
    // Show more asks the server for the next page; a row it already has is not doubled.
    fireEvent.click(screen.getByTestId('stock-more'));
    expect(await screen.findByTestId('analytics-item-lowStockItems-i2')).toBeTruthy();
    expect(client.stockAnalyticsItems).toHaveBeenCalledWith(
      expect.objectContaining({ list: 'lowStockItems', page: 1 }),
    );
    expect(screen.getAllByTestId('analytics-item-lowStockItems-i1')).toHaveLength(1);
    expect(screen.queryByTestId('stock-more')).toBeNull();
    // A row's sheet has the rest of the columns.
    fireEvent.click(screen.getByTestId('analytics-item-lowStockItems-i2'));
    expect(screen.getByTestId('report-item-more-left-value').textContent).toBe('3');
    // The limits: a bad number is said under its box; good ones are sent.
    fireEvent.click(screen.getByTestId('stock-limits'));
    fireEvent.change(screen.getByTestId('stock-limit-low-input'), { target: { value: '1.5' } });
    fireEvent.click(screen.getByTestId('stock-limits-apply'));
    expect(screen.getByTestId('stock-limit-low-error').textContent).toBe(
      'Enter a whole number, 1 or more.',
    );
    fireEvent.change(screen.getByTestId('stock-limit-low-input'), { target: { value: '5' } });
    fireEvent.change(screen.getByTestId('stock-limit-dead-input'), { target: { value: '60' } });
    fireEvent.click(screen.getByTestId('stock-limits-apply'));
    await waitFor(() =>
      expect(client.stockAnalytics).toHaveBeenLastCalledWith({
        lowStockThreshold: 5,
        deadStockDays: 60,
        expiringSoonDays: undefined,
      }),
    );
  });

  it('Customers: top customers open a record; Find a customer searches and opens one', async () => {
    route.params = { kind: 'customers', period: PERIOD };
    const client = fakeClient({
      customerChart: async () => ({
        summary: {
          totalCustomers: 12,
          newCustomers: 5,
          returningCustomers: 7,
          averageSpendPerCustomer: 580,
        },
        topCustomers: [
          {
            customerId: 'c1',
            customerName: 'Meena Iyer',
            totalPurchases: 9,
            totalRevenue: 4200,
            averageOrderValue: 466.67,
          },
          {
            customerId: null,
            customerName: '',
            totalPurchases: 3,
            totalRevenue: 300,
            averageOrderValue: 100,
          },
        ],
        meta: { totalPurchases: 39 },
      }),
      customers: async () => ({
        data: [{ customerId: 'c7', name: 'Ravi Kumar', phone: '9876500000' }],
        page: 0,
        limit: 20,
        total: 1,
        totalPages: 1,
      }),
    });
    renderScreen(<AnalyticsReportScreen />, { client });
    fireEvent.click(await screen.findByTestId('customers-top-0'));
    expect(navigation.navigate).toHaveBeenCalledWith(
      'CustomerRecord',
      expect.objectContaining({ customerId: 'c1', name: 'Meena Iyer' }),
    );
    // A walk-in has no record to open.
    expect(screen.getByTestId('customers-top-1').tagName).not.toBe('BUTTON');
    fireEvent.click(screen.getByTestId('customers-find'));
    fireEvent.change(screen.getByTestId('customers-find-sheet-search'), {
      target: { value: 'ravi' },
    });
    fireEvent.click(await screen.findByTestId('customers-find-sheet-result-0'));
    expect(navigation.navigate).toHaveBeenLastCalledWith(
      'CustomerRecord',
      expect.objectContaining({ customerId: 'c7', name: 'Ravi Kumar' }),
    );
  });

  it('Products: the ring keeps the server "Other" row; a product opens its record', async () => {
    route.params = { kind: 'products', period: PERIOD };
    const client = fakeClient({
      productChart: async () => ({
        summary: { quantitySold: 81, revenue: 3780, numberOfBills: 32, averagePrice: 46.67 },
        products: [
          {
            productId: 'p1',
            name: 'Surf Excel 1kg',
            quantitySold: 21,
            revenue: 2940,
            numberOfSales: 10,
          },
          { productId: null, name: 'Other (3)', quantitySold: 60, revenue: 840, numberOfSales: 22 },
        ],
      }),
    });
    renderScreen(<AnalyticsReportScreen />, { client });
    expect((await screen.findByTestId('products-ring-centre')).textContent).toBe('₹\u00a03,780.00');
    expect(screen.getByTestId('products-ring-legend-other-1-value').textContent).toBe(
      '₹\u00a0840.00',
    );
    fireEvent.click(screen.getByTestId('analytics-item-p1'));
    expect(navigation.navigate).toHaveBeenCalledWith(
      'ProductRecord',
      expect.objectContaining({ productId: 'p1', name: 'Surf Excel 1kg' }),
    );
  });

  it('Vendors: ranked sales and the five lists, each row with a sheet', async () => {
    route.params = { kind: 'vendors', period: PERIOD };
    const client = fakeClient({
      vendorAnalytics: async () => ({
        totalVendors: 1,
        totalInventoryValue: 24596,
        totalRevenue: 3500,
        totalExpiredStockValue: 120,
        vendorRevenueAnalytics: [
          {
            vendorId: 'v1',
            vendorName: 'Gupta Traders',
            totalRevenue: 3500,
            totalCost: 3200,
            grossProfit: 300,
            marginPercent: 8.57,
            totalItemsSold: 60,
            totalPurchases: 30,
          },
        ],
        vendorPerformanceAnalytics: [
          {
            vendorId: 'v1',
            vendorName: 'Gupta Traders',
            averageDaysInStock: 41,
            fastMovingItemsPercentage: 25,
            deadStockValue: 900,
            expiredStockValue: 120,
            expiryLossPercentage: 1.5,
            totalExpiredItems: 1,
            totalDeadStockItems: 3,
            riskLevel: 'HIGH',
          },
        ],
      }),
    });
    renderScreen(<AnalyticsReportScreen />, { client });
    expect((await screen.findByTestId('vendors-sales-bars-0-value')).textContent).toBe(
      '₹\u00a03,500.00',
    );
    fireEvent.click(screen.getByTestId('analytics-report-lists-risk'));
    expect(screen.getByTestId('analytics-item-v1-flag').textContent).toBe('High risk');
    fireEvent.click(screen.getByTestId('analytics-report-lists-stock'));
    expect(screen.getByTestId('analytics-report-empty')).toBeTruthy();
  });
});

describe('analytics drill-downs', () => {
  it('a customer record: all-time totals, the open balance, and the bills in the dates', async () => {
    route.params = { customerId: 'c1', name: 'Meena Iyer', period: PERIOD };
    const client = fakeClient({
      customerChart: async () => ({
        summary: {
          totalCustomers: 1,
          newCustomers: 0,
          returningCustomers: 1,
          averageSpendPerCustomer: 0,
        },
        topCustomers: [
          {
            customerId: 'c1',
            customerName: 'Meena Iyer',
            totalPurchases: 9,
            totalRevenue: 4200,
            averageOrderValue: 466.67,
            purchaseCountInPeriod: 2,
          },
        ],
      }),
      customerBalance: async () => ({ customerId: 'c1', status: 'DUE', amount: 407 }),
      customerBills: async () => ({
        purchases: [
          {
            purchaseId: 'p1',
            invoiceNo: 'INV-00039',
            status: 'COMPLETED',
            soldAt: '2026-12-31T05:00:00Z',
            items: [{ name: 'Atta' }],
            grandTotal: 140,
          },
        ],
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      }),
    });
    renderScreen(<CustomerRecordScreen />, { client });
    expect((await screen.findByTestId('customer-record-figures-spent-value')).textContent).toBe(
      '₹\u00a04,200.00',
    );
    expect(client.customerChart).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: 'c1' }),
    );
    expect((await screen.findByTestId('customer-record-figures-balance')).textContent).toContain(
      'They owe you',
    );
    expect((await screen.findByTestId('customer-record-bill-p1')).textContent).toContain(
      'INV-00039',
    );
    expect(client.customerBills).toHaveBeenCalledWith(
      'c1',
      { from: '2026-12-01', to: '2026-12-31' },
      1,
    );
  });

  it('a product record: who buys it, the trend with its bucket, and buyers that open a customer', async () => {
    route.params = { productId: 'p1', name: 'Surf Excel 1kg', period: PERIOD };
    const client = fakeClient({
      productChart: async () => ({
        productId: 'p1',
        productName: 'Surf Excel 1kg',
        summary: {
          quantitySold: 21,
          revenue: 2940,
          numberOfBills: 10,
          averagePrice: 140,
          uniqueCustomers: 6,
        },
        buyers: [
          {
            customerId: 'c1',
            customerName: 'Meena Iyer',
            timesBought: 2,
            quantity: 4,
            amountSpent: 560,
          },
        ],
        buyerSplit: [
          { segment: 'REPEAT', count: 2 },
          { segment: 'ONE_TIME', count: 4 },
        ],
        timeSeries: [{ period: '2026-12-31', quantity: 21, revenue: 2940 }],
      }),
    });
    renderScreen(<ProductRecordScreen />, { client });
    expect((await screen.findByTestId('product-record-trend-readout-quantity')).textContent).toBe(
      '21',
    );
    expect(screen.getByTestId('product-record-split-legend-REPEAT-value').textContent).toBe('2');
    expect(screen.getByTestId('product-record-split-centre').textContent).toBe('6');
    fireEvent.click(screen.getByTestId('product-record-buyer-c1'));
    expect(navigation.navigate).toHaveBeenCalledWith(
      'CustomerRecord',
      expect.objectContaining({ customerId: 'c1', name: 'Meena Iyer' }),
    );
    fireEvent.click(screen.getByTestId('product-record-grain-month'));
    await waitFor(() =>
      expect(client.productChart).toHaveBeenLastCalledWith(
        expect.objectContaining({ productId: 'p1', timeSeries: 'month' }),
      ),
    );
  });
});

const ACCOUNTS: AccountFull[] = [
  {
    id: 'a1',
    code: '1100',
    name: 'Cash in Hand',
    type: 'ASSET',
    normalBalance: 'DEBIT',
    system: true,
    active: true,
  },
  {
    id: 'a2',
    code: '1110',
    name: 'Bank',
    type: 'ASSET',
    normalBalance: 'DEBIT',
    system: true,
    active: true,
  },
  {
    id: 'a3',
    code: '1200',
    name: 'Sundry Debtors',
    type: 'ASSET',
    normalBalance: 'DEBIT',
    system: true,
    active: true,
  },
  {
    id: 'a5',
    code: '5900',
    name: 'Other expenses',
    type: 'EXPENSE',
    normalBalance: 'DEBIT',
    system: true,
    active: true,
  },
  {
    id: 'a6',
    code: '6100',
    name: 'Shop rent',
    type: 'EXPENSE',
    normalBalance: 'DEBIT',
    system: false,
    active: true,
  },
];

const ENTRY: JournalEntry = {
  id: 'j9',
  entryNo: 'JE-000040',
  txnDate: '2026-12-31',
  postedAt: '2026-12-31T10:26:02Z',
  sourceType: 'MANUAL',
  status: 'POSTED',
  narration: 'Cash deposited to bank',
  lines: [
    {
      lineIndex: 0,
      accountId: 'a2',
      accountCode: '1110',
      accountName: 'Bank',
      debit: 500,
      credit: 0,
    },
    {
      lineIndex: 1,
      accountId: 'a1',
      accountCode: '1100',
      accountName: 'Cash in Hand',
      debit: 0,
      credit: 500,
    },
  ],
  totalDebit: 500,
  totalCredit: 500,
};

/** A member whose access has the accounting module switched off. */
const noBooks = {
  shopAccess: async () => ({ role: 'CASHIER', owner: false, modules: { accounting: false } }),
};

describe('statements', () => {
  it('Profit & loss: the server totals, a bar chart of them, and lines that open a ledger', async () => {
    const client = fakeClient({
      profitAndLoss: async () => ({
        from: '2026-12-01',
        to: '2026-12-31',
        revenueLines: [
          {
            accountId: 'a4',
            accountCode: '4100',
            accountName: 'Sales',
            accountType: 'REVENUE',
            amount: 6122.3,
          },
        ],
        expenseLines: [
          {
            accountId: 'a7',
            accountCode: '5100',
            accountName: 'Cost of goods sold',
            accountType: 'EXPENSE',
            amount: 5200,
          },
          {
            accountId: 'a5',
            accountCode: '5900',
            accountName: 'Other expenses',
            accountType: 'EXPENSE',
            amount: 300,
          },
        ],
        totalRevenue: 6122.3,
        totalExpense: 5500,
        netProfit: 622.3,
      }),
    });
    renderScreen(<ProfitLossScreen />, { client });
    expect((await screen.findByTestId('profit-loss-figures-net-value')).textContent).toBe(
      '₹\u00a0622.30',
    );
    expect(screen.getByTestId('profit-loss-chart-1-value').textContent).toBe('₹\u00a05,500.00');
    expect(screen.getByTestId('profit-loss-expense-chart-0-value').textContent).toBe(
      '₹\u00a05,200.00',
    );
    fireEvent.click(screen.getByTestId('profit-loss-income-4100'));
    expect(navigation.navigate).toHaveBeenCalledWith('AccountLedger', {
      accountId: 'a4',
      name: 'Sales',
      code: '4100',
    });
    const [from, to] = client.profitAndLoss.mock.calls[0] as [string, string];
    expect(from.endsWith('-01')).toBe(true);
    expect(from <= to).toBe(true);
  });

  it('Balance sheet: the server totals, its own difference in words, and the three sections', async () => {
    const client = fakeClient({
      balanceSheet: async (asOf: string) => ({
        asOf,
        assets: [
          {
            accountId: 'a1',
            accountCode: '1100',
            accountName: 'Cash in Hand',
            accountType: 'ASSET',
            amount: 30000,
          },
        ],
        liabilities: [],
        equity: [
          {
            accountId: 'a8',
            accountCode: '3100',
            accountName: "Owner's capital",
            accountType: 'EQUITY',
            amount: 29377.7,
          },
        ],
        totalAssets: 30000,
        totalLiabilities: 0,
        totalEquity: 29377.7,
        totalLiabilitiesAndEquity: 29377.7,
        imbalance: 622.3,
      }),
    });
    renderScreen(<BalanceSheetScreen />, { client });
    expect((await screen.findByTestId('balance-sheet-figures-assets-value')).textContent).toBe(
      '₹\u00a030,000.00',
    );
    expect(screen.getByTestId('balance-sheet-difference').textContent).toContain('₹\u00a0622.30');
    expect(screen.getByTestId('balance-sheet-chart-legend-equity-value').textContent).toBe(
      '₹\u00a029,377.70',
    );
    expect(screen.getByTestId('balance-sheet-liabilities-none')).toBeTruthy();
    expect(screen.getByTestId('balance-sheet-assets-1100')).toBeTruthy();
  });
});

describe('chart of accounts', () => {
  it('adds an account: a missing or taken code is said under the box; the server refusal word for word', async () => {
    let refuse = true;
    const client = fakeClient({
      accounts: async () => ACCOUNTS,
      createAccount: async () => {
        if (refuse) {
          refuse = false;
          throw new ServerRefusal(400, 'Code 1300 is reserved for a system account');
        }
        return ACCOUNTS[4];
      },
    });
    renderScreen(<ChartOfAccountsScreen />, { client });
    expect(await screen.findByTestId('accounts-row-6100')).toBeTruthy();
    expect(screen.getByTestId('accounts-row-1100').textContent).toContain('Built in');
    fireEvent.click(screen.getByTestId('accounts-add'));
    fireEvent.click(screen.getByTestId('accounts-new-save'));
    expect(screen.getByTestId('accounts-new-code-error').textContent).toBe(
      'Enter a code for the account.',
    );
    expect(screen.getByTestId('accounts-new-name-error')).toBeTruthy();
    fireEvent.change(screen.getByTestId('accounts-new-code-input'), { target: { value: '6100' } });
    fireEvent.change(screen.getByTestId('accounts-new-name-input'), { target: { value: 'Tea' } });
    fireEvent.click(screen.getByTestId('accounts-new-save'));
    expect(screen.getByTestId('accounts-new-code-error').textContent).toBe(
      'Another account already has this code.',
    );
    expect(client.createAccount).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('accounts-new-code-input'), { target: { value: '1300' } });
    fireEvent.click(screen.getByTestId('accounts-new-type-ASSET'));
    fireEvent.click(screen.getByTestId('accounts-new-save'));
    expect((await screen.findByTestId('accounts-new-problem')).textContent).toBe(
      'Code 1300 is reserved for a system account',
    );
    fireEvent.change(screen.getByTestId('accounts-new-code-input'), { target: { value: '6200' } });
    fireEvent.click(screen.getByTestId('accounts-new-save'));
    await waitFor(() => expect(client.accounts).toHaveBeenCalledTimes(2));
    expect(client.createAccount).toHaveBeenLastCalledWith({
      code: '6200',
      name: 'Tea',
      type: 'ASSET',
    });
  });

  it("renames and switches off only the shop's own accounts, asking before switching off", async () => {
    const client = fakeClient({
      accounts: async () => ACCOUNTS,
      updateAccount: async () => ACCOUNTS[4],
    });
    renderScreen(<ChartOfAccountsScreen />, { client });
    fireEvent.click(await screen.findByTestId('accounts-row-1100'));
    expect(screen.getByTestId('accounts-fixed').textContent).toBe(
      'Built-in accounts cannot be renamed or switched off.',
    );
    expect(screen.queryByTestId('accounts-rename')).toBeNull();
    fireEvent.click(screen.getByTestId('accounts-sheet-close'));
    fireEvent.click(screen.getByTestId('accounts-row-6100'));
    fireEvent.change(screen.getByTestId('accounts-rename-input'), { target: { value: 'Rent' } });
    fireEvent.click(screen.getByTestId('accounts-rename-save'));
    await waitFor(() => expect(client.updateAccount).toHaveBeenCalledWith('a6', { name: 'Rent' }));
    fireEvent.click(await screen.findByTestId('accounts-row-6100'));
    fireEvent.click(screen.getByTestId('accounts-switch-off'));
    expect(client.updateAccount).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('accounts-off-confirm-confirm'));
    await waitFor(() =>
      expect(client.updateAccount).toHaveBeenLastCalledWith('a6', { active: false }),
    );
  });

  it('a member without access to the books sees the chart and no way to change it', async () => {
    const client = fakeClient({ accounts: async () => ACCOUNTS, ...noBooks });
    renderScreen(<ChartOfAccountsScreen />, { client });
    fireEvent.click(await screen.findByTestId('accounts-row-6100'));
    expect(screen.queryByTestId('accounts-add')).toBeNull();
    expect(screen.queryByTestId('accounts-rename')).toBeNull();
    expect(screen.queryByTestId('accounts-switch-off')).toBeNull();
  });
});

describe('a manual entry', () => {
  it('guided: pick what happened, type one amount, confirm, one request, then the saved entry', async () => {
    const client = fakeClient({ accounts: async () => ACCOUNTS, postJournal: async () => ENTRY });
    renderScreen(<JournalNewScreen />, { client });
    fireEvent.click(await screen.findByTestId('journal-template-CASH_TO_BANK'));
    expect(await screen.findByTestId('journal-into')).toBeTruthy();
    expect(screen.getByTestId('journal-into').textContent).toContain('Bank');
    expect(screen.getByTestId('journal-out-of').textContent).toContain('Cash in Hand');
    // Saving with nothing typed says what is missing and sends nothing.
    fireEvent.click(screen.getByTestId('journal-new-save'));
    expect(screen.getByTestId('journal-amount-error').textContent).toBe(
      'Enter an amount above 0, with at most 2 decimals.',
    );
    fireEvent.change(screen.getByTestId('journal-amount-input'), { target: { value: '500' } });
    expect(screen.queryByTestId('journal-amount-error')).toBeNull();
    expect(screen.getByTestId('journal-new-summary-amount').textContent).toBe('₹\u00a0500.00');
    fireEvent.click(screen.getByTestId('journal-new-save'));
    expect(client.postJournal).not.toHaveBeenCalled();
    expect(screen.getByTestId('journal-new-confirm').textContent).toContain(
      '₹\u00a0500.00 goes into Bank and comes out of Cash in Hand',
    );
    fireEvent.click(screen.getByTestId('journal-new-confirm-confirm'));
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('JournalEntry', { id: 'j9' }),
    );
    expect(client.postJournal).toHaveBeenCalledTimes(1);
    expect(client.postJournal).toHaveBeenCalledWith({
      txnDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      narration: 'Cash deposited to bank',
      lines: [
        { accountCode: '1110', debit: 500 },
        { accountCode: '1100', credit: 500 },
      ],
    });
  });

  it('a customer payment asks which customer; another account is one tap away', async () => {
    route.params = { template: 'CUSTOMER_RECEIPT' };
    const client = fakeClient({
      accounts: async () => ACCOUNTS,
      postJournal: async () => ENTRY,
      customers: async () => ({
        data: [{ customerId: 'c1', name: 'Meena Iyer', phone: null }],
        page: 0,
        limit: 20,
        total: 1,
        totalPages: 1,
      }),
    });
    renderScreen(<JournalNewScreen />, { client });
    fireEvent.change(await screen.findByTestId('journal-amount-input'), {
      target: { value: '407' },
    });
    fireEvent.click(screen.getByTestId('journal-new-save'));
    expect(screen.getByTestId('journal-party-credit-1-error').textContent).toBe(
      'Choose who this is for.',
    );
    fireEvent.click(screen.getByTestId('journal-party-credit-1-button'));
    fireEvent.change(screen.getByTestId('journal-party-sheet-search'), {
      target: { value: 'meena' },
    });
    fireEvent.click(await screen.findByTestId('journal-party-sheet-result-0'));
    // Cash is where the money went by default; change it to the bank.
    fireEvent.click(screen.getByTestId('journal-into-button'));
    fireEvent.click(screen.getByTestId('journal-account-1110'));
    fireEvent.click(screen.getByTestId('journal-new-save'));
    fireEvent.click(screen.getByTestId('journal-new-confirm-confirm'));
    await waitFor(() => expect(client.postJournal).toHaveBeenCalledTimes(1));
    expect(client.postJournal.mock.calls[0][0].lines).toEqual([
      { accountCode: '1110', debit: 407 },
      {
        accountCode: '1200',
        credit: 407,
        partyType: 'CUSTOMER',
        partyRefId: 'c1',
        partyDisplayName: 'Meena Iyer',
      },
    ]);
  });

  it('several lines: the bar says whether the two sides match; a difference is not sent', async () => {
    route.params = { template: 'BLANK' };
    const client = fakeClient({ accounts: async () => ACCOUNTS, postJournal: async () => ENTRY });
    renderScreen(<JournalNewScreen />, { client });
    fireEvent.click(await screen.findByTestId('journal-line-0-account-button'));
    fireEvent.click(screen.getByTestId('journal-account-5900'));
    fireEvent.change(screen.getByTestId('journal-line-0-amount-input'), {
      target: { value: '300' },
    });
    fireEvent.click(screen.getByTestId('journal-line-1-account-button'));
    fireEvent.click(screen.getByTestId('journal-account-1100'));
    fireEvent.change(screen.getByTestId('journal-line-1-amount-input'), {
      target: { value: '250' },
    });
    expect(screen.getByTestId('journal-new-summary-text').textContent).toBe(
      'Debit ₹\u00a0300.00 · Credit ₹\u00a0250.00',
    );
    fireEvent.click(screen.getByTestId('journal-new-save'));
    expect(screen.getByTestId('journal-new-summary').textContent).toContain(
      'The two sides must come to the same amount',
    );
    expect(screen.queryByTestId('journal-new-confirm-confirm')).toBeNull();
    // A third line makes up the difference.
    fireEvent.click(screen.getByTestId('journal-add-line'));
    fireEvent.click(screen.getByTestId('journal-line-2-account-button'));
    fireEvent.click(screen.getByTestId('journal-account-1110'));
    fireEvent.change(screen.getByTestId('journal-line-2-amount-input'), {
      target: { value: '50' },
    });
    expect(screen.getByTestId('journal-new-summary').textContent).toContain('Both sides match.');
    fireEvent.click(screen.getByTestId('journal-new-save'));
    fireEvent.click(screen.getByTestId('journal-new-confirm-confirm'));
    await waitFor(() => expect(client.postJournal).toHaveBeenCalledTimes(1));
    expect(client.postJournal.mock.calls[0][0].lines).toEqual([
      { accountCode: '5900', debit: 300 },
      { accountCode: '1100', credit: 250 },
      { accountCode: '1110', credit: 50 },
    ]);
  });

  it('a lost answer is not retried blindly; a refusal is shown word for word', async () => {
    route.params = { template: 'CASH_TO_BANK' };
    let calls = 0;
    const client = fakeClient({
      accounts: async () => ACCOUNTS,
      postJournal: async () => {
        calls += 1;
        if (calls === 1) throw new NotReachable('TIMEOUT');
        throw new ServerRefusal(400, 'Unbalanced journal entry: debit=500.0000 credit=499.0000');
      },
    });
    renderScreen(<JournalNewScreen />, { client });
    fireEvent.change(await screen.findByTestId('journal-amount-input'), {
      target: { value: '500' },
    });
    fireEvent.click(screen.getByTestId('journal-new-save'));
    fireEvent.click(screen.getByTestId('journal-new-confirm-confirm'));
    const notice = await screen.findByTestId('journal-new-problem');
    expect(notice.textContent).toContain('may or may not have been saved');
    fireEvent.click(within(notice).getByRole('button'));
    expect(navigation.navigate).toHaveBeenCalledWith('Journal');
    fireEvent.click(screen.getByTestId('journal-new-save'));
    fireEvent.click(screen.getByTestId('journal-new-confirm-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('journal-new-problem').textContent).toContain(
        'Unbalanced journal entry: debit=500.0000 credit=499.0000',
      ),
    );
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('is not offered to a member without access to the books', async () => {
    const client = fakeClient({
      accountingJournals: async () => ({
        entries: [],
        page: 0,
        size: 20,
        totalItems: 0,
        totalPages: 0,
      }),
      ...noBooks,
    });
    renderScreen(<JournalScreen />, { client });
    await screen.findByTestId('journal-none');
    await waitFor(() => expect(client.shopAccess).toHaveBeenCalled());
    expect(screen.queryByTestId('journal-new-entry')).toBeNull();
  });

  it('Books hides New entry and Opening balances from that member too', async () => {
    const client = fakeClient({
      accountingTrialBalance: async () => ({
        asOf: '2026-12-31',
        rows: [],
        totalDebit: 0,
        totalCredit: 0,
      }),
      accountingJournals: async () => ({
        entries: [],
        page: 0,
        size: 20,
        totalItems: 0,
        totalPages: 0,
      }),
      ...noBooks,
    });
    renderScreen(<BooksScreen />, { client });
    expect(await screen.findByTestId('books-open-accounts')).toBeTruthy();
    expect(screen.queryByTestId('books-write')).toBeNull();
    renderScreen(<JournalNewScreen />, { client });
    expect(await screen.findByTestId('journal-new-no-access')).toBeTruthy();
  });
});

describe('reverse an entry', () => {
  it('asks first with a reason, sends one request and opens the reversal', async () => {
    route.params = { id: 'j9' };
    const client = fakeClient({
      accountingJournal: async () => ENTRY,
      reverseJournal: async () => ({ ...ENTRY, id: 'j10', sourceType: 'REVERSAL' }),
    });
    renderScreen(<JournalEntryScreen />, { client });
    fireEvent.click(await screen.findByTestId('journal-entry-reverse'));
    expect(client.reverseJournal).not.toHaveBeenCalled();
    expect(screen.getByTestId('journal-reverse-sheet').textContent).toContain(
      'adds an opposite entry',
    );
    fireEvent.change(screen.getByTestId('journal-reverse-reason-input'), {
      target: { value: 'Wrong amount' },
    });
    fireEvent.click(screen.getByTestId('journal-reverse-confirm'));
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('JournalEntry', { id: 'j10' }),
    );
    expect(client.reverseJournal).toHaveBeenCalledTimes(1);
    expect(client.reverseJournal).toHaveBeenCalledWith('j9', 'Wrong amount');
  });

  it('warns that a bill behind the entry stays; a reversed entry and a member without access get no Reverse', async () => {
    route.params = { id: 'j1' };
    const sale = { ...ENTRY, id: 'j1', sourceType: 'SALE' as const };
    const first = renderScreen(<JournalEntryScreen />, {
      client: fakeClient({
        accountingJournal: async () => sale,
        reverseJournal: async () => {
          throw new ServerRefusal(400, 'Journal entry already reversed');
        },
      }),
    });
    fireEvent.click(await screen.findByTestId('journal-entry-reverse'));
    expect(screen.getByTestId('journal-reverse-sheet').textContent).toContain(
      'The bill, payment or stock behind it stays as it is',
    );
    fireEvent.click(screen.getByTestId('journal-reverse-confirm'));
    expect((await screen.findByTestId('journal-reverse-problem')).textContent).toBe(
      'Journal entry already reversed',
    );
    first.unmount();
    const second = renderScreen(<JournalEntryScreen />, {
      client: fakeClient({ accountingJournal: async () => ({ ...sale, status: 'REVERSED' }) }),
    });
    await screen.findByTestId('journal-entry-status');
    expect(screen.queryByTestId('journal-entry-reverse')).toBeNull();
    second.unmount();
    const client = fakeClient({ accountingJournal: async () => sale, ...noBooks });
    renderScreen(<JournalEntryScreen />, { client });
    await screen.findByTestId('journal-entry-totals');
    await waitFor(() => expect(client.shopAccess).toHaveBeenCalled());
    expect(screen.queryByTestId('journal-entry-reverse')).toBeNull();
  });
});

describe('opening balances', () => {
  it('none yet: several lines, saved once after a confirm that says so', async () => {
    const client = fakeClient({
      accounts: async () => ACCOUNTS,
      openingBalance: async () => null,
      postOpeningBalance: async () => ({ ...ENTRY, id: 'j0', sourceType: 'OPENING_BALANCE' }),
    });
    renderScreen(<OpeningBalancesScreen />, { client });
    fireEvent.click(await screen.findByTestId('journal-line-0-account-button'));
    fireEvent.click(screen.getByTestId('journal-account-1100'));
    fireEvent.change(screen.getByTestId('journal-line-0-amount-input'), {
      target: { value: '1000' },
    });
    fireEvent.click(screen.getByTestId('journal-line-1-account-button'));
    fireEvent.click(screen.getByTestId('journal-account-6100'));
    fireEvent.change(screen.getByTestId('journal-line-1-amount-input'), {
      target: { value: '1000' },
    });
    fireEvent.click(screen.getByTestId('journal-new-save'));
    expect(screen.getByTestId('journal-new-confirm').textContent).toContain(
      'Opening balances can be saved only once.',
    );
    fireEvent.click(screen.getByTestId('journal-new-confirm-confirm'));
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('JournalEntry', { id: 'j0' }),
    );
    expect(client.postOpeningBalance.mock.calls[0][0]).toMatchObject({
      narration: 'Opening balances',
      lines: [
        { accountCode: '1100', debit: 1000 },
        { accountCode: '6100', credit: 1000 },
      ],
    });
    expect(client.postJournal).not.toHaveBeenCalled();
  });

  it('already saved: the entry instead of the form; a reversed one points to a manual entry', async () => {
    const existing = {
      ...ENTRY,
      id: 'j0',
      sourceType: 'OPENING_BALANCE' as const,
      status: 'REVERSED' as const,
    };
    const client = fakeClient({ openingBalance: async () => existing });
    renderScreen(<OpeningBalancesScreen />, { client });
    expect((await screen.findByTestId('opening-done')).textContent).toContain(
      'cannot be saved a second time',
    );
    expect(client.accounts).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('opening-entry'));
    expect(navigation.navigate).toHaveBeenCalledWith('JournalEntry', { id: 'j0' });
    fireEvent.click(screen.getByTestId('opening-manual'));
    expect(navigation.replace).toHaveBeenCalledWith('JournalNew', { template: 'BLANK' });
  });
});

describe('party accounts', () => {
  it('customers: the server balance, a search, and a statement behind each', async () => {
    const client = fakeClient({
      parties: async () => ({
        partyType: 'CUSTOMER',
        asOf: '2026-12-31',
        totalDebit: 547,
        totalCredit: 140,
        totalBalance: 407,
        parties: [
          {
            partyType: 'CUSTOMER',
            partyRefId: 'c1',
            partyDisplayName: 'Meena Iyer',
            debitTurnover: 547,
            creditTurnover: 140,
            balance: 407,
            lastTxnDate: '2026-12-31',
            txnCount: 4,
          },
          {
            partyType: 'CUSTOMER',
            partyRefId: 'c2',
            partyDisplayName: 'Ravi Kumar',
            debitTurnover: 0,
            creditTurnover: 0,
            balance: 0,
            lastTxnDate: null,
            txnCount: 1,
          },
        ],
      }),
    });
    renderScreen(<CustomerAccountsScreen />, { client });
    expect((await screen.findByTestId('parties-figures-balance-value')).textContent).toBe(
      '₹\u00a0407.00',
    );
    expect(client.parties).toHaveBeenCalledWith('CUSTOMER');
    expect(screen.getByTestId('parties-row-c1').textContent).toContain('₹\u00a0407.00 owed to you');
    fireEvent.change(screen.getByTestId('parties-search'), { target: { value: 'ravi' } });
    expect(screen.queryByTestId('parties-row-c1')).toBeNull();
    fireEvent.click(screen.getByTestId('parties-row-c2'));
    expect(navigation.navigate).toHaveBeenCalledWith('PartyStatement', {
      type: 'CUSTOMER',
      partyRefId: 'c2',
      name: 'Ravi Kumar',
    });
  });

  it('a statement: opening and closing from the server, rows that open their entry', async () => {
    route.params = { type: 'CUSTOMER', partyRefId: 'c1', name: 'Meena Iyer' };
    const client = fakeClient({
      partyStatement: async () => ({
        partyType: 'CUSTOMER',
        partyRefId: 'c1',
        partyDisplayName: 'Meena Iyer',
        openingBalance: 0,
        closingBalance: 407,
        entries: [
          {
            id: 'r1',
            journalEntryId: 'j1',
            journalEntryNo: 'JE-000039',
            sourceType: 'SALE',
            txnDate: '2026-12-31',
            accountName: 'Sundry Debtors',
            debit: 140,
            credit: 0,
            balanceAfter: 407,
            narration: 'Sale · INV-00039',
          },
        ],
        page: 0,
        size: 50,
        totalItems: 1,
        totalPages: 1,
      }),
    });
    renderScreen(<PartyStatementScreen />, { client });
    expect((await screen.findByTestId('statement-figures-closing-value')).textContent).toBe(
      '₹\u00a0407.00 owed to you',
    );
    fireEvent.click(screen.getByTestId('statement-row-r1'));
    expect(navigation.navigate).toHaveBeenCalledWith('JournalEntry', { id: 'j1' });
  });
});

describe('GST line by line', () => {
  const R1 = {
    period: '2026-12',
    'b2b,sez,de': {
      summary: { noOfRecipients: 1, noOfInvoices: 1, totalInvoiceValue: 1180, taxableValue: 1000 },
      lines: [
        {
          recipientGstin: '27ABCDE1234F1Z5',
          receiverName: 'Kirana Mart',
          invoiceNo: 'INV-00012',
          invoiceDate: '12-Dec-2026',
          invoiceValue: 1180,
          placeOfSupply: '27-Maharashtra',
          rate: 18,
          taxableValue: 1000,
          cessAmount: 0,
        },
      ],
    },
    b2cs: { summary: { totalTaxableValue: 0 }, lines: [] },
  };

  it('GST returns lists the tables that have rows; one opens its lines', async () => {
    const client = fakeClient({ gstr1: async () => R1 });
    renderScreen(<GstReturnsScreen />, { client });
    const row = await screen.findByTestId('gst-table-0');
    expect(row.textContent).toContain('Sales to GST-registered buyers');
    expect(row.textContent).toContain('1 row');
    expect(screen.queryByTestId('gst-table-1')).toBeNull();
    fireEvent.click(row);
    expect(navigation.navigate).toHaveBeenCalledWith('GstLines', {
      ret: 'gstr1',
      table: 'b2b,sez,de',
      period: expect.stringMatching(/^\d{4}-\d{2}$/),
    });
  });

  it('a table: its server totals, then each row with every column in its sheet', async () => {
    route.params = { ret: 'gstr1', table: 'b2b,sez,de', period: '2026-12' };
    const client = fakeClient({ gstr1: async () => R1 });
    renderScreen(<GstLinesScreen />, { client });
    expect((await screen.findByTestId('gst-lines-title')).textContent).toBe(
      'Sales to GST-registered buyers',
    );
    expect(client.gstr1).toHaveBeenCalledWith('2026-12');
    expect(screen.getByTestId('gst-lines-totals-totalInvoiceValue-value').textContent).toBe(
      '₹\u00a01,180.00',
    );
    fireEvent.click(screen.getByTestId('gst-line-0'));
    expect(screen.getByTestId('report-item-more-recipientGstin-value').textContent).toBe(
      '27ABCDE1234F1Z5',
    );
    expect(screen.getByTestId('report-item-more-rate-value').textContent).toBe('18%');
    expect(screen.getByTestId('gst-lines-count').textContent).toBe('Showing 1 of 1');
  });

  it('GSTR-3B shows 3.2 as a list and the other sections', async () => {
    const client = fakeClient({
      gstr3b: async () => ({
        period: '2026-12',
        section31: { outwardTaxableValue: 7000, inwardRcmValue: 500 },
        interStateSupplies: [
          { placeOfSupply: '29-Karnataka', taxableValue: 1000, integratedTax: 180 },
        ],
        section5: { compExemptIntraState: 300 },
      }),
    });
    renderScreen(<GstReturnsScreen />, { client });
    fireEvent.click(screen.getByTestId('gst-return-gstr3b'));
    expect((await screen.findByTestId('gst-interstate-0')).textContent).toContain('29-Karnataka');
    expect(screen.getByTestId('gst-s31more-rcm-value').textContent).toBe('₹\u00a0500.00');
    expect(screen.getByTestId('gst-s5-exemptIntra-value').textContent).toBe('₹\u00a0300.00');
    expect(screen.queryByTestId('gst-tables')).toBeNull();
  });
});
