/**
 * What the analytics charts and drill-downs draw, built from the server's answers
 * (`core/analytics` on the web). Every number is a server field, formatted; rows are only sorted
 * and cut to the first few, the way the web's charts do (`SalesByGroupChart`, `ProfitByGroupChart`).
 *
 * Left out on purpose: the web's "share of the whole" percentage beside a ring (it divides by a
 * total the browser adds up), and the per-lot charts (lot ids are raw codes).
 *
 * Pure: no Expo or React Native import.
 */
import type { SaleSummary } from '../../../api/contracts';
import type {
  BuyerSegment,
  CostPricePoint,
  CustomerAnalyticsRowFull,
  CustomerBalance,
  CustomerChartData,
  DiscountImpact,
  ProductChartData,
  ProfitChartData,
  ProfitGroupRow,
  SalesChartData,
  SalesGroupRow,
  SalesTimePoint,
  StockAnalytics,
  StockAnalyticsRow,
  StockList,
  VendorAnalyticsFull,
  VendorLevel,
} from '../../../api/reportsContracts';
import { t, type StringId } from '../../../i18n';
import { dateText } from '../../../lib/dateText';
import { count, rupees } from '../../../lib/money';
import { dotJoin } from '../../../lib/text';
import { shortDate } from '../../products/productView';
import type { RankRow, Slice, TrendPoint, TrendSeries } from '../charts/Charts';
import { num } from '../charts/chartMath';
import { periodLong, periodShort } from '../charts/chartText';
import { changeText } from '../analyticsView';
import { percent, present, type Figure, type ReportItem } from '../reportView';

/** Rows a ranked chart shows. */
export const CHART_ROWS = 10;
/** Slices a ring shows (the colours stay tellable apart). */
export const RING_SLICES = 8;

function fig(key: string, label: StringId, value: string, line?: string | null): Figure {
  return { key, label: t(label), value, ...(line ? { line } : {}) };
}

const units = (n: number) => count(n);

// --- sales ---------------------------------------------------------------------------------------

/**
 * The server's change against the period before. It sends 0% when that period had nothing, which
 * would read "Same as the period before" beside a real figure, so no line is shown then.
 */
function change(percentChange: number | null | undefined, before: number | null | undefined) {
  return before === 0 ? null : changeText(percentChange);
}

export function salesFigures(d: SalesChartData): Figure[] {
  const s = d.summary;
  const c = d.periodComparison;
  const p = c?.previousPeriod;
  return [
    fig(
      'revenue',
      'analytics.billsTotal',
      rupees(s.totalRevenue),
      change(c?.revenueChangePercent, p?.totalRevenue),
    ),
    fig(
      'bills',
      'analytics.bills',
      count(s.totalPurchases),
      change(c?.purchaseCountChangePercent, p?.totalPurchases),
    ),
    fig(
      'aov',
      'analytics.averageBill',
      rupees(s.averageOrderValue),
      change(c?.aovChangePercent, p?.averageOrderValue),
    ),
    fig('tax', 'analytics.gst', rupees(s.totalTax)),
    fig('discount', 'analytics.discount', rupees(s.totalDiscount)),
  ];
}

/** The period before, as the server measured it; empty when it sent none. */
export function previousFigures(d: SalesChartData): Figure[] {
  const p = d.periodComparison?.previousPeriod;
  if (!p) return [];
  return [
    fig('revenue', 'analytics.billsTotal', rupees(p.totalRevenue)),
    fig('bills', 'analytics.bills', count(p.totalPurchases)),
    fig('aov', 'analytics.averageBill', rupees(p.averageOrderValue)),
  ];
}

export const SALES_SERIES = (): TrendSeries[] => [
  { key: 'revenue', label: t('analytics.billsTotal'), format: rupees },
  { key: 'bills', label: t('analytics.bills'), format: count },
  { key: 'aov', label: t('analytics.averageBill'), format: rupees },
];

export function salesTrend(points: readonly SalesTimePoint[] | null | undefined): TrendPoint[] {
  return (points ?? []).map((p) => ({
    key: p.period,
    short: periodShort(p.period),
    long: periodLong(p.period),
    values: { revenue: num(p.revenue), bills: num(p.purchaseCount), aov: num(p.averageOrderValue) },
  }));
}

export type SalesFigure = 'revenue' | 'units';

