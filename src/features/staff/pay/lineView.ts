/**
 * How one person's salary line reads on the phone: the days the server counted, the pay it was
 * worked out from, what the employer pays on top, and how it was paid. Every figure is the
 * server's (`PayrollLineResponse`); nothing here adds money up. Also the one place that reads
 * the line and month fields the wave 5 types left out (`staffPayCalls.ts`). Pure.
 */
import type { HrPaymentMethod, PayrollLine, PayrollRun } from '../../../api/contracts';
import type { PayLineDetail, PayLineExtras, PayRunDetail } from '../../../api/staffPayCalls';
import { t, type StringId } from '../../../i18n';
import { dayShortText, dayText } from '../../../lib/dateText';
import { count, rupees } from '../../../lib/money';

/** The same line, with the fields `PayrollLineResponse` carries beyond the wave 5 type. */
export function lineDetail(line: PayrollLine): PayLineDetail {
  return line;
}

/** The same month, with `calculatedAt` and the reopen history. */
export function runDetail(run: PayrollRun): PayRunDetail {
  return run;
}

function extras(line: PayrollLine): PayLineExtras {
  return line as PayLineExtras;
}

export function methodLabel(method: HrPaymentMethod | null | undefined): string {
  switch (method) {
    case 'UPI':
      return t('staffLine.upi');
    case 'BANK':
      return t('staffLine.bank');
    case 'CASH':
      return t('staffLine.cash');
    default:
      return '';
  }
}

/** "₹ 15,000.00 a month" / "a day" / "a year", from the pay frozen on the line. */
export function payRateText(line: PayrollLine): string | null {
  const snap = extras(line).employeeSnapshot;
  if (snap?.rateAmount == null) return null;
  const amount = rupees(snap.rateAmount);
  switch (snap.payType) {
    case 'DAILY':
      return t('staffLine.rateDay', { amount });
    case 'ANNUAL':
      return t('staffLine.rateYear', { amount });
    default:
      return t('staffLine.rateMonth', { amount });
  }
}

/** "Joined 3 Oct" / "Left 20 Oct", only when that happened inside the salary month. */
export function employmentNotes(line: PayrollLine): string[] {
  const snap = extras(line).employeeSnapshot;
  const inside = (d: string | null | undefined): d is string =>
    !!d && d >= line.fromDate && d <= line.toDate;
  const out: string[] = [];
  if (inside(snap?.joinDate)) out.push(t('staffLine.joined', { day: dayShortText(snap.joinDate) }));
  if (inside(snap?.exitDate)) out.push(t('staffLine.left', { day: dayShortText(snap.exitDate) }));
  return out;
}

export interface FigureRow {
  key: string;
  label: string;
  value: string;
}

/** 1 → "1", 27.5 → "27.5". */
function days(n: number): string {
  return Number.isInteger(n) ? count(n) : String(Math.round(n * 100) / 100);
}

/** `130` → "2 h 10 min", `120` → "2 h", `45` → "45 min". */
export function minutesText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return t('staffLine.minutes', { minutes: m });
  return m === 0
    ? t('staffLine.hours', { hours: h })
    : t('staffLine.hoursMinutes', { hours: h, minutes: m });
}

/** Day counts listed even at 0: they say what the pay was divided by and paid for. */
const ALWAYS: ReadonlySet<string> = new Set(['employedDays', 'present', 'paidDays', 'basisDays']);

/**
 * The day counts the server sent, in the order an owner reads them (the web drawer's order). A
 * count the server left out, or one that is 0 and explains nothing, is not listed.
 */
export function dayRows(line: PayrollLine): FigureRow[] {
  const d = line.dayCounts;
  const x = extras(line).dayCounts;
  const detail = lineDetail(line);
  const rows: Array<[string, StringId, number | null | undefined]> = [
    ['employedDays', 'staffLine.dayEmployed', x?.employedDays],
    ['present', 'staffLine.dayPresent', d?.present],
    ['halfDays', 'staffLine.dayHalf', d?.halfDays],
    ['paidLeave', 'staffLine.dayPaidLeave', d?.paidLeave],
    ['unpaidLeave', 'staffLine.dayUnpaidLeave', d?.unpaidLeave],
    ['absent', 'staffLine.dayAbsent', d?.absent],
    ['weekOff', 'staffLine.dayWeekOff', d?.weekOff],
    ['holiday', 'staffLine.dayHoliday', d?.holiday],
    ['offDayWorked', 'staffLine.dayOffWorked', x?.offDayWorked],
    ['unmarked', 'staffLine.dayUnmarked', x?.unmarked],
    ['paidDays', 'staffLine.dayPaid', d?.paidDays],
    ['basisDays', 'staffLine.dayBasis', x?.basisDays],
  ];
  const out: FigureRow[] = rows
    .filter(
      (r): r is [string, StringId, number] => r[2] != null && (r[2] !== 0 || ALWAYS.has(r[0])),
    )
    .map(([key, id, value]) => ({ key, label: t(id), value: days(value) }));
  if (detail.overtimeMinutes)
    out.push({
      key: 'overtime',
      label: t('staffLine.overtime'),
      value: minutesText(detail.overtimeMinutes),
    });
  return out;
}

/** The employer's PF and ESI on the line (paid on top of the pay); empty when there is none. */
export function employerRows(line: PayrollLine): FigureRow[] {
  const s = lineDetail(line).statutory;
  if (!s) return [];
  const rows: Array<[string, StringId, number | null]> = [
    ['pfPension', 'staffLine.employerPension', s.pfEmployerPension],
    ['pfFund', 'staffLine.employerFund', s.pfEmployerFund],
    ['esi', 'staffLine.employerEsi', s.esiEmployer],
  ];
  return rows
    .filter((r): r is [string, StringId, number] => !!r[2])
    .map(([key, id, value]) => ({ key, label: t(id), value: rupees(value) }));
}

/** "PF worked out on ₹ 15,000.00; ESI on ₹ 15,000.00." under the employer's rows. */
export function statutoryBasis(line: PayrollLine): string | null {
  const s = lineDetail(line).statutory;
  if (!s?.pfWages) return null;
  return s.esiWages
    ? t('staffLine.basisBoth', { pf: rupees(s.pfWages), esi: rupees(s.esiWages) })
    : t('staffLine.basisPf', { pf: rupees(s.pfWages) });
}

/** How a paid line was paid: the date, the method and the reference the payer typed. */
export function paymentRows(line: PayrollLine): FigureRow[] {
  if (line.paymentStatus !== 'PAID') return [];
  const rows: FigureRow[] = [];
  if (line.paidAt)
    rows.push({ key: 'date', label: t('staffLine.payDate'), value: dayText(line.paidAt) });
  if (line.paymentMethod)
    rows.push({
      key: 'method',
      label: t('staffLine.method'),
      value: methodLabel(line.paymentMethod),
    });
  if (line.paymentReference?.trim())
    rows.push({
      key: 'reference',
      label: t('staffLine.referenceLabel'),
      value: line.paymentReference.trim(),
    });
  return rows;
}

/** The rows between the deductions and the net: before rounding, rounding (when there is any). */
export function roundingRows(line: PayrollLine): FigureRow[] {
  const detail = lineDetail(line);
  if (!line.rounding || detail.netBeforeRounding == null) return [];
  return [
    {
      key: 'before',
      label: t('staffLine.beforeRounding'),
      value: rupees(detail.netBeforeRounding),
    },
    { key: 'rounding', label: t('staffLine.rounding'), value: rupees(line.rounding) },
  ];
}
