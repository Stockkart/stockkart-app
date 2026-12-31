import { describe, expect, it, vi } from 'vitest';

import type { ShopClient } from '../../api/shopClient';
import { changeText, loadAnalytics, usesPeriod } from './analyticsView';

const RANGE = { startDate: '2026-11-30T18:30:00.000Z', endDate: '2026-12-31T18:29:59.999Z' };

function client(over: Partial<ShopClient>): ShopClient {
  return over as ShopClient;
}

describe('analyticsView', () => {
  it('says the change the server worked out', () => {
    expect(changeText(12.5)).toBe('▲ 12.5% on the period before');
    expect(changeText(-3)).toBe('▼ 3% on the period before');
    expect(changeText(0)).toBe('Same as the period before');
    expect(changeText(null)).toBeNull();
  });

  it('sales shows server figures and top products, nothing added up', async () => {
    const analyticsSales = vi.fn(async () => ({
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
      ],
      periodComparison: { revenueChangePercent: 20, purchaseCountChangePercent: null },
    }));
    const view = await loadAnalytics(client({ analyticsSales }), 'sales', RANGE);
    expect(analyticsSales).toHaveBeenCalledWith(RANGE);
    expect(view.figures.map((f) => [f.label, f.value])).toEqual([
      ['Bills total', '₹\u00a06,961.00'],
      ['Bills', '39'],
      ['Average bill', '₹\u00a0178.49'],
      ['GST collected', '₹\u00a0838.70'],
      ['Discount given', '₹\u00a00.00'],
    ]);
    expect(view.figures[0].line).toBe('▲ 20% on the period before');
    expect(view.lists[0].items[0]).toMatchObject({
      title: 'Surf Excel 1kg',
      line: 'HUL\u00a0· 21 sold\u00a0· in 10 bills',
      value: '₹\u00a02,940.00',
    });
  });

  it('stock has five lists with the server counts and no dates', async () => {
    const view = await loadAnalytics(
      client({
        analyticsInventory: async () => ({
          summary: {
            totalProducts: 10,
            lowStockProducts: 4,
            expiredProducts: 0,
            expiringSoonProducts: 1,
            deadStockProducts: 4,
            totalCostValue: 24596,
            totalRetailValue: 29227,
            totalPotentialProfit: 4631,
          },
          lowStockItems: [
            {
              inventoryId: 'i1',
              productName: 'Maggi',
              currentCount: 3,
              daysSinceReceived: 2,
              costValue: 33,
            },
          ],
          expiringSoonItems: [
            { inventoryId: 'i2', productName: 'Amul Butter', currentCount: 5, daysUntilExpiry: 6 },
          ],
          listTotals: { lowStockItems: 25 },
        }),
      }),
      'stock',
      RANGE,
    );
    expect(usesPeriod('stock')).toBe(false);
    expect(view.lists.map((l) => l.key)).toEqual([
      'lowStockItems',
      'notSellingItems',
      'deadStockItems',
      'expiringSoonItems',
      'expiredItems',
    ]);
    expect(view.lists[0]).toMatchObject({ total: 25 });
    expect(view.lists[0].items[0].line).toBe('3 left\u00a0· 2 days in stock');
    expect(view.lists[3].items[0].line).toBe('5 left\u00a0· expires in 6 days');
  });

  it('customers labels the all-time totals and keeps walk-ins', async () => {
    const view = await loadAnalytics(
      client({
        analyticsCustomers: async () => ({
          summary: {
            totalCustomers: 3,
            newCustomers: 1,
            returningCustomers: 2,
            averageSpendPerCustomer: 500,
          },
          topCustomers: [
            { customerId: null, customerName: null, totalPurchases: 2, totalRevenue: 90 },
          ],
          meta: { totalPurchases: 12 },
        }),
      }),
      'customers',
      RANGE,
    );
    expect(view.figures[0]).toMatchObject({ label: 'Bills in this period', value: '12' });
    expect(view.figures[1].label).toBe('Customers (all time)');
    expect(view.lists[0].items[0]).toMatchObject({
      title: 'Walk-in customer',
      value: '₹\u00a090.00',
    });
  });

  it('profit, products and vendors read their own fields', async () => {
    const profit = await loadAnalytics(
      client({
        analyticsProfit: async () => ({
          totalRevenue: 100,
          totalCost: 80,
          totalGrossProfit: 20,
          overallMarginPercent: 20,
          totalItemsSold: 5,
          totalPurchases: 2,
          lowMarginProducts: [
            {
              inventoryId: 'i1',
              productName: 'Salt',
              totalQuantitySold: 2,
              totalRevenue: 40,
              totalCost: 39,
              grossProfit: 1,
              marginPercent: 2.5,
            },
          ],
          meta: { lowMarginThreshold: 10 },
        }),
      }),
      'profit',
      RANGE,
    );
    expect(profit.figures[1]).toMatchObject({ label: 'Margin', value: '20%' });
    expect(profit.lists[0].label).toBe('Low margin (below 10%)');
    expect(profit.lists[0].items[0].value).toBe('2.5%');

    const products = await loadAnalytics(
      client({
        analyticsProducts: async () => ({
          summary: { quantitySold: 9, revenue: 90, numberOfBills: 3, averagePrice: 10 },
          products: [
            { productId: null, name: 'Other (4)', quantitySold: 4, revenue: 40, numberOfSales: 2 },
          ],
        }),
      }),
      'products',
      RANGE,
    );
    expect(products.figures.map((f) => f.value)).toEqual([
      '9',
      '₹\u00a090.00',
      '3',
      '₹\u00a010.00',
    ]);
    expect(products.lists[0].items[0].title).toBe('Other (4)');

    const vendors = await loadAnalytics(
      client({
        analyticsVendors: async () => ({
          totalVendors: 1,
          totalInventoryValue: 1000,
          totalRevenue: 500,
          totalExpiredStockValue: 0,
          top3VendorRevenuePercentage: 100,
          vendorRevenueAnalytics: [
            {
              vendorId: 'v1',
              vendorName: 'Karnataka Traders',
              totalRevenue: 500,
              grossProfit: 50,
              marginPercent: 10,
              totalItemsSold: 7,
            },
          ],
        }),
      }),
      'vendors',
      RANGE,
    );
    expect(vendors.lists[0].items[0]).toMatchObject({
      title: 'Karnataka Traders',
      line: 'margin 10%\u00a0· 7 sold',
    });
  });
});
