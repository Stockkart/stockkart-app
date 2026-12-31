/**
 * Analytics on the phone (the web's Analytics page, `core/analytics`): six reports, each loaded
 * only when opened, their charts one after another (the server runs at most 3 analytics calls at
 * once). What each report draws is built in `analytics/analyticsCharts.ts`. Every number is a
 * server field. Two traps are labelled rather than hidden:
 *
 * - "Bills total" (Sales) is the bills' grand total, after discount and with GST; Profit's and
 *   Vendors' "item sales value" is selling price × quantity per line, so the two differ.
 * - The Customers totals cover all time on the server (`customerTotals` has no date match);
 *   only "bills in this period" follows the dates.
 *
 * Pure: the client is passed in; no Expo or React Native import.
 */
import { t, type StringId } from '../../i18n';
import { percent } from './reportView';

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

/** "▲ 12.5% on the period before" from the server's change; null when it sent none. */
export function changeText(percentChange: number | null | undefined): string | null {
  if (typeof percentChange !== 'number' || !Number.isFinite(percentChange)) return null;
  if (percentChange > 0) return t('analytics.up', { change: percent(percentChange) });
  if (percentChange < 0) return t('analytics.down', { change: percent(-percentChange) });
  return t('analytics.same');
}