/** Largest first by the figure shown; a tie keeps the server's order. */
function ranked<T>(rows: readonly T[], value: (row: T) => number): T[] {
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => value(b.row) - value(a.row) || a.i - b.i)
    .map((x) => x.row);
}

export function topProductRows(d: SalesChartData, figure: SalesFigure): RankRow[] {
  const value = (p: { totalRevenue: number; totalQuantitySold: number }) =>
    figure === 'revenue' ? num(p.totalRevenue) : num(p.totalQuantitySold);
  return ranked(d.topProducts ?? [], value)
    .slice(0, CHART_ROWS)
    .map((p) => ({
      key: p.inventoryId,
      label: p.productName,
      line: dotJoin(
        p.companyName,
        figure === 'revenue'
          ? t('analytics.sold', { count: units(p.totalQuantitySold) })
          : rupees(p.totalRevenue),
        t('analytics.inBills', { count: count(p.numberOfSales) }),
      ),
      value: value(p),
      text: figure === 'revenue' ? rupees(p.totalRevenue) : units(p.totalQuantitySold),
    }));
}

export function salesGroupRows(
  rows: readonly SalesGroupRow[] | null | undefined,
  figure: SalesFigure,
): RankRow[] {
  const value = (g: SalesGroupRow) =>
    figure === 'revenue' ? num(g.totalRevenue) : num(g.totalQuantitySold);
  return ranked(rows ?? [], value)
    .slice(0, CHART_ROWS)
    .map((g, i) => ({
      key: `${g.groupKey ?? 'none'}-${i}`,
      label: g.groupKey?.trim() || t('analytics.noName'),
      line: dotJoin(
        figure === 'revenue'
          ? t('analytics.sold', { count: units(g.totalQuantitySold) })
          : rupees(g.totalRevenue),
        t('analytics.inBills', { count: count(g.numberOfSales) }),
      ),
      value: value(g),
      text: figure === 'revenue' ? rupees(g.totalRevenue) : units(g.totalQuantitySold),
    }));
}

/** The first rows of a ranked chart as ring slices. */
export function rowsAsSlices(rows: readonly RankRow[]): Slice[] {
  return rows
    .slice(0, RING_SLICES)
    .map((r) => ({ key: r.key, label: r.label, value: r.value, text: r.text }));
}

/** "First 10 of 42" when a chart shows fewer rows than the server sent; null otherwise. */
export function cutNote(shown: number, total: number): string | null {
  return total > shown
    ? t('analytics.firstRows', { shown: count(shown), total: count(total) })
    : null;
}

// --- profit --------------------------------------------------------------------------------------

export function profitFigures(d: ProfitChartData): Figure[] {
  return [
    fig('profit', 'analytics.grossProfit', rupees(d.totalGrossProfit)),
    fig('margin', 'analytics.margin', percent(d.overallMarginPercent)),
    fig('value', 'analytics.itemSalesValue', rupees(d.totalRevenue)),
    fig('cost', 'analytics.cost', rupees(d.totalCost)),
    fig('items', 'analytics.itemsSold', count(d.totalItemsSold)),
    fig('bills', 'analytics.bills', count(d.totalPurchases)),
  ];
}

export type ProfitFigure = 'profit' | 'revenue' | 'cost';

export function profitGroupRows(
  rows: readonly ProfitGroupRow[] | null | undefined,
  figure: ProfitFigure,
): RankRow[] {
  const value = (g: ProfitGroupRow) =>
    figure === 'profit'
      ? num(g.grossProfit)
      : figure === 'revenue'
      ? num(g.totalRevenue)
      : num(g.totalCost);
  return ranked(rows ?? [], value)
    .slice(0, CHART_ROWS)
    .map((g, i) => ({
      key: `${g.groupKey ?? 'none'}-${i}`,
      label: g.groupKey?.trim() || t('analytics.noName'),
      line: dotJoin(
        t('analytics.marginOf', { percent: percent(g.marginPercent) }),
        t('analytics.sold', { count: units(g.totalQuantitySold) }),
      ),
      value: value(g),
      text: rupees(value(g)),
    }));
}

export const COST_SERIES = (): TrendSeries[] => [
  { key: 'cost', label: t('analytics.avgCost'), format: rupees },
  { key: 'price', label: t('analytics.avgSelling'), format: rupees },
  { key: 'margin', label: t('analytics.avgMargin'), format: rupees },
];

