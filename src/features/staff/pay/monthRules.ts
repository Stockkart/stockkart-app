/**
 * A salary month's rules, the way the server decides them, so the phone hides what it would
 * refuse and says why in plain words:
 * - months are finalised oldest first and reopened newest first
 *   (`PayrollService.assertFinaliseOrder` / `assertReopenOrder`);
 * - a month with any salary paid (or being paid) cannot be reopened (`HR_RUN_HAS_PAYMENTS`);
 * - while a month is being finalised or reopened nothing can be done but wait (claims expire
 *   after two minutes);
 * - attendance closes at the end of the month's last day, then the review runs for the shop's
 *   review days (`PayrollCycleJob`, the web's `payroll-cycle.ts`).
 * Dates are `yyyy-MM-dd` days and compare as text. Nothing here touches money. Pure.
 */
import type { PayrollLine, PayrollRun, PayrollRunStatus } from '../../../api/contracts';
import type { PayCycleSettings, UnmarkedDays } from '../../../api/staffPayCalls';
import { t } from '../../../i18n';
import { dateTimeText, dayShortText } from '../../../lib/dateText';
import { addDays } from '../../../lib/today';
import { periodLabel } from '../payroll';
import type { StaffGate } from '../staffAccess';

type RunRef = Pick<PayrollRun, 'id' | 'period' | 'status'>;

export function isRunBusy(status: PayrollRunStatus): boolean {
  return status === 'FINALISING' || status === 'REOPENING';
}

/** Why this draft cannot be finalised yet because of another month; null = the order is fine. */
export function finaliseBlocker(run: RunRef, runs: readonly RunRef[]): string | null {
  const others = runs
    .filter((r) => r.id !== run.id)
    .sort((a, b) => a.period.localeCompare(b.period));
  const earlier = others.find((r) => r.period < run.period && r.status !== 'FINALISED');
  if (earlier) return t('staffMonth.finaliseFirst', { month: periodLabel(earlier.period) });
  const later = others.find((r) => r.period > run.period && r.status !== 'DRAFT');
  if (later) return t('staffMonth.laterFinalised', { month: periodLabel(later.period) });
  return null;
}

/** A line with a payment recorded or in flight (the server's reopen check). */
export function hasPayments(lines: readonly PayrollLine[]): boolean {
  return lines.some((l) => (l.paymentStatus ?? 'PENDING') !== 'PENDING');
}

/**
 * Why this finalised month cannot be reopened now; null = it can. The newest later month that is
 * past draft has to be reopened first; payments have to be undone first.
 */
export function reopenBlocker(
  run: RunRef & { lines?: PayrollLine[] | null },
  runs: readonly RunRef[],
): string | null {
  const later = runs
    .filter((r) => r.id !== run.id && r.period > run.period && r.status !== 'DRAFT')
    .sort((a, b) => b.period.localeCompare(a.period))[0];
  if (later) return t('staffMonth.reopenFirst', { month: periodLabel(later.period) });
  if (hasPayments(run.lines ?? [])) return t('staffMonth.reopenUndoFirst');
  return null;
}

export const DEFAULT_REVIEW_DAYS = 3;

/**
 * Where a month that is not finalised stands: attendance still open, in review, or past the
 * review date. A started month keeps the last day it was worked out with (`run.toDate`).
 */
export function cycleNote(
  run: Pick<PayrollRun, 'status' | 'toDate' | 'period'>,
  settings: PayCycleSettings | null,
  today: string,
): { tone: 'info' | 'warning'; text: string } | null {
  if (run.status !== 'DRAFT' || !run.toDate) return null;
  const month = periodLabel(run.period);
  const reviewBy = addDays(run.toDate, settings?.reviewDays ?? DEFAULT_REVIEW_DAYS);
  if (today <= run.toDate)
    return {
      tone: 'info',
      text: t('staffMonth.cycleOpen', { month, day: dayShortText(run.toDate) }),
    };
  if (today <= reviewBy)
    return {
      tone: 'info',
      text: t('staffMonth.cycleReview', { month, day: dayShortText(reviewBy) }),
    };
  return {
    tone: 'warning',
    text: t('staffMonth.cycleOverdue', { month, day: dayShortText(reviewBy) }),
  };
}

/** "Finalised 1 Dec, 10:00 am" / "Worked out 30 Nov, 6:15 pm" / nothing. */
export function runCaption(run: {
  finalisedAt?: string | null;
  calculatedAt?: string | null;
}): string | null {
  if (run.finalisedAt) return t('staffMonth.finalisedAt', { when: dateTimeText(run.finalisedAt) });
  if (run.calculatedAt)
    return t('staffMonth.workedOutAt', { when: dateTimeText(run.calculatedAt) });
  return null;
}

/** What the month screen offers besides its main button, by state and permission. */
export function monthMore(
  run: Pick<PayrollRun, 'status'>,
  gate: StaffGate,
): { register: boolean; email: boolean; reopen: boolean; recalculate: boolean } {
  const final = run.status === 'FINALISED';
  const canRun = gate.can('RUN_PAYROLL');
  return {
    // The register file is made for any state (a draft is marked as one in its summary).
    register: gate.can('VIEW_SALARIES') && !isRunBusy(run.status),
    email: final && canRun,
    reopen: final && canRun,
    recalculate: run.status === 'DRAFT' && canRun,
  };
}

// ---- unmarked days (finalise needs none) ----

/** Every listed day once, oldest first: what "Mark them all Present" sends. */
export function unmarkedDates(unmarked: UnmarkedDays): string[] {
  return [...new Set(unmarked.employees.flatMap((e) => e.dates))].sort();
}

/** `3 Dec, 4 Dec, 9 Dec`; past eight days the rest is counted ("… and 5 more"). */
export function datesLine(dates: readonly string[], show = 8): string {
  const shown = dates.slice(0, show).map((d) => dayShortText(d) || d);
  const text = shown.join(', ');
  const rest = dates.length - shown.length;
  return rest > 0 ? t('staffUnmarked.andMore', { days: text, count: rest }) : text;
}

/** The calendar month (`yyyy-MM`) a person's first unmarked day is in. */
export function firstMonth(dates: readonly string[]): string | undefined {
  return dates[0]?.slice(0, 7);
}
