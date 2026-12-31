/**
 * The words on a trend chart: the server's bucket keys (`AnalyticsPeriods`, India time) as a
 * short label under the chart and a full one in the readout.
 *
 * - hour `2026-10-01T05:00` → `5:00 am` / `1 Oct, 5:00 am`
 * - day `2026-10-01` → `1 Oct` / `1 Oct 2026`
 * - week `2026-09-28_week` (its Monday) → `28 Sep` / `Week from 28 Sep 2026`
 * - month `2026-10` → `Oct` / `Oct 2026`
 *
 * Anything else is shown as sent. Pure: no Expo or React Native import.
 */
import type { Granularity } from '../../../api/reportsContracts';
import { t, type StringId } from '../../../i18n';
import { clockText, dayShortText, dayText } from '../../../lib/dateText';
import type { DayRange } from '../../../lib/reportPeriod';
import { NBSP } from '../../../lib/text';

const MONTHS: readonly StringId[] = [
  'month.jan',
  'month.feb',
  'month.mar',
  'month.apr',
  'month.may',
  'month.jun',
  'month.jul',
  'month.aug',
  'month.sep',
  'month.oct',
  'month.nov',
  'month.dec',
];

type Parsed =
  | { kind: 'hour'; day: string; hour: number }
  | { kind: 'day'; day: string }
  | { kind: 'week'; day: string }
  | { kind: 'month'; year: string; month: number };

function parse(period: string): Parsed | null {
  const hour = /^(\d{4}-\d{2}-\d{2})T(\d{2}):\d{2}$/.exec(period);
  if (hour) return { kind: 'hour', day: hour[1], hour: Number(hour[2]) };
  const week = /^(\d{4}-\d{2}-\d{2})_week$/.exec(period);
  if (week) return { kind: 'week', day: week[1] };
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) return { kind: 'day', day: period };
  const month = /^(\d{4})-(\d{2})$/.exec(period);
  if (month && Number(month[2]) >= 1 && Number(month[2]) <= 12) {
    return { kind: 'month', year: month[1], month: Number(month[2]) };
  }
  return null;
}

/** The label under the chart. */
export function periodShort(period: string): string {
  const p = parse(period);
  if (!p) return period;
  switch (p.kind) {
    case 'hour':
      return clockText(p.hour, 0);
    case 'day':
    case 'week':
      return dayShortText(p.day) || period;
    case 'month':
      return t(MONTHS[p.month - 1]);
  }
}

/** The label in the readout and for a screen reader. */
export function periodLong(period: string): string {
  const p = parse(period);
  if (!p) return period;
  switch (p.kind) {
    case 'hour':
      return `${dayShortText(p.day)}, ${clockText(p.hour, 0)}`;
    case 'day':
      return dayText(p.day) || period;
    case 'week':
      return t('chart.weekFrom', { day: dayText(p.day) || period });
    case 'month':
      return `${t(MONTHS[p.month - 1])}${NBSP}${p.year}`;
  }
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** How many days a range covers, both ends included. */
export function daysIn(range: DayRange): number {
  return Math.max(1, dayNumber(range.to) - dayNumber(range.from) + 1);
}

/**
 * The bucket a trend starts with for a period: hours for one day, days up to about a month,
 * weeks up to half a year, months beyond. The user can change it with the chips.
 */
export function defaultGranularity(range: DayRange): Granularity {
  const days = daysIn(range);
  if (days <= 1) return 'hour';
  if (days <= 35) return 'day';
  if (days <= 180) return 'week';
  return 'month';
}

const GRANULARITY_LABEL: Record<Granularity, StringId> = {
  hour: 'chart.byHour',
  day: 'chart.byDay',
  week: 'chart.byWeek',
  month: 'chart.byMonth',
};

/** The bucket chips for a period: By hour only for a single day. */
export function granularityChoices(
  range: DayRange,
  withHour = true,
): Array<{ value: Granularity; label: string }> {
  const list: Granularity[] =
    withHour && daysIn(range) <= 2 ? ['hour', 'day', 'week', 'month'] : ['day', 'week', 'month'];
  return list.map((value) => ({ value, label: t(GRANULARITY_LABEL[value]) }));
}