export function costTrend(points: readonly CostPricePoint[] | null | undefined): TrendPoint[] {
  return (points ?? []).map((p) => ({
    key: p.period,
    short: periodShort(p.period),
    long: periodLong(p.period),
    values: {
      cost: num(p.averageCostPrice),
      price: num(p.averagePriceToRetail),
      margin: num(p.averageMargin),
    },
  }));
}

export function discountFigures(d: DiscountImpact | null | undefined): Figure[] {
  if (!d) return [];
  return [
    fig('given', 'analytics.discountGiven', rupees(d.totalDiscountGiven)),
    fig('share', 'analytics.discountShare', percent(d.discountPercentOfRevenue)),
    fig('with', 'analytics.valueWithDiscount', rupees(d.totalRevenueWithDiscount)),
    fig('without', 'analytics.valueAtMrp', rupees(d.estimatedRevenueWithoutDiscount)),
    fig(
      'items',
      'analytics.itemsWithDiscount',
      count(d.totalItemsWithDiscount),
      t('analytics.ofItems', { count: count(d.totalItemsSold) }),
    ),
    fig('each', 'analytics.discountPerItem', rupees(d.averageDiscountPerItem)),
  ];
}

export function lowMarginItems(d: ProfitChartData): ReportItem[] {
  return (d.lowMarginProducts ?? []).map((p) => ({
    key: p.inventoryId,
    title: p.productName,
    line: dotJoin(
      p.companyName,
      t('analytics.profitOf', { amount: rupees(p.grossProfit) }),
      t('analytics.sold', { count: units(p.totalQuantitySold) }),
    ),
    value: percent(p.marginPercent),
    more: [
      fig('margin', 'analytics.margin', percent(p.marginPercent)),
      fig('profit', 'analytics.grossProfit', rupees(p.grossProfit)),
      fig('value', 'analytics.itemSalesValue', rupees(p.totalRevenue)),
      fig('cost', 'analytics.cost', rupees(p.totalCost)),
      fig('sold', 'analytics.unitsSold', units(p.totalQuantitySold)),
    ],
  }));
}

/** The low-margin lines the user can pick (the server's own default is 10%). */
export const MARGIN_CHOICES = [5, 10, 15, 20, 25] as const;

// --- stock ---------------------------------------------------------------------------------------

export function stockFigures(d: StockAnalytics): Figure[] {
  const s = d.summary;
  return present([
    fig('products', 'analytics.lots', count(s.totalProducts)),
    fig('low', 'analytics.lowStock', count(s.lowStockProducts)),
    fig('expiring', 'analytics.expiringSoon', count(s.expiringSoonProducts)),
    fig('expired', 'analytics.expired', count(s.expiredProducts)),
    fig('dead', 'analytics.deadStock', count(s.deadStockProducts)),
    fig('cost', 'analytics.costValue', rupees(s.totalCostValue)),
    fig('retail', 'analytics.retailValue', rupees(s.totalRetailValue)),
    fig('potential', 'analytics.possibleProfit', rupees(s.totalPotentialProfit)),
    s.averageTurnoverRatio != null
      ? fig(
          'turnover',
          'analytics.turnover',
          count(s.averageTurnoverRatio),
          t('analytics.turnoverLine'),
        )
      : null,
    s.averageStockPercentage != null
      ? fig('left', 'analytics.stockLeft', percent(s.averageStockPercentage))
      : null,
  ]);
}

/** Selling value as its two server parts: what the stock cost and the profit if it all sells. */
export function stockValueSlices(d: StockAnalytics): Slice[] {
  const s = d.summary;
  return [
    {
      key: 'cost',
      label: t('analytics.costValue'),
      value: num(s.totalCostValue),
      text: rupees(s.totalCostValue),
    },
    {
      key: 'profit',
      label: t('analytics.possibleProfit'),
      value: num(s.totalPotentialProfit),
      text: rupees(s.totalPotentialProfit),
    },
  ];
}

export function expiryRows(b: {
  expired: number;
  expiringWithin7Days: number;
  expiringWithinSoonDays: number;
  expiringSoonDays: number;
}): RankRow[] {
  return [
    {
      key: 'expired',
      label: t('analytics.expired'),
      value: num(b.expired),
      text: count(b.expired),
    },
    {
      key: 'week',
      label: t('analytics.expiresWeek'),
      value: num(b.expiringWithin7Days),
      text: count(b.expiringWithin7Days),
    },
    {
      key: 'soon',
      label: t('analytics.expiresWithin', { days: count(b.expiringSoonDays) }),
      value: num(b.expiringWithinSoonDays),
      text: count(b.expiringWithinSoonDays),
    },
  ];
}

