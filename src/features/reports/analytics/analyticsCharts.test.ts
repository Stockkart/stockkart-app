import { describe, expect, it } from 'vitest';

import type {
  ProductChartData,
  ProfitChartData,
  SalesChartData,
  StockAnalytics,
  VendorAnalyticsFull,
} from '../../../api/reportsContracts';
import {
  billItem,
  buyerRowsOf,
  buyerSlices,
  costTrend,
  customerFigures,
  customerRecordFigures,
  customerRows,
  cutNote,
  discountFigures,
  expiryRows,
  isPagedList,
  lowMarginItems,
  previousFigures,
  productFigures,
  productRowsOf,
  productSlices,
  productTrend,
  profitFigures,
  profitGroupRows,
  rowsAsSlices,
  salesFigures,
  salesGroupRows,
  salesTrend,
  stockFigures,
  stockListCount,
  stockRowItem,
  stockValueSlices,
  thresholdOf,
  topProductRows,
  vendorFigures,
  vendorItems,
  vendorRows,
} from './analyticsCharts';

const SALES: SalesChartData = {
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
  salesByCompany: [
    { groupKey: 'Nestle', totalQuantitySold: 60, totalRevenue: 840, numberOfSales: 22 },
    { groupKey: 'HUL', totalQuantitySold: 21, totalRevenue: 2940, numberOfSales: 10 },
    { groupKey: null, totalQuantitySold: 1, totalRevenue: 10, numberOfSales: 1 },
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
    purchaseCountChangePercent: null,
    aovChangePercent: -7.5,
  },
};

describe('sales', () => {
  it('shows the server figures with the server changes, nothing added up', () => {
    const figures = salesFigures(SALES);
    expect(figures.map((f) => [f.label, f.value])).toEqual([
      ['Bills total', '₹\u00a06,961.00'],
      ['Bills', '39'],
      ['Average bill', '₹\u00a0178.49'],
      ['GST collected', '₹\u00a0838.70'],
      ['Discount given', '₹\u00a00.00'],
    ]);
    expect(figures[0].line).toBe('▲ 20% on the period before');
    expect(figures[1].line).toBeUndefined();
    expect(figures[2].line).toBe('▼ 7.5% on the period before');
    expect(previousFigures(SALES).map((f) => f.value)).toEqual([
      '₹\u00a05,800.00',
      '30',
      '₹\u00a0193.33',
    ]);
    expect(previousFigures({ ...SALES, periodComparison: null })).toEqual([]);
    // Nothing in the period before: the server's 0% is not shown as "Same as…".
    const fromNothing = salesFigures({
      ...SALES,
      periodComparison: {
        previousPeriod: {
          ...SALES.summary,
          totalRevenue: 0,
          totalPurchases: 0,
          averageOrderValue: 0,
        },
        revenueChangePercent: 0,
        purchaseCountChangePercent: 0,
        aovChangePercent: 0,
      },
    });
    expect(fromNothing.slice(0, 3).map((f) => f.line)).toEqual([undefined, undefined, undefined]);
  });

  it('the trend plots exactly the server points, labelled by their bucket', () => {
    expect(salesTrend(SALES.timeSeries)).toEqual([
      {
        key: '2026-12-30',
        short: '30\u00a0Dec',
        long: '30\u00a0Dec\u00a02026',
        values: { revenue: 2961, bills: 19, aov: 155.84 },
      },
      {
        key: '2026-12-31',
        short: '31\u00a0Dec',
        long: '31\u00a0Dec\u00a02026',
        values: { revenue: 4000, bills: 20, aov: 200 },
      },
    ]);
    expect(salesTrend(null)).toEqual([]);
  });

  it('ranks rows by the figure shown and keeps the other as a line', () => {
    expect(topProductRows(SALES, 'revenue').map((r) => [r.label, r.text, r.line])).toEqual([
      ['Surf Excel 1kg', '₹\u00a02,940.00', 'HUL\u00a0· 21 sold\u00a0· in 10 bills'],
      ['Maggi', '₹\u00a0840.00', 'Nestle\u00a0· 60 sold\u00a0· in 22 bills'],
    ]);
    expect(topProductRows(SALES, 'units').map((r) => [r.label, r.text, r.value])).toEqual([
      ['Maggi', '60', 60],
      ['Surf Excel 1kg', '21', 21],
    ]);
    const companies = salesGroupRows(SALES.salesByCompany, 'revenue');
    expect(companies.map((r) => r.label)).toEqual(['HUL', 'Nestle', 'No name']);
    expect(rowsAsSlices(companies).map((s) => [s.label, s.value, s.text])).toEqual([
      ['HUL', 2940, '₹\u00a02,940.00'],
      ['Nestle', 840, '₹\u00a0840.00'],
      ['No name', 10, '₹\u00a010.00'],
    ]);
  });

  it('cuts a long group to ten rows and says so', () => {
    const many = Array.from({ length: 14 }, (_, i) => ({
      groupKey: `C${i}`,
      totalQuantitySold: i,
      totalRevenue: i * 10,
      numberOfSales: 1,
    }));
    const rows = salesGroupRows(many, 'revenue');
    expect(rows).toHaveLength(10);
    expect(rows[0].label).toBe('C13');
    expect(cutNote(rows.length, many.length)).toBe('Showing the first 10 of 14.');
    expect(cutNote(3, 3)).toBeNull();
  });
});

