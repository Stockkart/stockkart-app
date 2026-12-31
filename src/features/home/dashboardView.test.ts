import { describe, expect, it } from 'vitest';

import type { DashboardResponse } from '../../api/contracts';
import { changeLine, dashboardView, weekBarHeights, weekdayOf } from './dashboardView';

/** The answer the throwaway stack gave on 31 Dec 2026, cut down. */
const DASHBOARD: DashboardResponse = {
  keyMetrics: {
    totalProducts: 10,
    totalRevenueToday: 686,
    ordersToday: 4,
    lowStockItemsCount: 4,
    averageOrderValue: 171.5,
    totalCustomers: 3,
  },
  revenueBreakdown: {
    today: 686,
    yesterday: 27,
    thisWeek: 5454,
    thisMonth: 6961,
    percentageChangeToday: 2440.74,
  },
  salesTrend: {
    last7Days: [
      { date: '2026-12-25', revenue: 844, orderCount: 5 },
      { date: '2026-12-26', revenue: 1175, orderCount: 6 },
      { date: '2026-12-27', revenue: 616, orderCount: 3 },
      { date: '2026-12-28', revenue: 1645, orderCount: 7 },
      { date: '2026-12-29', revenue: 461, orderCount: 3 },
      { date: '2026-12-30', revenue: 27, orderCount: 1 },
      { date: '2026-12-31', revenue: 686, orderCount: 4 },
    ],
  },
  lowStockItems: [
    { inventoryId: 'i1', name: 'Dettol Soap 75g', currentCount: 3, threshold: 10 },
    { inventoryId: 'i2', name: null, currentCount: 4, threshold: 10 },
  ],
};

describe('dashboardView', () => {
  it('draws the server numbers', () => {
    const view = dashboardView(DASHBOARD);
    expect(view.salesToday).toBe('₹\u00a0686.00');
    expect(view.billsToday).toBe('4');
    expect(view.averageBill).toBe('₹\u00a0171.50');
    expect(view.change).toEqual({ text: '↑ 2441% from yesterday', tone: 'success' });
    expect(view.lowStockCount).toBe(4);
    expect(view.lowStock).toEqual([
      { id: 'i1', name: 'Dettol Soap 75g', line: '3 left · alert at 10' },
      { id: 'i2', name: 'No name', line: '4 left · alert at 10' },
    ]);
  });

  it('labels the week by weekday and highlights today, the last day', () => {
    const view = dashboardView(DASHBOARD);
    expect(view.week.map((d) => d.label)).toEqual([
      'Fri',
      'Sat',
      'Sun',
      'Mon',
      'Tue',
      'Wed',
      'Thu',
    ]);
    expect(view.week.map((d) => d.highlight)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
    expect(view.week[0].detail).toBe('Fri, 25\u00a0Dec\u00a0· ₹\u00a0844.00\u00a0· 5\u00a0bills');
    expect(view.week[5].detail).toBe('Wed, 30\u00a0Dec\u00a0· ₹\u00a027.00\u00a0· 1\u00a0bill');
    expect(view.week[6].detail).toBe('Today\u00a0· ₹\u00a0686.00\u00a0· 4\u00a0bills');
    expect(view.weekSummary.startsWith('Fri ₹\u00a0844.00, Sat ₹\u00a01,175.00')).toBe(true);
  });

  it('copes with a shop that has sold nothing yet', () => {
    const view = dashboardView({
      keyMetrics: null,
      lowStockItems: null,
      revenueBreakdown: null,
      salesTrend: null,
    });
    expect(view).toMatchObject({
      salesToday: '₹\u00a00.00',
      billsToday: '0',
      change: null,
      week: [],
      lowStock: [],
    });
  });
});

describe('changeLine', () => {
  it('up, down and the same', () => {
    expect(changeLine(12.4, 100)).toEqual({ text: '↑ 12% from yesterday', tone: 'success' });
    expect(changeLine(-5.6, 100)).toEqual({ text: '↓ 6% from yesterday', tone: 'danger' });
    expect(changeLine(0.3, 100)).toEqual({ text: 'Same as yesterday', tone: 'neutral' });
  });

  it('no line without sales yesterday or a percentage', () => {
    expect(changeLine(100, 0)).toBeNull();
    expect(changeLine(null, 50)).toBeNull();
  });

  it('weekdayOf keeps text it cannot read', () => {
    expect(weekdayOf('yesterday')).toBe('yesterday');
  });
});

describe('weekBarHeights', () => {
  it('the best day is full height and the others in proportion', () => {
    expect(weekBarHeights([50, 100, 25], 96)).toEqual([48, 96, 24]);
  });

  it('a day with nothing sold has no bar; a small day is still seen', () => {
    expect(weekBarHeights([0, 0, 3430], 96)).toEqual([0, 0, 96]);
    expect(weekBarHeights([1, 10000], 96)).toEqual([4, 96]);
    expect(weekBarHeights([0, 0], 96)).toEqual([0, 0]);
    expect(weekBarHeights([Number.NaN, -5, 10], 96)).toEqual([0, 0, 96]);
  });
});

describe("parity: the web dashboard's other numbers", () => {
  const base = {
    keyMetrics: null,
    lowStockItems: null,
    revenueBreakdown: null,
    salesTrend: null,
  };

  it('shows yesterday, this week and this month as sent, and leaves out what was not', () => {
    const view = dashboardView({
      ...base,
      revenueBreakdown: {
        today: 10,
        yesterday: 1200,
        thisWeek: 8400.5,
        thisMonth: null,
        percentageChangeToday: null,
      },
    });
    expect(view.periods).toEqual([
      { key: 'yesterday', label: 'Yesterday', value: '₹\u00a01,200.00' },
      { key: 'week', label: 'This week', value: '₹\u00a08,400.50' },
    ]);
    expect(dashboardView(base).periods).toEqual([]);
  });

  it('lists the product numbers the server sent', () => {
    const view = dashboardView({
      ...base,
      keyMetrics: {
        totalProducts: 120,
        totalRevenueToday: 0,
        ordersToday: 0,
        lowStockItemsCount: 0,
        averageOrderValue: 0,
        totalCustomers: 45,
      },
      productInsights: { productsAddedThisWeek: 3, outOfStockItems: 0 },
    });
    expect(view.shopNumbers.map((r) => [r.key, r.value])).toEqual([
      ['products', '120'],
      ['addedWeek', '3'],
      ['outOfStock', '0'],
      ['customers', '45'],
    ]);
    expect(dashboardView(base).shopNumbers).toEqual([]);
  });
});