export const STOCK_LIST_LABEL: Record<StockList, StringId> = {
  lowStockItems: 'analytics.listLow',
  notSellingItems: 'analytics.listNotSelling',
  deadStockItems: 'analytics.listDead',
  expiringSoonItems: 'analytics.listExpiring',
  expiredItems: 'analytics.listExpired',
  allItems: 'analytics.listAll',
};

export const STOCK_LISTS: readonly StockList[] = [
  'lowStockItems',
  'notSellingItems',
  'deadStockItems',
  'expiringSoonItems',
  'expiredItems',
  'allItems',
];

/** The lists the server pages ("Show more"); the two expiry lists come whole (at most 200). */
export function isPagedList(list: StockList): boolean {
  return list !== 'expiringSoonItems' && list !== 'expiredItems';
}

/** The server's count for a list's chip; null when it has none. */
export function stockListCount(d: StockAnalytics, list: StockList): number | null {
  switch (list) {
    case 'expiringSoonItems':
      return d.summary.expiringSoonProducts;
    case 'expiredItems':
      return d.summary.expiredProducts;
    case 'allItems':
      return d.listTotals?.allItems ?? d.meta?.totalItems ?? d.summary.totalProducts;
    default:
      return d.listTotals?.[list] ?? null;
  }
}

export function stockRowItem(list: StockList, row: StockAnalyticsRow): ReportItem {
  const left = t('analytics.left', { count: count(row.currentCount) });
  const when =
    list === 'expiredItems'
      ? row.expiryDate
        ? t('analytics.expiredOn', { day: shortDate(row.expiryDate) })
        : null
      : list === 'expiringSoonItems'
      ? row.daysUntilExpiry != null
        ? t('analytics.expiresIn', { days: count(row.daysUntilExpiry) })
        : null
      : row.daysSinceReceived != null
      ? t('analytics.daysInStock', { days: count(row.daysSinceReceived) })
      : null;
  return {
    key: `${list}-${row.inventoryId}`,
    title: row.productName,
    line: dotJoin(row.companyName, left, when),
    value: row.costValue != null ? rupees(row.costValue) : undefined,
    valueLine: row.costValue != null ? t('analytics.atCost') : undefined,
    more: present([
      fig('left', 'analytics.rowLeft', count(row.currentCount)),
      row.receivedCount != null
        ? fig('received', 'analytics.rowReceived', count(row.receivedCount))
        : null,
      row.soldCount != null ? fig('sold', 'analytics.unitsSold', count(row.soldCount)) : null,
      row.stockPercentage != null
        ? fig('percent', 'analytics.stockLeft', percent(row.stockPercentage))
        : null,
      row.costValue != null ? fig('cost', 'analytics.costValue', rupees(row.costValue)) : null,
      row.retailValue != null
        ? fig('retail', 'analytics.retailValue', rupees(row.retailValue))
        : null,
      row.potentialProfit != null
        ? fig('profit', 'analytics.possibleProfit', rupees(row.potentialProfit))
        : null,
      row.marginPercent != null
        ? fig('margin', 'analytics.margin', percent(row.marginPercent))
        : null,
      row.receivedDate
        ? fig('receivedOn', 'analytics.rowReceivedOn', dateText(row.receivedDate))
        : null,
      row.daysSinceReceived != null
        ? fig(
            'age',
            'analytics.rowAge',
            t('analytics.days', { days: count(row.daysSinceReceived) }),
          )
        : null,
      row.lastSoldDate
        ? fig('lastSold', 'analytics.rowLastSold', dateText(row.lastSoldDate))
        : fig('lastSold', 'analytics.rowLastSold', t('analytics.neverSold')),
      row.expiryDate ? fig('expiry', 'analytics.rowExpiry', dateText(row.expiryDate)) : null,
      row.turnoverRatio != null
        ? fig('turnover', 'analytics.turnover', count(row.turnoverRatio))
        : null,
      row.location?.trim() ? fig('location', 'analytics.rowLocation', row.location.trim()) : null,
      row.barcode?.trim() ? fig('barcode', 'analytics.rowBarcode', row.barcode.trim()) : null,
    ]),
  };
}