const PROFIT: ProfitChartData = {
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
      companyName: null,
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
    {
      groupKey: 'Oil',
      totalQuantitySold: 5,
      totalRevenue: 900,
      totalCost: 950,
      grossProfit: -50,
      marginPercent: -5.56,
      numberOfSales: 3,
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
      period: '2026-12',
      averageCostPrice: 50,
      averagePriceToRetail: 62.5,
      averageMargin: 12.5,
      averageMarginPercent: 20,
      totalItemsSold: 80,
    },
  ],
  meta: { lowMarginThreshold: 10 },
};

describe('profit', () => {
  it('reads the totals, the groups (a loss stays a loss) and the cost trend', () => {
    expect(profitFigures(PROFIT).map((f) => f.value)).toEqual([
      '₹\u00a01,000.00',
      '20%',
      '₹\u00a05,000.00',
      '₹\u00a04,000.00',
      '80',
      '39',
    ]);
    const rows = profitGroupRows(PROFIT.profitByProduct, 'profit');
    expect(rows.map((r) => [r.label, r.value, r.line])).toEqual([
      ['Sugar', 10, 'margin 2.5%\u00a0· 10 sold'],
      ['Oil', -50, 'margin -5.56%\u00a0· 5 sold'],
    ]);
    expect(profitGroupRows(PROFIT.profitByProduct, 'cost')[0].label).toBe('Oil');
    expect(costTrend(PROFIT.costPriceTrends)).toEqual([
      {
        key: '2026-12',
        short: 'Dec',
        long: 'Dec\u00a02026',
        values: { cost: 50, price: 62.5, margin: 12.5 },
      },
    ]);
  });

  it('lists the discount card and the low-margin products with their sheet', () => {
    expect(discountFigures(PROFIT.discountImpact).map((f) => [f.key, f.value])).toEqual([
      ['given', '₹\u00a0120.00'],
      ['share', '2.4%'],
      ['with', '₹\u00a05,000.00'],
      ['without', '₹\u00a05,120.00'],
      ['items', '12'],
      ['each', '₹\u00a010.00'],
    ]);
    expect(discountFigures(null)).toEqual([]);
    const [low] = lowMarginItems(PROFIT);
    expect(low).toMatchObject({
      title: 'Sugar',
      line: 'profit ₹\u00a010.00\u00a0· 10 sold',
      value: '2.5%',
    });
    expect(low.more?.map((f) => f.key)).toEqual(['margin', 'profit', 'value', 'cost', 'sold']);
  });
});

const STOCK: StockAnalytics = {
  summary: {
    totalProducts: 10,
    lowStockProducts: 4,
    expiredProducts: 1,
    expiringSoonProducts: 2,
    deadStockProducts: 4,
    totalCostValue: 24596,
    totalRetailValue: 29227,
    totalPotentialProfit: 4631,
    averageTurnoverRatio: 3.2,
  },
  lowStockItems: [
    {
      inventoryId: 'i1',
      productName: 'Maggi',
      companyName: 'Nestle',
      currentCount: 3,
      receivedCount: 24,
      soldCount: 21,
      daysSinceReceived: 2,
      costValue: 30,
      retailValue: 42,
      lastSoldDate: null,
      expiryDate: '2027-06-30T00:00:00Z',
    },
  ],
  listTotals: { lowStockItems: 30, allItems: 10 },
};

