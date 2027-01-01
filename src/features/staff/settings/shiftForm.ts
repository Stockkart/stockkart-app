/**
 * A shift (named hours such as "Morning 7:00 am to 3:00 pm") as the guided form builds it, step
 * by step: name, hours, break, late rule, review. The rules are the server's
 * (`HrSettingsValidator.validateShifts`): 1–30 characters and no two shifts with one name, a start
 * and an end that differ and are at most 16 hours apart (an end earlier than the start is the next
 * morning), grace 0–120, and a break that fits inside the shift. A part left empty uses the
 * shop's value. Shifts are saved as one list with the HR settings: a shift left out of the list
 * is removed. Pure.
 */
import type { HrSettingsDoc, ShiftRow, WorkShift } from '../../../api/staffSettingsCalls';
import { t, tn } from '../../../i18n';
import { timeOfDayText } from '../../../lib/dateText';
import { dotJoin, nb } from '../../../lib/text';
import { minutesOf, normaliseTime } from '../timeInput';
import {
  breakText,
  hoursText,
  MAX_BREAK_BUFFER_MINUTES,
  MAX_BREAK_MINUTES,
  MIN_BREAK_MINUTES,
  wholeIn,
  type Problems,
} from './settingsRules';

export const MAX_SHIFTS = 20;
export const MAX_SHIFT_NAME = 30;
export const MAX_SHIFT_GRACE = 120;
const MAX_SHIFT_MINUTES = 16 * 60;
const DAY = 24 * 60;

export const SHIFT_STEPS = ['name', 'hours', 'break', 'late', 'review'] as const;
export type ShiftStep = (typeof SHIFT_STEPS)[number];

export interface ShiftDraft {
  id: string | null;
  name: string;
  workStart: string;
  workEnd: string;
  /** false = the shop's break, whatever it is; true = the parts typed below (empty = the shop's). */
  ownBreak: boolean;
  breakStart: string;
  breakMinutes: string;
  breakBuffer: string;
  /** Empty = the shop's grace. */
  grace: string;
}

export type ShiftField =
  | 'name'
  | 'workStart'
  | 'workEnd'
  | 'breakStart'
  | 'breakMinutes'
  | 'breakBuffer'
  | 'grace';

const text = (n: number | null | undefined): string => (n == null ? '' : String(n));

export const EMPTY_SHIFT: ShiftDraft = {
  id: null,
  name: '',
  workStart: '',
  workEnd: '',
  ownBreak: false,
  breakStart: '',
  breakMinutes: '',
  breakBuffer: '',
  grace: '',
};

export function shiftDraftOf(s: ShiftRow): ShiftDraft {
  return {
    id: s.id,
    name: s.name,
    workStart: s.workStart,
    workEnd: s.workEnd,
    ownBreak: s.breakStart != null || s.breakMinutes != null || s.breakBufferMinutes != null,
    breakStart: s.breakStart ?? '',
    breakMinutes: text(s.breakMinutes),
    breakBuffer: text(s.breakBufferMinutes),
    grace: text(s.graceMinutes),
  };
}

/** Minutes from start to end, into the next morning when the end is earlier. */
export function shiftLength(start: string, end: string): number {
  const length = (minutesOf(end) ?? 0) - (minutesOf(start) ?? 0);
  return length < 0 ? length + DAY : length;
}

/** The break `[from, from + minutes]` lies inside the shift (also across midnight). */
export function breakInside(from: string, minutes: number, start: string, end: string): boolean {
  const s = minutesOf(start) ?? 0;
  let e = minutesOf(end) ?? 0;
  let b = minutesOf(from) ?? 0;
  if (e < s) {
    e += DAY;
    if (b < s) b += DAY;
  }
  return b >= s && b + minutes <= e;
}