/** A threshold field's text as a whole number of at least 1, or nothing for an empty field. */
export function thresholdOf(text: string): number | undefined | 'invalid' {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  if (!/^\d{1,5}$/.test(trimmed)) return 'invalid';
  const n = Number(trimmed);
  return n >= 1 ? n : 'invalid';
}

// --- customers -----------------------------------------------------------------------------------

export function customerFigures(d: CustomerChartData): Figure[] {
  const s = d.summary;
  return present([
    fig('period', 'analytics.billsInPeriod', count(d.meta?.totalPurchases)),
    fig('customers', 'analytics.customersAllTime', count(s.totalCustomers)),
    fig(
      'new',
      'analytics.newCustomers',
      count(s.newCustomers),
      s.newCustomerPercentage != null ? percent(s.newCustomerPercentage) : null,
    ),
    fig(
      'returning',
      'analytics.returningCustomers',
      count(s.returningCustomers),
      s.returningCustomerPercentage != null ? percent(s.returningCustomerPercentage) : null,
    ),
    fig('spend', 'analytics.averageSpend', rupees(s.averageSpendPerCustomer)),
    s.averagePurchaseFrequency != null
      ? fig('frequency', 'analytics.billsPerCustomer', count(s.averagePurchaseFrequency))
      : null,
  ]);
}

export function customerName(c: {
  customerName?: string | null;
  customerPhone?: string | null;
}): string {
  return c.customerName?.trim() || c.customerPhone?.trim() || t('analytics.walkIn');
}

export function customerRows(d: CustomerChartData): RankRow[] {
  return (d.topCustomers ?? []).slice(0, CHART_ROWS).map((c, i) => ({
    key: c.customerId ?? `walk-in-${i}`,
    label: customerName(c),
    line: dotJoin(
      t('analytics.billsAllTime', { count: count(c.totalPurchases) }),
      c.purchaseCountInPeriod != null
        ? t('analytics.billsThisPeriod', { count: count(c.purchaseCountInPeriod) })
        : null,
    ),
    value: num(c.totalRevenue),
    text: rupees(c.totalRevenue),
  }));
}

const BALANCE_LABEL: Record<CustomerBalance['status'], StringId> = {
  DUE: 'analytics.balanceDue',
  ADVANCE: 'analytics.balanceAdvance',
  CLEAR: 'analytics.balanceClear',
};

/** One customer's record: the all-time totals, then the open balance when the plan has one. */
export function customerRecordFigures(
  row: CustomerAnalyticsRowFull | undefined,
  balance: CustomerBalance | null | undefined,
): Figure[] {
  return present([
    fig(
      'bills',
      'analytics.bills',
      count(row?.totalPurchases ?? 0),
      t('analytics.allTimeAnd', { count: count(row?.purchaseCountInPeriod ?? 0) }),
    ),
    fig('spent', 'analytics.totalSpent', rupees(row?.totalRevenue ?? 0), t('analytics.allTime')),
    fig(
      'aov',
      'analytics.averageBill',
      rupees(row?.averageOrderValue ?? 0),
      t('analytics.allTime'),
    ),
    balance
      ? fig(
          'balance',
          'analytics.openBalance',
          rupees(balance.amount),
          t(BALANCE_LABEL[balance.status]),
        )
      : null,
    row?.firstPurchaseDate
      ? fig('first', 'analytics.firstBill', dateText(row.firstPurchaseDate))
      : null,
    row?.lastPurchaseDate
      ? fig(
          'last',
          'analytics.lastBill',
          dateText(row.lastPurchaseDate),
          row.daysSinceLastPurchase != null
            ? t('analytics.daysAgo', { days: count(row.daysSinceLastPurchase) })
            : null,
        )
      : null,
  ]);
}

/** How many item names a bill row lists before "+N more" (the web shows three). */
const ITEMS_SHOWN = 3;

export function billItem(bill: SaleSummary): ReportItem {
  const names = (bill.items ?? [])
    .map((item) => item.name?.trim())
    .filter((name): name is string => Boolean(name));
  const extra = names.length - ITEMS_SHOWN;
  const shown = names.slice(0, ITEMS_SHOWN).join(', ');
  return {
    key: bill.purchaseId,
    title: bill.invoiceNo?.trim() || t('analytics.billNoNumber'),
    line: dotJoin(
      bill.soldAt ? dateText(bill.soldAt) : null,
      extra > 0 ? t('analytics.itemsAndMore', { items: shown, count: count(extra) }) : shown,
    ),
    value: rupees(bill.grandTotal),
  };
}

