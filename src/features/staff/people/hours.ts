/**
 * A person's working hours as the phone shows and changes them: today's hours and where they come
 * from (own hours win over the shift, the shift over the shop's hours: `WorkHours.forDay`), the
 * shift history, the "give a shift" request, and the own hours and own break form with the checks
 * `EmployeeValidator.validateHours` / `validateBreakOverride` make (so a typo shows at once; the
 * server checks the break against the shop's again). Pure.
 */
import type { Employee } from '../../../api/contracts';
import type {
  PeopleSettings,
  ShiftChangeEntry,
  ShiftChangeRequest,
  ShopShift,
} from '../../../api/staffPeopleCalls';
import { t } from '../../../i18n';
import { dayText, timeOfDayText } from '../../../lib/dateText';
import { dotJoin } from '../../../lib/text';
import type { EmployeePatch } from '../employeeForm';
import { minutesOf, normaliseTime } from '../timeInput';

/** `HrSettingsValidator`: an own break is 5 to 180 minutes, its buffer 0 to 60. */
export const BREAK_MIN = 5;
export const BREAK_MAX = 180;
export const BUFFER_MAX = 60;
/** `WorkDates.MAX_HOURS_MINUTES`: hours that end the next morning may be 16 hours long. */
const NIGHT_MAX = 16 * 60;
/** `EmployeeValidator.MAX_SHIFT_CHANGE_EMPLOYEES`. */
export const SHIFT_CHANGE_MAX = 200;

/** "7:00 am to 3:00 pm", with "next morning" when the end is earlier than the start. */
export function hoursText(start: string | null | undefined, end: string | null | undefined) {
  if (!start || !end) return '';
  const from = timeOfDayText(start);
  const to = timeOfDayText(end);
  return (minutesOf(end) ?? 0) < (minutesOf(start) ?? 0)
    ? t('staffPersonShift.rangeNight', { from, to })
    : t('staffPersonShift.range', { from, to });
}

type HoursOf = Pick<Employee, 'hoursSource' | 'shiftToday' | 'workStart' | 'workEnd'>;

/** "Own hours", the shift's name, or "Shop hours": where today's hours come from. */
export function hoursSourceLabel(e: HoursOf): string {
  if (e.hoursSource === 'OWN') return t('staffPersonShift.own');
  if (e.hoursSource === 'SHIFT' && e.shiftToday)
    return e.shiftToday.name ?? t('staffPersonShift.aShift');
  return t('staffPersonShift.shop');
}

/** "Morning · 7:00 am to 3:00 pm": today's hours with their times when they are known. */
export function todayHoursLine(e: HoursOf, settings: PeopleSettings | null): string {
  const label = hoursSourceLabel(e);
  if (e.hoursSource === 'OWN') return dotJoin(label, hoursText(e.workStart, e.workEnd));
  if (e.hoursSource === 'SHIFT' && e.shiftToday) {
    const shift = (settings?.shifts ?? []).find((s) => s.id === e.shiftToday?.id);
    return dotJoin(label, hoursText(shift?.workStart, shift?.workEnd));
  }
  return dotJoin(label, hoursText(settings?.workStart, settings?.workEnd));
}

/** Own hours or an own break: giving a shift clears them (`EmployeeService.hasOwnHours`). */
export function hasOwnHours(
  e: Pick<Employee, 'workStart' | 'workEnd' | 'breakStart' | 'breakMinutes' | 'breakBufferMinutes'>,
): boolean {
  return (
    !!e.workStart ||
    !!e.workEnd ||
    !!e.breakStart ||
    e.breakMinutes != null ||
    e.breakBufferMinutes != null
  );
}

export interface ShiftOption {
  /** '' = the shop's hours. */
  id: string;
  label: string;
  line: string;
}

/** The shop's shifts, then "Shop hours", each with its times. */
export function shiftOptions(settings: PeopleSettings | null): ShiftOption[] {
  const shifts: readonly ShopShift[] = settings?.shifts ?? [];
  return [
    ...shifts.map((s) => ({
      id: s.id,
      label: s.name ?? t('staffPersonShift.aShift'),
      line: hoursText(s.workStart, s.workEnd),
    })),
    {
      id: '',
      label: t('staffPersonShift.shop'),
      line: hoursText(settings?.workStart, settings?.workEnd),
    },
  ];
}

