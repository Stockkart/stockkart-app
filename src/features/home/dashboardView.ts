/**
 * What the Home tab draws, from `GET /dashboard` (the web dashboard's numbers). Pure, so the
 * wording rules are tested without rendering:
 * - the change from yesterday is "↑ 12% from yesterday", "↓ 5% …" or "Same as yesterday"; with no
 *   sales yesterday there is no percentage to give, so no line;
 * - the seven bars are the server's last 7 days in order, labelled by weekday, today highlighted;
 *   each day also carries the line shown when it is tapped ("Thu, 31 Dec · ₹ 1,504.00 · 9 bills");
 * - low stock lists the server's items as sent (it already sorts them).
 */
import type { DashboardResponse } from '../../api/contracts';
import { t, tn, type StringId } from '../../i18n';
import { dayShortText } from '../../lib/dateText';
import { count, rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';

const WEEKDAYS: readonly StringId[] = [
  'day.sun',
  'day.mon',
  'day.tue',
  'day.wed',
  'day.thu',
  'day.fri',
  'day.sat',
];

export interface WeekDay {
  key: string;
  /** Under the bar ("Thu"). */
  label: string;
  value: number;
  /** Today, the last day. */
  highlight: boolean;
  /** What the chart says when this day is chosen: day, amount, bills. */
  detail: string;
}

export interface DashboardView {
  salesToday: string;
  billsToday: string;
  averageBill: string;
  /** Null when there is nothing to compare with. */
  change: { text: string; tone: 'success' | 'danger' | 'neutral' } | null;
  week: WeekDay[];
  /** TalkBack text for the chart: every day's amount. */
  weekSummary: string;
  lowStock: Array<{ id: string; name: string; line: string }>;
  lowStockCount: number;
  /** Parity: the web dashboard's other periods (yesterday, this week, this month), as sent. */
  periods: Array<{ key: string; label: string; value: string }>;
  /** Parity: the web dashboard's product numbers; a number the server did not send is left out. */
  shopNumbers: Array<{ key: string; label: string; value: string }>;
}

function has(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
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
  const insights = data.productInsights;
  const days = data.salesTrend?.last7Days ?? [];
  const week = days.map((d, i): WeekDay => {
    const label = weekdayOf(d.date);
    const value = Number(d.revenue) || 0;
    const today = i === days.length - 1;
    const date = dayShortText(d.date);
    return {
      key: d.date,
      label,
      value,
      highlight: today,
      detail: dotJoin(
        today ? t('home.today') : date ? t('home.chartDay', { day: label, date }) : label,
        rupees(value),
        nb(tn('home.chartBills', Number(d.orderCount) || 0)),
      ),
    };
  });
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
    periods: [
      { key: 'yesterday', label: t('home.yesterday'), amount: revenue?.yesterday },
      { key: 'week', label: t('home.thisWeek'), amount: revenue?.thisWeek },
      { key: 'month', label: t('home.thisMonth'), amount: revenue?.thisMonth },
    ]
      .filter((p) => has(p.amount))
      .map((p) => ({ key: p.key, label: p.label, value: rupees(p.amount) })),
    shopNumbers: [
      { key: 'products', label: t('home.numProducts'), n: metrics?.totalProducts },
      { key: 'addedWeek', label: t('home.numAddedWeek'), n: insights?.productsAddedThisWeek },
      { key: 'outOfStock', label: t('home.numOutOfStock'), n: insights?.outOfStockItems },
      { key: 'customers', label: t('home.numCustomers'), n: metrics?.totalCustomers },
    ]
      .filter((r) => has(r.n))
      .map((r) => ({ key: r.key, label: r.label, value: count(r.n) })),
  };
}

/** The smallest bar of a day that sold something, so a small day is still seen. */
const MIN_BAR = 4;

/** Bar heights in a chart `height` dp tall: the best day is full height, a day of nothing is 0. */
export function weekBarHeights(values: readonly number[], height: number): number[] {
  const clean = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const max = Math.max(0, ...clean);
  return clean.map((v) => (v === 0 ? 0 : Math.max(MIN_BAR, Math.round((v / max) * height))));
}