// --- products ------------------------------------------------------------------------------------

export function productFigures(d: ProductChartData): Figure[] {
  const s = d.summary ?? {};
  return present([
    s.quantitySold != null ? fig('qty', 'analytics.unitsSold', units(s.quantitySold)) : null,
    s.revenue != null ? fig('revenue', 'analytics.itemSalesValue', rupees(s.revenue)) : null,
    s.numberOfBills != null ? fig('bills', 'analytics.bills', count(s.numberOfBills)) : null,
    s.averagePrice != null
      ? fig('price', 'analytics.averagePrice', rupees(s.averagePrice), t('analytics.perUnit'))
      : null,
    s.uniqueCustomers != null
      ? fig('customers', 'analytics.buyers', count(s.uniqueCustomers))
      : null,
    s.purchaseFrequency != null
      ? fig('frequency', 'analytics.timesPerCustomer', count(s.purchaseFrequency))
      : null,
    s.repeatCustomers != null
      ? fig('repeat', 'analytics.repeatBuyers', count(s.repeatCustomers), t('analytics.repeatLine'))
      : null,
    s.walkInBills != null
      ? fig('walkIn', 'analytics.walkInBills', count(s.walkInBills), t('analytics.walkInLine'))
      : null,
  ]);
}

/** The top products as the server sent them, its "Other (n)" row last; drawn as a ring. */
export function productSlices(d: ProductChartData): Slice[] {
  return (d.products ?? []).slice(0, RING_SLICES).map((p, i) => ({
    key: p.productId ?? `other-${i}`,
    label: p.name,
    value: num(p.revenue),
    text: rupees(p.revenue),
  }));
}

/** The same products as rows; a row with a product id opens that product. */
export function productRowsOf(
  d: ProductChartData,
): Array<{ item: ReportItem; productId: string | null; name: string }> {
  return (d.products ?? []).map((p, i) => ({
    productId: p.productId ?? null,
    name: p.name,
    item: {
      key: p.productId ?? `other-${i}`,
      title: p.name,
      line: dotJoin(
        t('analytics.sold', { count: units(p.quantitySold) }),
        t('analytics.inBills', { count: count(p.numberOfSales) }),
      ),
      value: rupees(p.revenue),
    },
  }));
}

const SEGMENT_LABEL: Record<BuyerSegment, StringId> = {
  REPEAT: 'analytics.segmentRepeat',
  ONE_TIME: 'analytics.segmentOnce',
  WALK_IN: 'analytics.segmentWalkIn',
};

export function buyerSlices(d: ProductChartData): Slice[] {
  return (d.buyerSplit ?? []).map((s) => ({
    key: s.segment,
    label: t(SEGMENT_LABEL[s.segment] ?? 'analytics.segmentOnce'),
    value: num(s.count),
    text: count(s.count),
  }));
}

export const PRODUCT_SERIES = (): TrendSeries[] => [
  { key: 'quantity', label: t('analytics.unitsSold'), format: units },
  { key: 'revenue', label: t('analytics.itemSalesValue'), format: rupees },
];

export function productTrend(d: ProductChartData): TrendPoint[] {
  return (d.timeSeries ?? []).map((p) => ({
    key: p.period,
    short: periodShort(p.period),
    long: periodLong(p.period),
    values: { quantity: num(p.quantity), revenue: num(p.revenue) },
  }));
}

export function buyerRowsOf(
  d: ProductChartData,
): Array<{ item: ReportItem; customerId: string | null; name: string }> {
  return (d.buyers ?? []).map((b, i) => {
    const name = b.customerName?.trim() || t('analytics.walkIn');
    return {
      customerId: b.customerId ?? null,
      name,
      item: {
        key: b.customerId ?? `walk-in-${i}`,
        title: name,
        line: dotJoin(
          t('analytics.boughtTimes', { count: count(b.timesBought) }),
          t('analytics.sold', { count: units(b.quantity) }),
          b.lastBoughtAt ? t('analytics.lastOn', { day: dateText(b.lastBoughtAt) }) : null,
        ),
        value: rupees(b.amountSpent),
      },
    };
  });
}

