/**
 * Holidays typed or pasted as a list, one per line (a list pasted as one line may separate them
 * with `;`), the phone's stand-in for the desktop's Excel import: `26 Jan Republic Day`, `26 January 2027, Republic Day`, `Jan 26 Republic Day`,
 * `2027-01-26 Republic Day`, `26/01/2027 Republic Day`. A line without a year takes the year the
 * Holidays screen shows. Each line becomes a row that is new, already a holiday, or has a problem
 * said in plain words; only new rows are sent (`POST /hr/holidays/bulk`, at most 200, each date
 * once, years 2000–2100, names up to 100 characters: `HolidayImportService.bulkCreate`,
 * `HolidayValidator`). Pure.
 */
import type { SaveHolidayRequest } from '../../../api/contracts';
import { t } from '../../../i18n';

export const MAX_HOLIDAY_ROWS = 200;
export const MAX_HOLIDAY_NAME = 100;

export type PastedStatus = 'NEW' | 'EXISTS' | 'PROBLEM';

export interface PastedHoliday {
  /** The line's number in the box, from 1 (empty lines are counted but give no row). */
  line: number;
  /** The line as typed. */
  text: string;
  /** `yyyy-MM-dd`; null when the date could not be read. */
  date: string | null;
  name: string;
  status: PastedStatus;
  /** Why the line is not added; only for PROBLEM. */
  problem?: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_WORD =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|' +
  'sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const REST = '(?:[\\s,:\\-–—]+(.*))?$';

const ISO = new RegExp(`^(\\d{4})-(\\d{1,2})-(\\d{1,2})${REST}`);
const NUMERIC = new RegExp(`^(\\d{1,2})[/.\\-](\\d{1,2})(?:[/.\\-](\\d{4}))?${REST}`);
const DAY_MONTH = new RegExp(
  `^(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-]*${MONTH_WORD}\\.?,?(?:\\s+(\\d{4}))?${REST}`,
  'i',
);
const MONTH_DAY = new RegExp(
  `^${MONTH_WORD}\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?,?(?:\\s+(\\d{4}))?${REST}`,
  'i',
);

const pad = (n: number) => String(n).padStart(2, '0');

/** A real calendar day as `yyyy-MM-dd`, or null (31 Feb, month 13). */
function dayOf(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= last ? `${year}-${pad(month)}-${pad(day)}` : null;
}

const monthOf = (word: string) => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;

/** The date and the rest of one line; `date` null when no date starts the line. */
export function readHolidayLine(
  line: string,
  defaultYear: number,
): { date: string | null; year: number | null; name: string } {
  const clean = line.trim();
  let m = ISO.exec(clean);
  if (m) {
    const year = Number(m[1]);
    return { date: dayOf(year, Number(m[2]), Number(m[3])), year, name: (m[4] ?? '').trim() };
  }
  m = DAY_MONTH.exec(clean);
  if (m) {
    const year = m[3] ? Number(m[3]) : defaultYear;
    return { date: dayOf(year, monthOf(m[2]), Number(m[1])), year, name: (m[4] ?? '').trim() };
  }
  m = MONTH_DAY.exec(clean);
  if (m) {
    const year = m[3] ? Number(m[3]) : defaultYear;
    return { date: dayOf(year, monthOf(m[1]), Number(m[2])), year, name: (m[4] ?? '').trim() };
  }
  m = NUMERIC.exec(clean);
  if (m) {
    // Day first, the way dates are written in India.
    const year = m[3] ? Number(m[3]) : defaultYear;
    return { date: dayOf(year, Number(m[2]), Number(m[1])), year, name: (m[4] ?? '').trim() };
  }
  return { date: null, year: null, name: clean };
}

/**
 * Every non-empty line as a row, in the order typed. `existing` are the dates that are holidays
 * already (they would be skipped by the server; shown as "Already a holiday").
 */
export function parseHolidays(
  pasted: string,
  defaultYear: number,
  existing: ReadonlySet<string>,
): PastedHoliday[] {
  const rows: PastedHoliday[] = [];
  const seen = new Set<string>();
  pasted.split(/\r?\n|;/).forEach((raw, index) => {
    if (!raw.trim()) return;
    const { date, year, name } = readHolidayLine(raw, defaultYear);
    const row: PastedHoliday = { line: index + 1, text: raw.trim(), date, name, status: 'NEW' };
    const problem = (message: string) => {
      row.status = 'PROBLEM';
      row.problem = message;
    };
    if (!date) problem(t('staffHolidays.pasteNoDate'));
    else if (year !== null && (year < 2000 || year > 2100)) problem(t('staffHolidays.pasteYear'));
    else if (!name) problem(t('staffHolidays.pasteNoName'));
    else if (name.length > MAX_HOLIDAY_NAME)
      problem(t('staffHolidays.pasteLongName', { max: MAX_HOLIDAY_NAME }));
    else if (seen.has(date)) problem(t('staffHolidays.pasteTwice'));
    else if (existing.has(date)) row.status = 'EXISTS';
    if (date && row.status !== 'PROBLEM') seen.add(date);
    rows.push(row);
  });
  return rows;
}

/** The rows to send: the new ones, in date order. */
export function holidaysToAdd(rows: readonly PastedHoliday[]): SaveHolidayRequest[] {
  return rows
    .filter((r) => r.status === 'NEW' && r.date)
    .map((r) => ({ date: r.date as string, name: r.name }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** How many rows of each kind, for the line above the list. */
export function pasteCounts(rows: readonly PastedHoliday[]): Record<PastedStatus, number> {
  const counts: Record<PastedStatus, number> = { NEW: 0, EXISTS: 0, PROBLEM: 0 };
  for (const r of rows) counts[r.status] += 1;
  return counts;
}