export function shiftChangeBody(
  employeeIds: readonly string[],
  shiftId: string,
  from: string,
): ShiftChangeRequest {
  return { employeeIds: [...employeeIds], shiftId: shiftId || null, from };
}

/** "From 3 Apr 2025: Morning", newest first; a shift deleted since says so. */
export function shiftHistory(changes: readonly ShiftChangeEntry[] | null | undefined): string[] {
  return [...(changes ?? [])].reverse().map((c) =>
    t('staffPersonShift.historyLine', {
      date: dayText(c.from),
      shift: !c.shiftId ? t('staffPersonShift.shop') : c.shiftName ?? t('staffPersonShift.deleted'),
    }),
  );
}

/** The own hours form: the text in each box; empty = not given (the shift's or the shop's). */
export interface OwnHoursValues {
  workStart: string;
  workEnd: string;
  breakStart: string;
  breakMinutes: string;
  breakBufferMinutes: string;
}

export function ownHoursOf(e: Employee): OwnHoursValues {
  return {
    workStart: e.workStart ?? '',
    workEnd: e.workEnd ?? '',
    breakStart: e.breakStart ?? '',
    breakMinutes: e.breakMinutes != null ? String(e.breakMinutes) : '',
    breakBufferMinutes: e.breakBufferMinutes != null ? String(e.breakBufferMinutes) : '',
  };
}

export type OwnHoursProblems = Partial<Record<keyof OwnHoursValues, string>>;

function whole(text: string, min: number, max: number): number | null {
  const typed = text.trim();
  if (!/^\d{1,3}$/.test(typed)) return null;
  const n = Number(typed);
  return n >= min && n <= max ? n : null;
}

export function ownHoursProblems(v: OwnHoursValues): OwnHoursProblems {
  const problems: OwnHoursProblems = {};
  const start = normaliseTime(v.workStart);
  const end = normaliseTime(v.workEnd);
  if (start === null) problems.workStart = t('staffTime.bad');
  if (end === null) problems.workEnd = t('staffTime.bad');
  if (start !== null && end !== null && (start || end)) {
    if (!start) problems.workStart = t('staffPersonShift.bothNeeded');
    else if (!end) problems.workEnd = t('staffPersonShift.bothNeeded');
    else if (start === end) problems.workEnd = t('staffPersonShift.mustDiffer');
    else {
      const from = minutesOf(start) ?? 0;
      const to = minutesOf(end) ?? 0;
      if (to < from && to + 24 * 60 - from > NIGHT_MAX)
        problems.workEnd = t('staffPersonShift.tooLong');
    }
  }
  if (normaliseTime(v.breakStart) === null) problems.breakStart = t('staffTime.bad');
  if (v.breakMinutes.trim() && whole(v.breakMinutes, BREAK_MIN, BREAK_MAX) == null)
    problems.breakMinutes = t('staffPersonShift.breakLengthWrong', {
      min: BREAK_MIN,
      max: BREAK_MAX,
    });
  if (v.breakBufferMinutes.trim() && whole(v.breakBufferMinutes, 0, BUFFER_MAX) == null)
    problems.breakBufferMinutes = t('staffPersonShift.bufferWrong', { max: BUFFER_MAX });
  return problems;
}

/** The five fields of the record this form owns; an empty box clears the field. Call after the checks. */
export function ownHoursPatch(v: OwnHoursValues): EmployeePatch {
  const number = (text: string) => (text.trim() ? Number(text.trim()) : null);
  return {
    workStart: normaliseTime(v.workStart) || null,
    workEnd: normaliseTime(v.workEnd) || null,
    breakStart: normaliseTime(v.breakStart) || null,
    breakMinutes: number(v.breakMinutes),
    breakBufferMinutes: number(v.breakBufferMinutes),
  };
}

/** "Starts 1:00 pm · 30 min · 5 min buffer", or "Shop's break" when nothing is set. */
export function ownBreakSummary(v: OwnHoursValues): string {
  const start = normaliseTime(v.breakStart);
  const parts = [
    start ? t('staffPersonShift.breakStarts', { time: timeOfDayText(start) }) : null,
    v.breakMinutes.trim() ? t('staffPersonShift.minutes', { n: v.breakMinutes.trim() }) : null,
    v.breakBufferMinutes.trim()
      ? t('staffPersonShift.bufferMinutes', { n: v.breakBufferMinutes.trim() })
      : null,
  ].filter((p): p is string => Boolean(p));
  return parts.length ? dotJoin(...parts) : t('staffPersonShift.shopBreak');
}