describe('stock', () => {
  it('reads the summary, the value split and the counts for the list chips', () => {
    expect(stockFigures(STOCK).map((f) => f.key)).toEqual([
      'products',
      'low',
      'expiring',
      'expired',
      'dead',
      'cost',
      'retail',
      'potential',
      'turnover',
    ]);
    expect(stockValueSlices(STOCK).map((s) => [s.key, s.value])).toEqual([
      ['cost', 24596],
      ['profit', 4631],
    ]);
    expect(stockListCount(STOCK, 'lowStockItems')).toBe(30);
    expect(stockListCount(STOCK, 'deadStockItems')).toBeNull();
    expect(stockListCount(STOCK, 'expiredItems')).toBe(1);
    expect(stockListCount(STOCK, 'allItems')).toBe(10);
    expect(isPagedList('allItems')).toBe(true);
    expect(isPagedList('expiredItems')).toBe(false);
  });

  it('a row keeps one line and puts every other column in its sheet', () => {
    const item = stockRowItem('lowStockItems', STOCK.lowStockItems![0]);
    expect(item).toMatchObject({
      title: 'Maggi',
      line: 'Nestle\u00a0· 3 left\u00a0· 2 days in stock',
      value: '₹\u00a030.00',
    });
    expect(item.more?.map((f) => [f.key, f.value])).toEqual([
      ['left', '3'],
      ['received', '24'],
      ['sold', '21'],
      ['cost', '₹\u00a030.00'],
      ['retail', '₹\u00a042.00'],
      ['age', '2 days'],
      ['lastSold', 'Never sold'],
      ['expiry', '30\u00a0Jun\u00a02027'],
    ]);
    expect(stockRowItem('expiredItems', STOCK.lowStockItems![0]).line).toContain(
      'expired 30\u00a0Jun\u00a02027',
    );
  });

  it('the expiry chart is the three server counts', () => {
    expect(
      expiryRows({
        expired: 2,
        expiringWithin7Days: 1,
        expiringWithinSoonDays: 5,
        expiringSoonDays: 30,
      }).map((r) => [r.label, r.text]),
    ).toEqual([
      ['Expired', '2'],
      ['Expires within 7 days', '1'],
      ['Expires within 30 days', '5'],
    ]);
  });

  it('a limit is a whole number of at least 1, or left to the server', () => {
    expect(thresholdOf('')).toBeUndefined();
    expect(thresholdOf(' 15 ')).toBe(15);
    expect(thresholdOf('0')).toBe('invalid');
    expect(thresholdOf('1.5')).toBe('invalid');
    expect(thresholdOf('ten')).toBe('invalid');
  });
});

