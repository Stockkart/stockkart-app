/**
 * Report periods (wave 4): the chips Today · This week · This month · Last month · Custom, turned
 * into the dates each API area wants. Every day is an India day (`yyyy-MM-dd`, IST), whatever
 * the phone's clock zone is. The areas differ (checked in inventory-api, Dec 2026):
 *
 * - Analytics: `startDate` / `endDate` are instants, the end inclusive (`soldAt <= end`). The
 *   phone sends the IST day edges as UTC instants: 00:00 IST of `from` to 23:59:59.999 IST of `to`.
 * - MIS: `from` / `to` are days, `to` inclusive. The server reads them in its own JVM zone.
 * - Accounting journal and ledger: `from` / `to` are days, but the server's `TxnDateBetween`
 *   query is exclusive at both ends (live check Dec 31 2026: from = to = today gave 0 of 39
 *   entries). The phone widens the range by one day each side so the chosen days are included.
 * - Taxes: one month, `period=YYYY-MM`, always zero-padded (the download refuses `2026-1`).
 *
 * Pure: no Expo or React Native import.
 */
import { addDays } from './today';

export type PeriodChoice = 'today' | 'week' | 'month' | 'lastMonth' | 'custom';

export const PERIOD_CHOICES: readonly PeriodChoice[] = [
  'today',
  'week',
  'month',
  'lastMonth',
  'custom',
];

/** Two India days, both included. */
export interface DayRange {
  from: string;
  to: string;
}

export interface Period extends DayRange {
  choice: PeriodChoice;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function parts(day: string): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number);
  return [y, m, d];
}

/** 0 = Monday … 6 = Sunday. */
function weekdayIndex(day: string): number {
  const [y, m, d] = parts(day);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** The first day of `day`'s month. */
export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/**
 * The days a chip covers on `today`. This week starts on Monday and This month on the 1st, both
 * up to today (the web MIS chips, `core/mis/src/model/period.ts`). Custom keeps `custom`, in order.
 */
export function periodRange(choice: PeriodChoice, today: string, custom?: DayRange): DayRange {
  switch (choice) {
    case 'today':
      return { from: today, to: today };
    case 'week':
      return { from: addDays(today, -weekdayIndex(today)), to: today };
    case 'month':
      return { from: monthStart(today), to: today };
    case 'lastMonth': {
      const lastDay = addDays(monthStart(today), -1);
      return { from: monthStart(lastDay), to: lastDay };
    }
    case 'custom': {
      const range = custom ?? { from: today, to: today };
      return range.from <= range.to ? range : { from: range.to, to: range.from };
    }
  }
}

export function makePeriod(choice: PeriodChoice, today: string, custom?: DayRange): Period {
  return { choice, ...periodRange(choice, today, custom) };
}

/** Analytics: IST day edges as UTC instants, the end inclusive. */
export function analyticsRange(range: DayRange): { startDate: string; endDate: string } {
  const [fy, fm, fd] = parts(range.from);
  const [ty, tm, td] = parts(range.to);
  const start = Date.UTC(fy, fm - 1, fd) - IST_OFFSET_MS;
  const end = Date.UTC(ty, tm - 1, td + 1) - IST_OFFSET_MS - 1;
  return { startDate: new Date(start).toISOString(), endDate: new Date(end).toISOString() };
}

/**
 * Accounting journal and ledger filters: one day wider each side, because the server's
 * `TxnDateBetween` leaves out both end days (`txnDate` is stored at UTC midnight).
 */
export function accountingQueryDays(range: DayRange): DayRange {
  return { from: addDays(range.from, -1), to: addDays(range.to, 1) };
}

/** `YYYY-MM` of a day. */
export function gstMonth(day: string): string {
  return day.slice(0, 7);
}

/** The month before `month` (`YYYY-MM`). */
export function previousMonth(month: string): string {
  return gstMonth(addDays(`${month}-01`, -1));
}
