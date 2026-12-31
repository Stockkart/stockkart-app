/**
 * Analytics on the phone (the web's Analytics page, `core/analytics`): six reports, one endpoint
 * each, loaded only when opened (the server runs at most 3 analytics calls at once). Every
 * number is a server field. Two traps are labelled rather than hidden:
 *
 * - "Bills total" (Sales) is the bills' grand total, after discount and with GST; Profit's and
 *   Vendors' "item sales value" is selling price × quantity per line, so the two differ.
 * - The Customers totals cover all time on the server (`customerTotals` has no date match);
 *   only "bills in this period" follows the dates.
 *
 * Pure: the client is passed in; no Expo or React Native import.
 */
import type {
  AnalyticsPeriodQuery,
  InventoryAnalyticsList,
  InventoryAnalyticsRow,
} from '../../api/contracts';
import type { ShopClient } from '../../api/shopClient';
import { shortDate } from '../products/productView';
import { t, type StringId } from '../../i18n';
import { count, rupees } from '../../lib/money';
import { percent, present, type Figure, type ReportItem } from './reportView';
import { NBSP } from '../../lib/text';

export type AnalyticsKind = 'sales' | 'profit' | 'stock' | 'customers' | 'products' | 'vendors';

/** The web's tab order. */
export const ANALYTICS_KINDS: readonly AnalyticsKind[] = [
  'sales',
  'profit',
  'stock',
  'customers',
  'products',
  'vendors',
];

export const ANALYTICS_TITLE: Record<AnalyticsKind, StringId> = {
  sales: 'analytics.sales',
  profit: 'analytics.profit',
  stock: 'analytics.stock',
  customers: 'analytics.customers',
  products: 'analytics.products',
  vendors: 'analytics.vendors',
};

export const ANALYTICS_LINE: Record<AnalyticsKind, StringId> = {
  sales: 'analytics.salesLine',
  profit: 'analytics.profitLine',
  stock: 'analytics.stockLine',
  customers: 'analytics.customersLine',
  products: 'analytics.productsLine',
  vendors: 'analytics.vendorsLine',
};

/** Stock covers every lot now: it has no dates. */
export function usesPeriod(kind: AnalyticsKind): boolean {
  return kind !== 'stock';
}

export interface AnalyticsList {
  key: string;
  label: string;
  items: ReportItem[];
  /** The server's count of the whole list when it sent more than it shows. */
  total?: number;
}

export interface AnalyticsView {
  figures: Figure[];
  /** What the numbers mean, when it is not obvious. */
  note?: string;
  lists: AnalyticsList[];
}

/** "▲ 12.5% on the period before" from the server's change; null when it sent none. */
export function changeText(percentChange: number | null | undefined): string | null {
  if (typeof percentChange !== 'number' || !Number.isFinite(percentChange)) return null;
  if (percentChange > 0) return t('analytics.up', { change: percent(percentChange) });
  if (percentChange < 0) return t('analytics.down', { change: percent(-percentChange) });
  return t('analytics.same');
}

function fig(key: string, label: StringId, value: string, line?: string | null): Figure {
  return { key, label: t(label), value, ...(line ? { line } : {}) };
}

/** Joins the parts of a row's second line so it breaks only between parts. */
const DOT = `${NBSP}· `;

const STOCK_LISTS: ReadonlyArray<{ key: InventoryAnalyticsList; label: StringId }> = [
  { key: 'lowStockItems', label: 'analytics.listLow' },
  { key: 'notSellingItems', label: 'analytics.listNotSelling' },
  { key: 'deadStockItems', label: 'analytics.listDead' },
  { key: 'expiringSoonItems', label: 'analytics.listExpiring' },
  { key: 'expiredItems', label: 'analytics.listExpired' },
];

function stockItem(list: InventoryAnalyticsList, row: InventoryAnalyticsRow): ReportItem {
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
    line: [row.companyName, left, when].filter(Boolean).join(DOT),
    value: row.costValue != null ? rupees(row.costValue) : undefined,
  };
}