// --- vendors -------------------------------------------------------------------------------------

export function vendorFigures(d: VendorAnalyticsFull): Figure[] {
  return present([
    fig('value', 'analytics.itemSalesValue', rupees(d.totalRevenue)),
    fig('vendors', 'analytics.vendorsWithSales', count(d.totalVendors)),
    d.topVendorRevenuePercentage != null
      ? fig(
          'top',
          'analytics.topShare',
          percent(d.topVendorRevenuePercentage),
          d.mostDependentVendorName?.trim() || null,
        )
      : null,
    d.top3VendorRevenuePercentage != null
      ? fig('top3', 'analytics.top3Share', percent(d.top3VendorRevenuePercentage))
      : null,
    fig('stock', 'analytics.stockValueNow', rupees(d.totalInventoryValue)),
    fig('expired', 'analytics.expiredValue', rupees(d.totalExpiredStockValue)),
  ]);
}

export type VendorFigure = 'revenue' | 'profit';

const vendorName = (name: string | null | undefined) => name?.trim() || t('analytics.noVendor');

export function vendorRows(d: VendorAnalyticsFull, figure: VendorFigure): RankRow[] {
  const value = (v: { totalRevenue: number; grossProfit: number }) =>
    figure === 'revenue' ? num(v.totalRevenue) : num(v.grossProfit);
  return ranked(d.vendorRevenueAnalytics ?? [], value)
    .slice(0, CHART_ROWS)
    .map((v) => ({
      key: v.vendorId,
      label: vendorName(v.vendorName),
      line: dotJoin(
        t('analytics.marginOf', { percent: percent(v.marginPercent) }),
        t('analytics.sold', { count: units(v.totalItemsSold) }),
      ),
      value: value(v),
      text: rupees(value(v)),
    }));
}

export type VendorList = 'sales' | 'stock' | 'risk' | 'dependence' | 'expiry';

export const VENDOR_LISTS: ReadonlyArray<{ value: VendorList; label: StringId }> = [
  { value: 'sales', label: 'analytics.vendorSales' },
  { value: 'stock', label: 'analytics.vendorStock' },
  { value: 'risk', label: 'analytics.vendorRisk' },
  { value: 'dependence', label: 'analytics.vendorDependence' },
  { value: 'expiry', label: 'analytics.vendorExpiry' },
];

const LEVEL_LABEL: Record<VendorLevel, StringId> = {
  LOW: 'analytics.levelLow',
  MEDIUM: 'analytics.levelMedium',
  HIGH: 'analytics.levelHigh',
  CRITICAL: 'analytics.levelCritical',
};

/** A level as a word; only Medium and above flag the row. */
function level(value: VendorLevel | null | undefined): { text: string; flag: boolean } | null {
  if (!value || !(value in LEVEL_LABEL)) return null;
  return { text: t(LEVEL_LABEL[value]), flag: value !== 'LOW' };
}

