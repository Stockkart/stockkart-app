/**
 * The month register on a phone: months as `yyyy-MM`, one line per person from the server's month
 * totals, the filter chips, one person's month as calendar weeks with a mark per day (a letter
 * and a word next to every colour), and what the "mark the days not marked" action sends. The
 * server counts the days and the hours; nothing here adds them up. Pure.
 */
import type { DayStatus } from '../../../api/contracts';
import type {
  MonthCell,
  MonthRow,
  MonthTotals,
  RederiveResult,
} from '../../../api/staffAttendanceCalls';
import { addMonths, monthGrid } from '../../../components/calendarGrid';
import { t, tn, type StringId } from '../../../i18n';
import { dayShortText } from '../../../lib/dateText';
import { count } from '../../../lib/money';
import { dotJoin, NBSP } from '../../../lib/text';
import { workedText } from '../today';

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

const WEEKDAYS: readonly StringId[] = [
  'staffAttReg.sun',
  'staffAttReg.mon',
  'staffAttReg.tue',
  'staffAttReg.wed',
  'staffAttReg.thu',
  'staffAttReg.fri',
  'staffAttReg.sat',
];

/** `true` for a `yyyy-MM` month. */
export function isMonth(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** "Dec 2026" for `2026-12`; empty when it is not a month. */
export function monthText(month: string): string {
  if (!isMonth(month)) return '';
  return `${t(MONTHS[Number(month.slice(5, 7)) - 1])}${NBSP}${month.slice(0, 4)}`;
}

/** The month a route asks for, never after the current one; the current one by default. */
export function startMonth(asked: string | null | undefined, current: string): string {
  return isMonth(asked) && asked <= current ? asked : current;
}

/** The current month and the `count - 1` before it, newest first: the month sheet's list. */
export function recentMonths(current: string, months = 12): string[] {
  return Array.from({ length: months }, (_, i) => addMonths(current, -i));
}

/** "Thu 3 Dec" for a day: the weekday in three letters, then the short date. */
export function weekdayDayText(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${t(WEEKDAYS[weekday])}${NBSP}${dayShortText(date)}`;
}

export type RegisterFilter = 'ALL' | 'UNMARKED' | 'LATE' | 'ABSENT' | 'LEAVE' | 'HAND' | 'APP';

/** The chips after All, in the order shown. */
export const REGISTER_FILTERS = ['UNMARKED', 'LATE', 'ABSENT', 'LEAVE', 'HAND', 'APP'] as const;

/** A future day nobody marked: drawn blank, opens nothing (the server's `future` flag). */
export function isBlankFuture(cell: MonthCell): boolean {
  return cell.future === true && cell.status === 'UNMARKED';
}

/**
 * Where a month cell's mark came from. The month register leaves MANUAL out, so a stored
 * Present / Absent / Half day with no source is a hand mark (the web's `hasHandMark`).
 */
export function cellSource(cell: MonthCell): 'HAND' | 'APP' | null {
  if (cell.markSource === 'BULK_PRESENT' || cell.markSource === 'MANUAL') return 'HAND';
  if (cell.markSource != null) return 'APP';
  return cell.status === 'PRESENT' || cell.status === 'ABSENT' || cell.status === 'HALF_DAY'
    ? 'HAND'
    : null;
}

/** A person stays listed when the server's totals (or one of their days) fit the chip. */
export function rowMatches(row: MonthRow, filter: RegisterFilter): boolean {
  const totals = row.totals;
  switch (filter) {
    case 'ALL':
      return true;
    case 'UNMARKED':
      return totals.unmarked > 0;
    case 'LATE':
      return totals.lateDays > 0 || totals.lateFromBreakDays > 0;
    case 'ABSENT':
      return totals.absent > 0;
    case 'LEAVE':
      return totals.leave > 0;
    case 'HAND':
    case 'APP':
      return row.cells.some((cell) => !cell.future && cellSource(cell) === filter);
  }
}

/** People per chip (counting rows, not days). */
export function registerCounts(rows: readonly MonthRow[]): Record<RegisterFilter, number> {
  const counts: Record<RegisterFilter, number> = {
    ALL: rows.length,
    UNMARKED: 0,
    LATE: 0,
    ABSENT: 0,
    LEAVE: 0,
    HAND: 0,
    APP: 0,
  };
  for (const row of rows) {
    for (const f of REGISTER_FILTERS) {
      if (rowMatches(row, f)) counts[f] += 1;
    }
  }
  return counts;
}

/** "176 h 20 m" as the server sends the month's minutes; "0 h" for none. */
export function hoursText(minutes: number | null | undefined): string {
  return workedText(minutes) ?? t('staffToday.hours', { h: 0 });
}

/**
 * A person's month in two short lines from the server's totals: the days first, then what needs
 * a look and the hours (empty when there is neither). A count of zero is left out, except Present.
 */
export function totalsLines(totals: MonthTotals): { days: string; rest: string } {
  const part = (id: StringId, n: number) => (n > 0 ? t(id, { count: count(n) }) : null);
  return {
    days: dotJoin(
      t('staffAttReg.present', { count: count(totals.present) }),
      part('staffAttReg.halfDays', totals.halfDays),
      part('staffAttReg.leave', totals.leave),
      part('staffAttReg.absent', totals.absent),
    ),
    rest: dotJoin(
      part('staffAttReg.unmarked', totals.unmarked),
      part('staffAttReg.late', totals.lateDays),
      part('staffAttReg.lateFromBreak', totals.lateFromBreakDays),
      workedText(totals.workedMinutes),
    ),
  };
}

export interface MonthStat {
  key: string;
  label: string;
  value: string;
}

/** The month's summary tiles for one person: every count the server sends, in reading order. */
export function monthStats(totals: MonthTotals): MonthStat[] {
  const stats: MonthStat[] = [
    { key: 'present', label: t('staffToday.present'), value: count(totals.present) },
    { key: 'halfDays', label: t('staffAttMonth.halfDays'), value: count(totals.halfDays) },
    { key: 'leave', label: t('staffAttMonth.leave'), value: count(totals.leave) },
    { key: 'absent', label: t('staffToday.absent'), value: count(totals.absent) },
    { key: 'unmarked', label: t('staffToday.notMarked'), value: count(totals.unmarked) },
    { key: 'late', label: t('staffToday.late'), value: count(totals.lateDays) },
    { key: 'weekOff', label: t('staffToday.weekOff'), value: count(totals.weekOff) },
    { key: 'holiday', label: t('staffAttMonth.holidays'), value: count(totals.holiday) },
    { key: 'hours', label: t('staffAttMonth.hours'), value: hoursText(totals.workedMinutes) },
  ];
  if (totals.lateFromBreakDays > 0) {
    stats.push({
      key: 'lateFromBreak',
      label: t('staffAttFlag.lateFromBreak'),
      value: count(totals.lateFromBreakDays),
    });
  }
  if (totals.overtimeMinutes > 0) {
    stats.push({
      key: 'overtime',
      label: t('staffAttMonth.overtime'),
      value: hoursText(totals.overtimeMinutes),
    });
  }
  return stats;
}

export type MarkTone =
  | 'present'
  | 'absent'
  | 'half'
  | 'leave'
  | 'holiday'
  | 'weekOff'
  | 'unmarked'
  | 'blank';

export interface DayMark {
  /** The colour family; the letter and the word say the same thing without colour. */
  tone: MarkTone;
  /** One or two characters drawn on the day: P, A, ½, L, H, W, ?. Empty for a blank day. */
  letter: string;
  word: string;
  /** Late, or late from break: drawn as "!" after the letter. */
  late: boolean;
}

const STATUS_MARK: Record<DayStatus, { tone: MarkTone; letter: StringId | null; word: StringId }> =
  {
    PRESENT: { tone: 'present', letter: 'staffAttMark.present', word: 'staffToday.present' },
    ABSENT: { tone: 'absent', letter: 'staffAttMark.absent', word: 'staffToday.absent' },
    HALF_DAY: { tone: 'half', letter: 'staffAttMark.half', word: 'staffToday.halfDay' },
    LEAVE: { tone: 'leave', letter: 'staffAttMark.leave', word: 'staffToday.onLeave' },
    HOLIDAY: { tone: 'holiday', letter: 'staffAttMark.holiday', word: 'staffToday.holiday' },
    WEEK_OFF: { tone: 'weekOff', letter: 'staffAttMark.weekOff', word: 'staffToday.weekOff' },
    UNMARKED: { tone: 'unmarked', letter: 'staffAttMark.unmarked', word: 'staffToday.notMarked' },
    NOT_EMPLOYED: { tone: 'blank', letter: null, word: 'staffToday.notEmployed' },
  };

/** The legend under the calendar, in the order a register is read. */
export const LEGEND: readonly DayStatus[] = [
  'PRESENT',
  'HALF_DAY',
  'LEAVE',
  'ABSENT',
  'WEEK_OFF',
  'HOLIDAY',
  'UNMARKED',
];

/** The mark of a status alone (the legend). */
export function statusMark(status: DayStatus): DayMark {
  const mark = STATUS_MARK[status];
  return {
    tone: mark.tone,
    letter: mark.letter ? t(mark.letter) : '',
    word: t(mark.word),
    late: false,
  };
}

/** The mark a month cell draws. */
export function cellMark(cell: MonthCell): DayMark {
  if (isBlankFuture(cell)) {
    return { tone: 'blank', letter: '', word: t('staffAttMonth.notYet'), late: false };
  }
  const mark = statusMark(cell.status);
  return {
    ...mark,
    word: cell.halfDayLeave ? t('staffToday.halfDayLeave') : mark.word,
    letter: cell.halfDayLeave ? t('staffAttMark.halfLeave') : mark.letter,
    late: cell.late === true || cell.lateFromBreak === true,
  };
}

/** A day can be opened: it has come (or is a future holiday or leave) and the person worked here. */
export function canOpenCell(cell: MonthCell): boolean {
  return !isBlankFuture(cell) && cell.status !== 'NOT_EMPLOYED';
}

/** What TalkBack reads for a day: "Thu 3 Dec. Present, late, no check-out, 8 h 15 m". */
export function cellSpoken(date: string, cell: MonthCell): string {
  const mark = cellMark(cell);
  const parts = [
    mark.word,
    cell.late ? t('staffToday.late') : null,
    cell.lateFromBreak ? t('staffAttFlag.lateFromBreak') : null,
    cell.awayFromShop ? t('staffAttFlag.away') : null,
    cell.missingCheckOut ? t('staffToday.noCheckOut') : null,
    workedText(cell.workedMinutes),
  ].filter(Boolean);
  return t('staffAttMonth.daySpoken', { day: weekdayDayText(date), what: parts.join(', ') });
}

export interface CalendarDay {
  date: string;
  /** Day of the month, 1 to 31. */
  day: number;
  /** null when the server sent no cell for the date. */
  cell: MonthCell | null;
}

/** The month as weeks of seven (Monday first), each day with the person's cell. */
export function calendarWeeks(
  month: string,
  dates: readonly string[],
  cells: readonly MonthCell[],
): (CalendarDay | null)[][] {
  const byDate = new Map(dates.map((date, i) => [date, cells[i] ?? null]));
  return monthGrid(month).map((week) =>
    week.map((date) =>
      date ? { date, day: Number(date.slice(8, 10)), cell: byDate.get(date) ?? null } : null,
    ),
  );
}

/** The days up to today that nobody marked, for these people: oldest first, each once. */
export function unmarkedDates(dates: readonly string[], rows: readonly MonthRow[]): string[] {
  return dates.filter((_, i) =>
    rows.some((row) => {
      const cell = row.cells[i];
      return !!cell && cell.status === 'UNMARKED' && !cell.future;
    }),
  );
}

/**
 * What "mark the days not marked as Present" sends for a month: the dates with a day not marked
 * (at most a month, under the server's 31) and the people who have one. null when there is none.
 */
export function markUnmarkedBody(
  dates: readonly string[],
  rows: readonly MonthRow[],
): { dates: string[]; employeeIds: string[] } | null {
  const withUnmarked = rows.filter((row) =>
    row.cells.some((cell) => cell.status === 'UNMARKED' && !cell.future),
  );
  const days = unmarkedDates(dates, withUnmarked);
  if (days.length === 0) return null;
  return { dates: days, employeeIds: withUnmarked.map((row) => row.employeeId) };
}

/** The bulk mark needs a reason when anyone it would mark uses the Attendance app. */
export function bulkNeedsReason(dates: readonly string[], rows: readonly MonthRow[]): boolean {
  return rows.some(
    (row) =>
      row.markReasonRequired &&
      row.cells.some((cell, i) => !!dates[i] && cell.status === 'UNMARKED' && !cell.future),
  );
}

/** What "Work out the days again" did, in the server's numbers. */
export function rederiveText(result: RederiveResult): string {
  return [
    result.updated === 0
      ? t('staffAttReg.rederiveNone')
      : tn('staffAttReg.rederiveUpdated', result.updated),
    result.handMarked > 0 ? tn('staffAttReg.rederiveHand', result.handMarked) : null,
    result.skipped > 0 ? tn('staffAttReg.rederiveSkipped', result.skipped) : null,
  ]
    .filter(Boolean)
    .join(' ');
}

/** `attendance-2026-12.xlsx`: the server's own file name for the month export. */
export function registerFileName(month: string): string {
  return `attendance-${month}.xlsx`;
}