/** Loads one report and turns it into what the screen draws. */
export async function loadAnalytics(
  client: ShopClient,
  kind: AnalyticsKind,
  range: AnalyticsPeriodQuery,
): Promise<AnalyticsView> {
  switch (kind) {
    case 'sales': {
      const d = await client.analyticsSales(range);
      const s = d.summary;
      return {
        figures: [
          fig(
            'revenue',
            'analytics.billsTotal',
            rupees(s.totalRevenue),
            changeText(d.periodComparison?.revenueChangePercent),
          ),
          fig(
            'bills',
            'analytics.bills',
            count(s.totalPurchases),
            changeText(d.periodComparison?.purchaseCountChangePercent),
          ),
          fig('aov', 'analytics.averageBill', rupees(s.averageOrderValue)),
          fig('tax', 'analytics.gst', rupees(s.totalTax)),
          fig('discount', 'analytics.discount', rupees(s.totalDiscount)),
        ],
        note: t('analytics.salesNote'),
        lists: [
          {
            key: 'top',
            label: t('analytics.topProducts'),
            items: (d.topProducts ?? []).map((p) => ({
              key: p.inventoryId,
              title: p.productName,
              line: [
                p.companyName,
                t('analytics.sold', { count: count(p.totalQuantitySold) }),
                t('analytics.inBills', { count: count(p.numberOfSales) }),
              ]
                .filter(Boolean)
                .join(DOT),
              value: rupees(p.totalRevenue),
            })),
          },
        ],
      };
    }
    case 'profit': {
      const d = await client.analyticsProfit(range);
      return {
        figures: [
          fig('profit', 'analytics.grossProfit', rupees(d.totalGrossProfit)),
          fig('margin', 'analytics.margin', percent(d.overallMarginPercent)),
          fig('value', 'analytics.itemSalesValue', rupees(d.totalRevenue)),
          fig('cost', 'analytics.cost', rupees(d.totalCost)),
          fig('items', 'analytics.itemsSold', count(d.totalItemsSold)),
          fig('bills', 'analytics.bills', count(d.totalPurchases)),
        ],
        note: t('analytics.itemValueNote'),
        lists: [
          {
            key: 'low',
            label: t('analytics.lowMargin', {
              percent: percent(d.meta?.lowMarginThreshold ?? 10),
            }),
            items: (d.lowMarginProducts ?? []).map((p) => ({
              key: p.inventoryId,
              title: p.productName,
              line: [
                p.companyName,
                t('analytics.profitOf', { amount: rupees(p.grossProfit) }),
                t('analytics.sold', { count: count(p.totalQuantitySold) }),
              ]
                .filter(Boolean)
                .join(DOT),
              value: percent(p.marginPercent),
            })),
          },
        ],
      };
    }
    case 'stock': {
      const d = await client.analyticsInventory();
      const s = d.summary;
      return {
        figures: [
          fig('products', 'analytics.lots', count(s.totalProducts)),
          fig('low', 'analytics.lowStock', count(s.lowStockProducts)),
          fig('expiring', 'analytics.expiringSoon', count(s.expiringSoonProducts)),
          fig('expired', 'analytics.expired', count(s.expiredProducts)),
          fig('dead', 'analytics.deadStock', count(s.deadStockProducts)),
          fig('cost', 'analytics.costValue', rupees(s.totalCostValue)),
          fig('retail', 'analytics.retailValue', rupees(s.totalRetailValue)),
          fig('potential', 'analytics.possibleProfit', rupees(s.totalPotentialProfit)),
        ],
        note: t('analytics.stockNote'),
        lists: STOCK_LISTS.map(({ key, label }) => ({
          key,
          label: t(label),
          items: (d[key] ?? []).map((row) => stockItem(key, row)),
          total: d.listTotals?.[key],
        })),
      };
    }
    case 'customers': {
      const d = await client.analyticsCustomers(range);
      const s = d.summary;
      return {
        figures: [
          fig('period', 'analytics.billsInPeriod', count(d.meta?.totalPurchases)),
          fig('customers', 'analytics.customersAllTime', count(s.totalCustomers)),
          fig('new', 'analytics.newCustomers', count(s.newCustomers)),
          fig('returning', 'analytics.returningCustomers', count(s.returningCustomers)),
          fig('spend', 'analytics.averageSpend', rupees(s.averageSpendPerCustomer)),
        ],
        note: t('analytics.customersNote'),
        lists: [
          {
            key: 'top',
            label: t('analytics.topCustomers'),
            items: (d.topCustomers ?? []).map((c, i) => ({
              key: c.customerId ?? `walk-in-${i}`,
              title: c.customerName || c.customerPhone || t('analytics.walkIn'),
              line: [
                t('analytics.billsAllTime', { count: count(c.totalPurchases) }),
                c.purchaseCountInPeriod != null
                  ? t('analytics.billsThisPeriod', { count: count(c.purchaseCountInPeriod) })
                  : null,
              ]
                .filter(Boolean)
                .join(DOT),
              value: rupees(c.totalRevenue),
            })),
          },
        ],
      };
    }
    case 'products': {
      const d = await client.analyticsProducts(range);
      const s = d.summary ?? {};
      return {
        figures: present([
          s.quantitySold != null ? fig('qty', 'analytics.unitsSold', count(s.quantitySold)) : null,
          s.revenue != null ? fig('revenue', 'analytics.itemSalesValue', rupees(s.revenue)) : null,
          s.numberOfBills != null ? fig('bills', 'analytics.bills', count(s.numberOfBills)) : null,
          s.averagePrice != null
            ? fig('price', 'analytics.averagePrice', rupees(s.averagePrice))
            : null,
        ]),
        note: t('analytics.itemValueNote'),
        lists: [
          {
            key: 'top',
            label: t('analytics.topProducts'),
            items: (d.products ?? []).map((p, i) => ({
              key: p.productId ?? `other-${i}`,
              title: p.name,
              line: [
                t('analytics.sold', { count: count(p.quantitySold) }),
                t('analytics.inBills', { count: count(p.numberOfSales) }),
              ].join(DOT),
              value: rupees(p.revenue),
            })),
          },
        ],
      };
    }
    case 'vendors': {
      const d = await client.analyticsVendors(range);
      return {
        figures: present([
          fig('value', 'analytics.itemSalesValue', rupees(d.totalRevenue)),
          fig('vendors', 'analytics.vendorsWithSales', count(d.totalVendors)),
          d.top3VendorRevenuePercentage != null
            ? fig('top3', 'analytics.top3Share', percent(d.top3VendorRevenuePercentage))
            : null,
          fig('stock', 'analytics.stockValueNow', rupees(d.totalInventoryValue)),
          fig('expired', 'analytics.expiredValue', rupees(d.totalExpiredStockValue)),
        ]),
        note: t('analytics.itemValueNote'),
        lists: [
          {
            key: 'revenue',
            label: t('analytics.salesByVendor'),
            items: (d.vendorRevenueAnalytics ?? []).map((v) => ({
              key: v.vendorId,
              title: v.vendorName || t('analytics.noVendor'),
              line: [
                t('analytics.marginOf', { percent: percent(v.marginPercent) }),
                t('analytics.sold', { count: count(v.totalItemsSold) }),
              ].join(DOT),
              value: rupees(v.totalRevenue),
            })),
          },
        ],
      };
    }
  }
}
