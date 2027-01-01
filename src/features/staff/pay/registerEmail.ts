/**
 * The salary register on the phone and payslips by email.
 *
 * Register: one row per person from the month the server already sent (net, paid or not, how and
 * when), the server's totals, and a head count of who is paid. The file itself (Excel with a
 * "Bank transfer" sheet, or PDF) is the server's (`HrReportService.salaryRegister`).
 *
 * Email: the server queues one email per chosen person who has an address and names the ones
 * without (`PayslipService.email`, at most 300 lines a call). Nothing here adds money up. Pure.
 */
import type { Employee, PayrollLine } from '../../../api/contracts';
import {
  MAX_EMAIL_LINES,
  type EmailPayslipsResult,
  type SalaryRegisterFormat,
} from '../../../api/staffPayCalls';
import { t } from '../../../i18n';
import { dayShortText } from '../../../lib/dateText';
import { count, rupees } from '../../../lib/money';
import { dotJoin } from '../../../lib/text';
import { methodLabel } from './lineView';

/** `salary-register-2026-11.xlsx`: the server's own name for the file. */
export function registerFileName(period: string, format: SalaryRegisterFormat): string {
  const safe = period.replace(/[^0-9-]+/g, '');
  return `salary-register-${safe || 'month'}.${format}`;
}

/** People paid and people in the month (a head count, not money). */
export function paidCount(lines: readonly PayrollLine[]): { paid: number; of: number } {
  return { paid: lines.filter((l) => l.paymentStatus === 'PAID').length, of: lines.length };
}

/** Two lines: "EMP-004 · Paid days 25", then "Gross ₹ 15,000.00 · Deductions ₹ 1,000.00". */
export function registerLine(line: PayrollLine): string {
  const paidDays = line.dayCounts?.paidDays;
  return [
    dotJoin(
      line.employeeSnapshot?.code,
      paidDays != null
        ? t('staffRegister.paidDays', {
            days: Number.isInteger(paidDays) ? count(paidDays) : String(paidDays),
          })
        : null,
    ),
    dotJoin(
      t('staffRegister.gross', { amount: rupees(line.gross) }),
      line.totalDeductions
        ? t('staffRegister.deductions', { amount: rupees(line.totalDeductions) })
        : null,
    ),
  ]
    .filter(Boolean)
    .join('\n');
}

/** Under the amount: "Paid 9 Dec · UPI", "Not paid", "Being paid". */
export function registerPayment(line: PayrollLine): string {
  if (line.paymentStatus === 'PAID')
    return dotJoin(
      line.paidAt
        ? t('staffRegister.paidOn', { day: dayShortText(line.paidAt) })
        : t('staffSalaries.paid'),
      methodLabel(line.paymentMethod),
    );
  return line.paymentStatus === 'PENDING' ? t('staffSalaries.notPaid') : t('staffSalaries.paying');
}

// ---- payslips by email ----

export interface EmailRow {
  lineId: string;
  name: string;
  code: string | null;
  /** `false` = the person's record has no email; `null` = not known to this login. */
  hasEmail: boolean | null;
}

/**
 * One row per person of the month. Whether they have an email comes from the people list when
 * this login may read it; the server decides again when it sends.
 */
export function emailRows(
  lines: readonly PayrollLine[],
  people: readonly Pick<Employee, 'id' | 'email'>[] | null,
): EmailRow[] {
  const emailOf = people ? new Map(people.map((p) => [p.id, !!p.email?.trim()])) : null;
  return lines.map((l) => ({
    lineId: l.id,
    name: l.employeeSnapshot?.name?.trim() || l.employeeSnapshot?.code || t('common.unnamed'),
    code: l.employeeSnapshot?.code ?? null,
    hasEmail: emailOf ? emailOf.get(l.employeeId) ?? null : null,
  }));
}

/** Ticked at first: everyone, except the people known to have no email. */
export function firstSelection(rows: readonly EmailRow[]): string[] {
  return rows.filter((r) => r.hasEmail !== false).map((r) => r.lineId);
}

/** The chosen ids in list order, cut into calls the server takes (≤ 300 lines each). */
export function emailChunks(
  rows: readonly EmailRow[],
  selected: ReadonlySet<string>,
  size: number = MAX_EMAIL_LINES,
): string[][] {
  const ids = rows.filter((r) => selected.has(r.lineId)).map((r) => r.lineId);
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

/** The answers of several calls as one: emails queued (a count) and everyone left out. */
export function mergeEmailResults(results: readonly EmailPayslipsResult[]): EmailPayslipsResult {
  return {
    queued: results.reduce((n, r) => n + r.queued, 0),
    skippedNoEmail: results.flatMap((r) => r.skippedNoEmail),
  };
}