export function vendorItems(d: VendorAnalyticsFull, list: VendorList): ReportItem[] {
  switch (list) {
    case 'sales':
      return (d.vendorRevenueAnalytics ?? []).map((v) => ({
        key: v.vendorId,
        title: vendorName(v.vendorName),
        line: dotJoin(
          t('analytics.marginOf', { percent: percent(v.marginPercent) }),
          t('analytics.sold', { count: units(v.totalItemsSold) }),
        ),
        value: rupees(v.totalRevenue),
        more: [
          fig('value', 'analytics.itemSalesValue', rupees(v.totalRevenue)),
          fig('cost', 'analytics.cost', rupees(v.totalCost)),
          fig('profit', 'analytics.grossProfit', rupees(v.grossProfit)),
          fig('margin', 'analytics.margin', percent(v.marginPercent)),
          fig('items', 'analytics.itemsSold', units(v.totalItemsSold)),
          fig('bills', 'analytics.bills', count(v.totalPurchases)),
        ],
      }));
    case 'stock':
      return (d.vendorStockAnalytics ?? []).map((v) => ({
        key: v.vendorId,
        title: vendorName(v.vendorName),
        line: dotJoin(
          t('analytics.soldThrough', { percent: percent(v.sellThroughPercentage) }),
          t('analytics.unsold', { count: units(v.totalUnsoldStock) }),
        ),
        value: rupees(v.unsoldStockValue),
        valueLine: t('analytics.unsoldValue'),
        more: [
          fig('received', 'analytics.rowReceived', units(v.totalInventoryReceived)),
          fig('sold', 'analytics.unitsSold', units(v.totalQuantitySold)),
          fig('through', 'analytics.sellThrough', percent(v.sellThroughPercentage)),
          fig('unsold', 'analytics.unsoldUnits', units(v.totalUnsoldStock)),
          fig('unsoldValue', 'analytics.unsoldValue', rupees(v.unsoldStockValue)),
          fig('expired', 'analytics.expiredUnits', units(v.totalExpiredStock)),
          fig('expiredValue', 'analytics.expiredValue', rupees(v.expiredStockValue)),
          fig('value', 'analytics.itemSalesValue', rupees(v.revenueGenerated)),
          fig('products', 'analytics.productsCount', count(v.numberOfProducts)),
          fig('lots', 'analytics.lots', count(v.numberOfLots)),
        ],
      }));
    case 'risk':
      return (d.vendorPerformanceAnalytics ?? []).map((v) => {
        const risk = level(v.riskLevel);
        return {
          key: v.vendorId,
          title: vendorName(v.vendorName),
          line: dotJoin(
            t('analytics.daysInStockAvg', { days: count(v.averageDaysInStock) }),
            t('analytics.expiryLoss', { percent: percent(v.expiryLossPercentage) }),
          ),
          value: rupees(v.deadStockValue),
          valueLine: t('analytics.deadValue'),
          ...(risk?.flag ? { flag: t('analytics.riskFlag', { level: risk.text }) } : {}),
          more: present([
            risk ? fig('risk', 'analytics.vendorRisk', risk.text) : null,
            fig(
              'days',
              'analytics.avgDaysInStock',
              t('analytics.days', { days: count(v.averageDaysInStock) }),
            ),
            fig('fast', 'analytics.fastMoving', percent(v.fastMovingItemsPercentage)),
            fig('dead', 'analytics.deadValue', rupees(v.deadStockValue)),
            fig('deadItems', 'analytics.deadItems', count(v.totalDeadStockItems)),
            fig('expired', 'analytics.expiredValue', rupees(v.expiredStockValue)),
            fig('expiredItems', 'analytics.expiredItems', count(v.totalExpiredItems)),
            fig('loss', 'analytics.expiryLossShare', percent(v.expiryLossPercentage)),
          ]),
        };
      });
    case 'dependence':
      return (d.vendorDependencyAnalytics ?? []).map((v) => {
        const depends = level(v.dependencyLevel);
        return {
          key: v.vendorId,
          title: vendorName(v.vendorName),
          line: dotJoin(
            t('analytics.ofStock', { percent: percent(v.inventoryPercentage) }),
            t('analytics.productsOf', { count: count(v.numberOfProducts) }),
          ),
          value: percent(v.revenuePercentage),
          valueLine: t('analytics.ofSales'),
          ...(depends?.flag ? { flag: t('analytics.dependFlag', { level: depends.text }) } : {}),
          more: present([
            depends ? fig('level', 'analytics.vendorDependence', depends.text) : null,
            fig('sales', 'analytics.shareOfSales', percent(v.revenuePercentage)),
            fig('stock', 'analytics.shareOfStock', percent(v.inventoryPercentage)),
            fig('products', 'analytics.productsCount', count(v.numberOfProducts)),
          ]),
        };
      });
    case 'expiry':
      return (d.categoryExpiryAnalytics ?? []).map((v, i) => ({
        key: `${v.vendorId}-${v.businessType ?? ''}-${i}`,
        title: vendorName(v.vendorName),
        line: dotJoin(
          v.businessType?.trim(),
          t('analytics.expiredOf', {
            expired: units(v.totalExpired),
            received: units(v.totalReceived),
          }),
        ),
        value: percent(v.expiryPercentage),
        valueLine: t('analytics.expiredShare'),
        more: [
          fig('received', 'analytics.rowReceived', units(v.totalReceived)),
          fig('expired', 'analytics.expiredUnits', units(v.totalExpired)),
          fig('share', 'analytics.expiredShare', percent(v.expiryPercentage)),
          fig('value', 'analytics.expiredValue', rupees(v.expiredStockValue)),
        ],
      }));
  }
}