describe('customers', () => {
  const data = {
    summary: {
      totalCustomers: 12,
      newCustomers: 5,
      returningCustomers: 7,
      newCustomerPercentage: 41.67,
      returningCustomerPercentage: 58.33,
      averagePurchaseFrequency: 3.25,
      averageSpendPerCustomer: 580,
    },
    topCustomers: [
      {
        customerId: 'c1',
        customerName: 'Meena Iyer',
        totalPurchases: 9,
        totalRevenue: 4200,
        averageOrderValue: 466.67,
        purchaseCountInPeriod: 2,
        firstPurchaseDate: '2026-10-02T05:00:00Z',
        lastPurchaseDate: '2026-12-30T05:00:00Z',
        daysSinceLastPurchase: 1,
      },
      {
        customerId: null,
        customerName: '',
        customerPhone: null,
        totalPurchases: 3,
        totalRevenue: 300,
        averageOrderValue: 100,
      },
    ],
    meta: { totalPurchases: 39 },
  };

  it('labels the all-time totals and keeps walk-ins', () => {
    expect(customerFigures(data).map((f) => [f.label, f.value, f.line])).toEqual([
      ['Bills in this period', '39', undefined],
      ['Customers (all time)', '12', undefined],
      ['New customers (all time)', '5', '41.67%'],
      ['Returning customers (all time)', '7', '58.33%'],
      ['Average spend per customer (all time)', '₹\u00a0580.00', undefined],
      ['Bills per customer (all time)', '3.25', undefined],
    ]);
    expect(customerRows(data).map((r) => [r.key, r.label, r.text, r.line])).toEqual([
      ['c1', 'Meena Iyer', '₹\u00a04,200.00', '9 bills in all\u00a0· 2 in this period'],
      ['walk-in-1', 'Walk-in customer', '₹\u00a0300.00', '3 bills in all'],
    ]);
  });

  it('one customer: all-time totals, the open balance in words, first and last bill', () => {
    const figures = customerRecordFigures(data.topCustomers[0], {
      customerId: 'c1',
      status: 'DUE',
      amount: 407,
    });
    expect(figures.map((f) => [f.key, f.value, f.line])).toEqual([
      ['bills', '9', 'All time · 2 in these dates'],
      ['spent', '₹\u00a04,200.00', 'All time'],
      ['aov', '₹\u00a0466.67', 'All time'],
      ['balance', '₹\u00a0407.00', 'They owe you'],
      ['first', '2\u00a0Oct\u00a02026', undefined],
      ['last', '30\u00a0Dec\u00a02026', '1 day ago'],
    ]);
    // No bills in this shop and no credit balances on the plan: zeros, no balance row.
    expect(customerRecordFigures(undefined, null).map((f) => f.key)).toEqual([
      'bills',
      'spent',
      'aov',
    ]);
  });

  it('a bill row names its first three items', () => {
    expect(
      billItem({
        purchaseId: 'p1',
        invoiceNo: 'INV-7',
        status: 'COMPLETED',
        soldAt: '2026-12-30T05:00:00Z',
        paymentMethod: 'CASH',
        customerId: 'c1',
        customerName: 'Meena',
        customerPhone: null,
        items: [{ name: 'Atta' }, { name: 'Dal' }, { name: 'Rice' }, { name: 'Oil' }],
        subTotal: 400,
        taxTotal: 20,
        grandTotal: 420,
      } as never),
    ).toMatchObject({
      title: 'INV-7',
      line: '30\u00a0Dec\u00a02026\u00a0· Atta, Dal, Rice +1 more',
      value: '₹\u00a0420.00',
    });
  });
});

describe('products', () => {
  const all: ProductChartData = {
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
  };
  const one: ProductChartData = {
    productId: 'p1',
    productName: 'Surf Excel 1kg',
    summary: {
      quantitySold: 21,
      revenue: 2940,
      numberOfBills: 10,
      averagePrice: 140,
      uniqueCustomers: 6,
      repeatCustomers: 2,
      walkInBills: 3,
      purchaseFrequency: 1.17,
    },
    buyers: [
      {
        customerId: 'c1',
        customerName: 'Meena Iyer',
        timesBought: 2,
        quantity: 4,
        amountSpent: 560,
        lastBoughtAt: '2026-12-30T05:00:00Z',
      },
      { customerId: null, customerName: null, timesBought: 1, quantity: 1, amountSpent: 140 },
    ],
    buyerSplit: [
      { segment: 'REPEAT', count: 2 },
      { segment: 'ONE_TIME', count: 4 },
      { segment: 'WALK_IN', count: 3 },
    ],
    timeSeries: [{ period: '2026-12-28_week', quantity: 21, revenue: 2940 }],
  };

  it('every product: four figures, the ring keeps the server "Other" row, only real products open', () => {
    expect(productFigures(all).map((f) => f.key)).toEqual(['qty', 'revenue', 'bills', 'price']);
    expect(productSlices(all).map((s) => [s.key, s.label, s.text])).toEqual([
      ['p1', 'Surf Excel 1kg', '₹\u00a02,940.00'],
      ['other-1', 'Other (3)', '₹\u00a0840.00'],
    ]);
    expect(productRowsOf(all).map((r) => r.productId)).toEqual(['p1', null]);
  });

  it('one product: eight figures, who buys it, the trend and its buyers', () => {
    expect(productFigures(one).map((f) => [f.key, f.value])).toEqual([
      ['qty', '21'],
      ['revenue', '₹\u00a02,940.00'],
      ['bills', '10'],
      ['price', '₹\u00a0140.00'],
      ['customers', '6'],
      ['frequency', '1.17'],
      ['repeat', '2'],
      ['walkIn', '3'],
    ]);
    expect(buyerSlices(one).map((s) => [s.label, s.text])).toEqual([
      ['Bought again', '2'],
      ['Bought once', '4'],
      ['Walk-in bills', '3'],
    ]);
    expect(productTrend(one)[0]).toMatchObject({
      short: '28\u00a0Dec',
      long: 'Week from 28\u00a0Dec\u00a02026',
      values: { quantity: 21, revenue: 2940 },
    });
    const buyers = buyerRowsOf(one);
    expect(buyers.map((b) => [b.customerId, b.item.title, b.item.value])).toEqual([
      ['c1', 'Meena Iyer', '₹\u00a0560.00'],
      [null, 'Walk-in customer', '₹\u00a0140.00'],
    ]);
    expect(buyers[0].item.line).toBe(
      'bought 2 times\u00a0· 4 sold\u00a0· last on 30\u00a0Dec\u00a02026',
    );
  });
});