/** What is wrong on one step; empty = the step may be left. `review` checks nothing new. */
export function shiftStepProblems(
  step: ShiftStep,
  d: ShiftDraft,
  others: readonly ShiftRow[],
  shop: HrSettingsDoc,
): Problems<ShiftField> {
  const out: Problems<ShiftField> = {};
  if (step === 'name') {
    const name = d.name.trim();
    if (!name) out.name = t('staffShift.nameNeeded');
    else if (name.length > MAX_SHIFT_NAME)
      out.name = t('staffShift.nameLong', { max: MAX_SHIFT_NAME });
    else if (
      others.some((o) => o.id !== d.id && o.name.trim().toLowerCase() === name.toLowerCase())
    )
      out.name = t('staffShift.nameTaken', { name });
  }
  if (step === 'hours') {
    const start = normaliseTime(d.workStart);
    const end = normaliseTime(d.workEnd);
    if (!start) out.workStart = t('staffTime.bad');
    if (!end) out.workEnd = t('staffTime.bad');
    else if (start && start === end) out.workEnd = t('staffShift.sameTimes');
    else if (start && shiftLength(start, end) > MAX_SHIFT_MINUTES)
      out.workEnd = t('staffShift.tooLong');
  }
  if (step === 'break' && d.ownBreak) {
    const typedStart = d.breakStart.trim() ? normaliseTime(d.breakStart) : '';
    const typedMinutes = d.breakMinutes.trim()
      ? wholeIn(d.breakMinutes, MIN_BREAK_MINUTES, MAX_BREAK_MINUTES)
      : undefined;
    const typedBuffer = d.breakBuffer.trim()
      ? wholeIn(d.breakBuffer, 0, MAX_BREAK_BUFFER_MINUTES)
      : undefined;
    if (typedStart === null) out.breakStart = t('staffTime.bad');
    if (typedMinutes === null)
      out.breakMinutes = t('staffHours.breakLengthWrong', {
        min: MIN_BREAK_MINUTES,
        max: MAX_BREAK_MINUTES,
      });
    if (typedBuffer === null)
      out.breakBuffer = t('staffHours.breakBufferWrong', { max: MAX_BREAK_BUFFER_MINUTES });
    if (Object.keys(out).length === 0) {
      const any = Boolean(typedStart) || typedMinutes != null || typedBuffer != null;
      // With the shop's break filling the blanks, a start and a length must both exist.
      const from = typedStart || shop.breakStart;
      const minutes = typedMinutes ?? shop.breakMinutes;
      if (any && !from) out.breakStart = t('staffShift.breakStartNeeded');
      else if (any && minutes == null) out.breakMinutes = t('staffShift.breakLengthNeeded');
      else if (any && from && minutes != null) {
        const start = normaliseTime(d.workStart);
        const end = normaliseTime(d.workEnd);
        if (start && end && !breakInside(from, minutes, start, end))
          out.breakStart = t('staffShift.breakOutside');
      }
    }
  }
  if (step === 'late' && d.grace.trim() && wholeIn(d.grace, 0, MAX_SHIFT_GRACE) === null)
    out.grace = t('staffHours.graceWrong', { max: MAX_SHIFT_GRACE });
  return out;
}

/** The first step with a problem, and the problems; null when the shift can be saved. */
export function firstBadStep(
  d: ShiftDraft,
  others: readonly ShiftRow[],
  shop: HrSettingsDoc,
): { step: ShiftStep; problems: Problems<ShiftField> } | null {
  for (const step of SHIFT_STEPS) {
    const problems = shiftStepProblems(step, d, others, shop);
    if (Object.keys(problems).length > 0) return { step, problems };
  }
  return null;
}

const whole = (value: string): number | null => (value.trim() ? Number(value.trim()) : null);

/** The shift as it is sent (an empty part = null = the shop's value). */
export function shiftOf(d: ShiftDraft): WorkShift {
  return {
    id: d.id,
    name: d.name.trim(),
    workStart: normaliseTime(d.workStart) ?? '',
    workEnd: normaliseTime(d.workEnd) ?? '',
    breakStart: d.ownBreak ? normaliseTime(d.breakStart) || null : null,
    breakMinutes: d.ownBreak ? whole(d.breakMinutes) : null,
    breakBufferMinutes: d.ownBreak ? whole(d.breakBuffer) : null,
    graceMinutes: whole(d.grace),
  };
}

