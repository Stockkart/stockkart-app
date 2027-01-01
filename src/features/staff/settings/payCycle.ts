/**
 * The calendar of a salary month, the server's way (`PayCycle.java`, the web's `payroll-cycle.ts`):
 * start day 1 is the calendar month; start day d > 1 runs from day d of the month before to day
 * d − 1, and is named after the month it ends in. Attendance closes at the end of the last day, the
 * reminder goes out some days before it (0 = none) and the payroll review runs some days after.
 * Dates only, no money. Pure.
 */
import { t } from '../../../i18n';
import { dayShortText } from '../../../lib/dateText';
import { addDays } from '../../../lib/today';

const pad = (n: number) => String(n).padStart(2, '0');

/** A start day the server would use: 2–28 as given, anything else 1. */
function startOf(startDay: number | null | undefined): number {
  return startDay && Number.isInteger(startDay) && startDay >= 2 && startDay <= 28 ? startDay : 1;
}

/** The first and last day of the salary month `period` (`yyyy-MM`). */
export function cycleRange(
  period: string,
  startDay: number | null | undefined,
): { from: string; to: string } {
  const [y, m] = period.split('-').map(Number);
  const day = startOf(startDay);
  if (day === 1) {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(last)}` };
  }
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  return { from: `${prevY}-${pad(prevM)}-${pad(day)}`, to: `${y}-${pad(m)}-${pad(day - 1)}` };
}

/** The salary month (`yyyy-MM`) the day `today` (`yyyy-MM-dd`) falls in. */
export function salaryPeriodOf(startDay: number | null | undefined, today: string): string {
  const day = startOf(startDay);
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  if (day > 1 && Number(today.slice(8, 10)) >= day) {
    return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
  }
  return `${y}-${pad(m)}`;
}

export interface CycleTimeline {
  from: string;
  /** The last day: attendance closes at its end. */
  closesOn: string;
  /** The day the reminder goes out; null when reminders are off. */
  remindOn: string | null;
  /** The last day of the payroll review. */
  reviewBy: string;
}

export function cycleTimeline(
  period: string,
  startDay: number,
  remindDays: number,
  reviewDays: number,
): CycleTimeline {
  const { from, to } = cycleRange(period, startDay);
  return {
    from,
    closesOn: to,
    remindOn: remindDays > 0 ? addDays(to, -remindDays) : null,
    reviewBy: addDays(to, reviewDays),
  };
}

/** "This month's salary: 26 Dec to 25 Jan". */
export function cycleRangeText(timeline: CycleTimeline): string {
  return t('staffSalaryMonth.thisMonth', {
    from: dayShortText(timeline.from),
    to: dayShortText(timeline.closesOn),
  });
}

/** The three dates of the month as plain lines, in the order they happen. */
export function cycleLines(timeline: CycleTimeline): string[] {
  return [
    timeline.remindOn
      ? t('staffSalaryMonth.remindOn', { day: dayShortText(timeline.remindOn) })
      : t('staffSalaryMonth.noReminder'),
    t('staffSalaryMonth.closesOn', { day: dayShortText(timeline.closesOn) }),
    t('staffSalaryMonth.reviewBy', { day: dayShortText(timeline.reviewBy) }),
  ];
}

/** Where the current salary month stands; the web's `cycleState` without the finalised case. */
export type CycleState = 'OPEN' | 'IN_REVIEW' | 'REVIEW_OVERDUE';

export function cycleState(timeline: CycleTimeline, today: string): CycleState {
  if (today <= timeline.closesOn) return 'OPEN';
  return today <= timeline.reviewBy ? 'IN_REVIEW' : 'REVIEW_OVERDUE';
}
