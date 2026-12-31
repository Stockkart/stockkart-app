/**
 * What the Home tab draws, from `GET /dashboard` (the web dashboard's numbers). Pure, so the
 * wording rules are tested without rendering:
 * - the change from yesterday is "↑ 12% from yesterday", "↓ 5% …" or "Same as yesterday"; with no
 *   sales yesterday there is no percentage to give, so no line;
 * - the seven bars are the server's last 7 days in order, labelled by weekday, today highlighted;
 * - low stock lists the server's items as sent (it already sorts them).
 */
import type { DashboardResponse } from '../../api/contracts';
import { t, type StringId } from '../../i18n';
import { count, rupees } from '../../lib/money';

const WEEKDAYS: readonly StringId[] = [
  'day.sun',
  'day.mon',
  'day.tue',
  'day.wed',
  'day.thu',
  'day.fri',
  'day.sat',
];

export interface DashboardView {
  salesToday: string;
  billsToday: string;
  averageBill: string;
  /** Null when there is nothing to compare with. */
  change: { text: string; tone: 'success' | 'danger' | 'neutral' } | null;
  week: Array<{ key: string; label: string; value: number; highlight: boolean }>;
  /** TalkBack text for the chart: every day's amount. */
  weekSummary: string;
  lowStock: Array<{ id: string; name: string; line: string }>;
  lowStockCount: number;
}

/** `YYYY-MM-DD` → weekday label; anything else → the text as sent. */
export function weekdayOf(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return date;
  const day = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  ).getUTCDay();
  return t(WEEKDAYS[day]);
}

export function changeLine(
  percent: number | null | undefined,
  yesterday: number | null | undefined,
): DashboardView['change'] {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return null;
  if (!yesterday) return null;
  const rounded = Math.round(percent);
  if (rounded === 0) return { text: t('home.sameAsYesterday'), tone: 'neutral' };
  if (rounded > 0)
    return { text: t('home.upFromYesterday', { percent: rounded }), tone: 'success' };
  return { text: t('home.downFromYesterday', { percent: -rounded }), tone: 'danger' };
}

export function dashboardView(data: DashboardResponse): DashboardView {
  const metrics = data.keyMetrics;
  const revenue = data.revenueBreakdown;
  const days = data.salesTrend?.last7Days ?? [];
  const week = days.map((d, i) => ({
    key: d.date,
    label: weekdayOf(d.date),
    value: Number(d.revenue) || 0,
    highlight: i === days.length - 1,
  }));
  const lowStock = (data.lowStockItems ?? []).map((item) => ({
    id: item.inventoryId,
    name: item.name ?? t('common.unnamed'),
    line: t('home.lowStockLine', {
      left: count(item.currentCount),
      threshold: count(item.threshold),
    }),
  }));
  return {
    salesToday: rupees(metrics?.totalRevenueToday ?? revenue?.today),
    billsToday: count(metrics?.ordersToday),
    averageBill: rupees(metrics?.averageOrderValue),
    change: changeLine(revenue?.percentageChangeToday, revenue?.yesterday),
    week,
    weekSummary: week.map((d) => `${d.label} ${rupees(d.value)}`).join(', '),
    lowStock,
    lowStockCount: metrics?.lowStockItemsCount ?? lowStock.length,
  };
}