describe('vendors', () => {
  const data: VendorAnalyticsFull = {
    totalVendors: 2,
    totalInventoryValue: 24596,
    totalRevenue: 5000,
    totalExpiredStockValue: 120,
    topVendorRevenuePercentage: 70,
    top3VendorRevenuePercentage: 100,
    mostDependentVendorName: 'Gupta Traders',
    vendorRevenueAnalytics: [
      {
        vendorId: 'v2',
        vendorName: 'Asha Agencies',
        totalRevenue: 1500,
        totalCost: 1000,
        grossProfit: 500,
        marginPercent: 33.33,
        totalItemsSold: 20,
        totalPurchases: 9,
      },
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
      {
        vendorId: 'v2',
        vendorName: 'Asha Agencies',
        averageDaysInStock: 9,
        fastMovingItemsPercentage: 80,
        deadStockValue: 0,
        expiredStockValue: 0,
        expiryLossPercentage: 0,
        totalExpiredItems: 0,
        totalDeadStockItems: 0,
        riskLevel: 'LOW',
      },
    ],
    vendorDependencyAnalytics: [
      {
        vendorId: 'v1',
        vendorName: 'Gupta Traders',
        revenuePercentage: 70,
        inventoryPercentage: 64,
        numberOfProducts: 6,
        dependencyLevel: 'CRITICAL',
      },
    ],
  };

  it('reads the totals and ranks vendors by the figure shown', () => {
    expect(vendorFigures(data).map((f) => [f.key, f.value, f.line])).toEqual([
      ['value', '₹\u00a05,000.00', undefined],
      ['vendors', '2', undefined],
      ['top', '70%', 'Gupta Traders'],
      ['top3', '100%', undefined],
      ['stock', '₹\u00a024,596.00', undefined],
      ['expired', '₹\u00a0120.00', undefined],
    ]);
    expect(vendorRows(data, 'revenue').map((r) => r.label)).toEqual([
      'Gupta Traders',
      'Asha Agencies',
    ]);
    expect(vendorRows(data, 'profit').map((r) => [r.label, r.text])).toEqual([
      ['Asha Agencies', '₹\u00a0500.00'],
      ['Gupta Traders', '₹\u00a0300.00'],
    ]);
  });

  it('the lists show the server level as a word and flag only Medium and above', () => {
    const risk = vendorItems(data, 'risk');
    expect(risk.map((r) => [r.title, r.flag])).toEqual([
      ['Gupta Traders', 'High risk'],
      ['Asha Agencies', undefined],
    ]);
    expect(risk[0].more?.[0]).toMatchObject({ label: 'Risk', value: 'High' });
    const [depends] = vendorItems(data, 'dependence');
    expect(depends).toMatchObject({
      value: '70%',
      valueLine: 'of sales',
      flag: 'Very high dependence',
      line: '64% of stock\u00a0· 6 products',
    });
    expect(vendorItems(data, 'sales')[0].more?.map((f) => f.key)).toEqual([
      'value',
      'cost',
      'profit',
      'margin',
      'items',
      'bills',
    ]);
    expect(vendorItems(data, 'stock')).toEqual([]);
    expect(vendorItems(data, 'expiry')).toEqual([]);
  });
});