/** A stored shift as it is sent back unchanged. */
export function storedShift(s: ShiftRow): WorkShift {
  return {
    id: s.id,
    name: s.name,
    workStart: s.workStart,
    workEnd: s.workEnd,
    breakStart: s.breakStart ?? null,
    breakMinutes: s.breakMinutes ?? null,
    breakBufferMinutes: s.breakBufferMinutes ?? null,
    graceMinutes: s.graceMinutes ?? null,
  };
}

/** The whole list to save after adding or changing `d`. */
export function shiftsWith(shifts: readonly ShiftRow[], d: ShiftDraft): WorkShift[] {
  const edited = shiftOf(d);
  return d.id
    ? shifts.map((s) => (s.id === d.id ? edited : storedShift(s)))
    : [...shifts.map(storedShift), edited];
}

/** The whole list to save after deleting the shift `id`. */
export function shiftsWithout(shifts: readonly ShiftRow[], id: string): WorkShift[] {
  return shifts.filter((s) => s.id !== id).map(storedShift);
}

type ShiftParts = Pick<
  WorkShift,
  'workStart' | 'workEnd' | 'breakStart' | 'breakMinutes' | 'breakBufferMinutes' | 'graceMinutes'
>;

/** The break a shift really has: its own parts, the shop's filling the blanks. */
export function shiftBreakText(s: ShiftParts, shop: HrSettingsDoc): string {
  return breakText(s.breakStart ?? shop.breakStart, s.breakMinutes ?? shop.breakMinutes);
}

/** "Late after 10 minutes" with the shop's grace when the shift has none. */
export function shiftLateText(s: ShiftParts, shop: HrSettingsDoc): string {
  return tn('staffShift.lateLine', s.graceMinutes ?? shop.graceMinutes ?? 0);
}

/**
 * "9:30 am to 6:30 pm · 30 min break from 1:00 pm · 4 people": the shift in one line, for the
 * list (with `people`) and for the top of every step of the form.
 */
export function shiftLine(s: ShiftParts, shop: HrSettingsDoc, people?: number): string {
  return dotJoin(
    hoursText(s.workStart, s.workEnd),
    shiftBreakText(s, shop),
    people === undefined ? null : nb(tn('staffShift.people', people)),
  );
}

/** The line for a draft: what is known so far ("Hours not set yet" before step two). */
export function draftLine(d: ShiftDraft, shop: HrSettingsDoc): string {
  const s = shiftOf(d);
  if (!s.workStart || !s.workEnd) return t('staffShift.hoursNotSet');
  return dotJoin(shiftLine(s, shop), shiftLateText(s, shop));
}

/** "Break ends at 1:30 pm; late from break after 1:40 pm" for the typed break; '' when unknown. */
export function breakEndText(d: ShiftDraft, shop: HrSettingsDoc): string {
  const from = (d.ownBreak && normaliseTime(d.breakStart)) || shop.breakStart;
  const minutes =
    (d.ownBreak ? wholeIn(d.breakMinutes, MIN_BREAK_MINUTES, MAX_BREAK_MINUTES) : null) ??
    shop.breakMinutes;
  const start = minutesOf(from);
  if (start === null || minutes == null) return '';
  const buffer =
    (d.ownBreak ? wholeIn(d.breakBuffer, 0, MAX_BREAK_BUFFER_MINUTES) : null) ??
    shop.breakBufferMinutes ??
    0;
  const at = (total: number) => {
    const m = total % DAY;
    return timeOfDayText(
      `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`,
    );
  };
  return t('staffShift.breakEnds', {
    end: at(start + minutes),
    late: at(start + minutes + buffer),
  });
}
