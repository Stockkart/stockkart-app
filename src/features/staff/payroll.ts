/**
 * Salaries: how a month and its people read, and which action each may take. Every amount is the
 * server's (`run.totals`, `line.net`, the `earnings` and `deductions` items); nothing here adds money
 * up. Pure.
 */
import type {
  Advance,
  PayrollLine,
  PayrollRun,
  PayrollRunStatus,
  SalaryPaymentStatus,
} from '../../api/contracts';
import { t } from '../../i18n';
import { dayText } from '../../lib/dateText';
import { NBSP } from '../../lib/text';
import type { StaffGate } from './staffAccess';

/**
 * `2026-11` → `Nov 2026`, through the shared date helper (so the month names and the no-break
 * space are the app's). The salary month is named after the month it ends in.
 */
export function periodLabel(period: string): string {
  if (!/^\d{4}-\d{2}$/.test(period)) return period;
  const day = dayText(`${period}-01`);
  const cut = day.indexOf(NBSP);
  return day && cut > 0 ? day.slice(cut + 1) : period;
}

/** `period` moved by `n` months. */
export function addPeriod(period: string, n: number): string {
  const [y, m] = period.split('-').map(Number);
  const index = y * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** How far back "Start a month" reaches: the current salary month and the eleven before it. */
export const START_MONTHS = 12;

/**
 * The months that can be started: the current salary month (`settings.currentSalaryPeriod`) and
 * the eleven before it, newest first, without the ones that already have a run. The server takes
 * any month that is not in the future; a year back is what a phone list can hold.
 */
export function startablePeriods(current: string | null, runs: readonly PayrollRun[]): string[] {
  if (!current) return [];
  const have = new Set(runs.map((r) => r.period));
  return Array.from({ length: START_MONTHS }, (_, n) => addPeriod(current, -n)).filter(
    (p) => !have.has(p),
  );
}

export function runStatusLabel(status: PayrollRunStatus): string {
  switch (status) {
    case 'DRAFT':
      return t('staffSalaries.draft');
    case 'FINALISED':
      return t('staffSalaries.finalised');
    default:
      return t('staffSalaries.busy');
  }
}

export function paymentLabel(status: SalaryPaymentStatus): string {
  switch (status) {
    case 'PAID':
      return t('staffSalaries.paid');
    case 'PENDING':
      return t('staffSalaries.notPaid');
    default:
      return t('staffSalaries.paying');
  }
}

export type LineFilter = 'ALL' | 'UNPAID' | 'PAID';

export function lineMatches(line: PayrollLine, filter: LineFilter): boolean {
  if (filter === 'ALL') return true;
  return filter === 'PAID' ? line.paymentStatus === 'PAID' : line.paymentStatus !== 'PAID';
}

/** People per chip (a head count, not money). */
export function lineCounts(lines: readonly PayrollLine[]): Record<LineFilter, number> {
  return {
    ALL: lines.length,
    UNPAID: lines.filter((l) => lineMatches(l, 'UNPAID')).length,
    PAID: lines.filter((l) => lineMatches(l, 'PAID')).length,
  };
}

export function lineName(line: PayrollLine): string {
  return line.employeeSnapshot?.name?.trim() || line.employeeSnapshot?.code || t('common.unnamed');
}

/** What a person's salary screen offers. */
export function lineActions(
  run: PayrollRun,
  line: PayrollLine,
  gate: StaffGate,
): { pay: boolean; undo: boolean; payslip: boolean } {
  const final = run.status === 'FINALISED';
  return {
    pay: final && line.paymentStatus === 'PENDING' && gate.can('RECORD_PAYMENTS'),
    undo: final && line.paymentStatus === 'PAID' && gate.can('RECORD_PAYMENTS'),
    payslip: final && gate.can('VIEW_SALARIES'),
  };
}

/** The month's main action: finalise a draft (RUN_PAYROLL), else none on the phone. */
export function monthAction(run: PayrollRun, gate: StaffGate): 'finalise' | null {
  return run.status === 'DRAFT' && gate.can('RUN_PAYROLL') ? 'finalise' : null;
}

/** `payslip-EMP-004-2026-11.pdf`: the server's file name header does not parse reliably. */
export function payslipFileName(code: string | null | undefined, period: string): string {
  const safe = `${code ?? ''}-${period}`
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `payslip-${safe || 'salary'}.pdf`;
}

/** The pay sheet's earliest date: the run's first day (the server's rule), not the 1st. */
export function payDateRange(run: PayrollRun, today: string): { min: string; max: string } {
  return { min: run.fromDate, max: today };
}

/** Advances still owed first, newest first within each (Team app's `advanceOrder`). */
export function advanceOrder(items: readonly Advance[]): Advance[] {
  const owed = (a: Advance) => a.status === 'ACTIVE' && a.outstanding > 0;
  const byDate = (a: Advance, b: Advance) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  return [...items.filter(owed).sort(byDate), ...items.filter((a) => !owed(a)).sort(byDate)];
}
