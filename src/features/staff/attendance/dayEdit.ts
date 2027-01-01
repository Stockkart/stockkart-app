/**
 * One person's day, edited by hand: the mark, the check-in → check-out sessions and the note.
 * The rules are the server's (`AttendanceDayValidator`): up to 10 sessions, oldest first, every
 * time after the one before, only the last may be without a check-out; with night hours
 * (`nextMorningBefore`) a time before the cutoff, or earlier than the one before it, is on the
 * next morning. Punches alternate IN / OUT; worked time is the server's. Also the words for a
 * day's punches and its change history. Pure.
 */
import type {
  AttendanceRow,
  AttendanceSession,
  DayStatus,
  ManualMarkReason,
  SaveDayStatus,
} from '../../../api/contracts';
import type {
  AttendanceRowMore,
  DayHistory,
  DayHistoryEvent,
  DayPunch,
  SaveDayTimesRow,
} from '../../../api/staffAttendanceCalls';
import { t, type StringId } from '../../../i18n';
import { dateTimeText } from '../../../lib/dateText';
import { dotJoin } from '../../../lib/text';
import { isTime, minutesOf, normaliseTime } from '../timeInput';
import { punchFlagText, sessionsOf, statusText, workedText } from '../today';

/** The server's cap on sessions a day (`AttendanceDayValidator.MAX_SESSIONS`). */
export const MAX_SESSIONS = 10;
/** The server's cap on a mark's note (`AttendanceDayValidator.MAX_NOTE_LENGTH`). */
export const MAX_NOTE = 200;

const DAY_MINUTES = 24 * 60;

/** One check-in / check-out pair as typed; '' = not given. */
export interface DraftSession {
  in: string;
  out: string;
}

export interface DayDraft {
  /** What the chips show: the day's own mark (on half-day leave, the other half). */
  status: DayStatus;
  /** Always at least one row; a blank row means "no times". */
  sessions: DraftSession[];
  note: string;
}

export const BLANK_SESSION: DraftSession = { in: '', out: '' };

/** On half-day leave the mark is the other half of the day. */
export function markedStatus(row: AttendanceRow): DayStatus {
  return row.halfDayLeave ? row.otherHalf ?? 'UNMARKED' : row.status;
}

/** Full-day leave owns the day: the server refuses a mark ("Change or cancel the leave first"). */
export function isFullDayLeave(row: AttendanceRow): boolean {
  return row.status === 'LEAVE' && !row.halfDayLeave;
}

/** A hand mark can be saved for this day (the month open, the person employed, not on leave). */
export function canEditDay(row: AttendanceRow, dayLocked: boolean): boolean {
  return !dayLocked && !row.locked && !isFullDayLeave(row) && row.status !== 'NOT_EMPLOYED';
}

/** The sessions of the stored mark (not the app's punches under a hand mark). */
export function storedSessions(row: AttendanceRow): AttendanceSession[] {
  if (row.sessions && row.sessions.length > 0) return row.sessions;
  if (row.inTime || row.outTime) return [{ in: row.inTime ?? '', out: row.outTime ?? null }];
  return [];
}

export function draftOf(row: AttendanceRow): DayDraft {
  const stored = storedSessions(row).map((s) => ({ in: s.in ?? '', out: s.out ?? '' }));
  return {
    status: markedStatus(row),
    sessions: stored.length > 0 ? stored : [{ ...BLANK_SESSION }],
    note: row.note ?? '',
  };
}

/** Times only make sense for a day the person came in. */
export function takesTimes(status: DayStatus): boolean {
  return status === 'PRESENT' || status === 'HALF_DAY';
}

/** The status a save sends; null for one a mark cannot be (leave goes through Record leave). */
export function toSaveStatus(status: DayStatus): SaveDayStatus | null {
  return status === 'LEAVE' || status === 'NOT_EMPLOYED' ? null : status;
}

function filled(sessions: readonly DraftSession[]): DraftSession[] {
  return sessions
    .map((s) => ({ in: normaliseTime(s.in) ?? s.in.trim(), out: normaliseTime(s.out) ?? s.out }))
    .filter((s) => s.in !== '' || s.out !== '');
}

function sessionsKey(sessions: readonly DraftSession[]): string {
  return filled(sessions)
    .map((s) => `${s.in}-${s.out}`)
    .join(',');
}

/** Something differs from what the server holds. */
export function draftChanged(row: AttendanceRow, draft: DayDraft): boolean {
  const original = draftOf(row);
  const times = takesTimes(draft.status) ? sessionsKey(draft.sessions) : '';
  const originalTimes = takesTimes(original.status) ? sessionsKey(original.sessions) : '';
  return (
    original.status !== draft.status ||
    originalTimes !== times ||
    original.note.trim() !== draft.note.trim()
  );
}

/**
 * Minutes from the work date's midnight of a day's times, in order; null for a blank or bad time.
 * With night hours a time before the cutoff, or earlier than the time before it, is on the next
 * morning (+24 h), and so is every later one (the server's `WorkDates.Reading`).
 */
export function workDayMinutes(
  times: readonly (string | null | undefined)[],
  nextMorningBefore?: string | null,
): (number | null)[] {
  const cutoff = minutesOf(nextMorningBefore);
  let next = false;
  let previous = -1;
  return times.map((time) => {
    const m = isTime(time) ? minutesOf(time) : null;
    if (m == null) return null;
    if (cutoff != null && !next && (m < cutoff || m < previous)) next = true;
    previous = m;
    return next ? m + DAY_MINUTES : m;
  });
}

/** Which of a day's times, in order, are on the next morning. */
export function nextMorningFlags(
  times: readonly (string | null | undefined)[],
  nextMorningBefore?: string | null,
): boolean[] {
  return workDayMinutes(times, nextMorningBefore).map((m) => m != null && m >= DAY_MINUTES);
}

export interface SessionProblem {
  /** The row and the box the message goes under. */
  index: number;
  field: 'in' | 'out';
  message: string;
}

export interface SessionRules {
  nextMorningBefore?: string | null;
  /**
   * Minutes after the work date's midnight that no time may pass (approving a request for today:
   * "A time today cannot be later than now"). Not a rule of a hand mark.
   */
  latest?: number | null;
  /** A lone check-out without a check-in is allowed (a single in / out pair). */
  outOnly?: boolean;
}

/**
 * The first thing wrong with the typed sessions, or null. Blank rows are only allowed as the one
 * row of a day with no times.
 */
export function sessionsProblem(
  sessions: readonly DraftSession[],
  rules: SessionRules = {},
): SessionProblem | null {
  const rows = sessions.map((s) => ({ in: normaliseTime(s.in), out: normaliseTime(s.out) }));
  const many = rows.length > 1;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.in === null) return { index: i, field: 'in', message: t('staffTime.bad') };
    if (row.out === null) return { index: i, field: 'out', message: t('staffTime.bad') };
    const blank = row.in === '' && row.out === '';
    if (blank && !many) return null;
    if (row.in === '' && (many || !rules.outOnly)) {
      return { index: i, field: 'in', message: t('staffAttDay.inNeeded') };
    }
    if (row.out === '' && i < rows.length - 1) {
      return { index: i, field: 'out', message: t('staffAttDay.outNeeded') };
    }
  }
  const order: { index: number; field: 'in' | 'out'; time: string }[] = [];
  rows.forEach((row, index) => {
    if (row.in) order.push({ index, field: 'in', time: row.in });
    if (row.out) order.push({ index, field: 'out', time: row.out });
  });
  const minutes = workDayMinutes(
    order.map((o) => o.time),
    rules.nextMorningBefore,
  );
  for (let i = 0; i < order.length; i++) {
    const m = minutes[i];
    const before = i > 0 ? minutes[i - 1] : null;
    if (m != null && before != null && m <= before) {
      return {
        index: order[i].index,
        field: order[i].field,
        message: rules.nextMorningBefore
          ? t('staffAttDay.orderNight', { time: rules.nextMorningBefore })
          : t('staffAttDay.order'),
      };
    }
    if (m != null && rules.latest != null && m > rules.latest) {
      return {
        index: order[i].index,
        field: order[i].field,
        message: t('staffAttDay.laterThanNow'),
      };
    }
  }
  return null;
}

/** The typed sessions as the server takes them; empty when no time was typed. */
export function cleanSessions(sessions: readonly DraftSession[]): AttendanceSession[] {
  return filled(sessions).map((s) => ({ in: s.in, out: s.out || null }));
}

/**
 * The one-row save of the day editor. The save is absolute, so every field goes: sessions when
 * each has a check-in (one or several), the single `inTime` / `outTime` pair for a lone
 * check-out, and nulls for a status that takes no times. Clear (`UNMARKED`) sends no times.
 */
export function saveBody(
  row: AttendanceRow,
  draft: DayDraft,
  status: SaveDayStatus,
  reason?: { reason: ManualMarkReason; reasonText?: string | null } | null,
): SaveDayTimesRow {
  const sessions = takesTimes(status) ? cleanSessions(draft.sessions) : [];
  const asSessions = sessions.length > 0 && sessions.every((s) => s.in !== '');
  const only = sessions.length === 1 && !asSessions ? sessions[0] : null;
  return {
    employeeId: row.employeeId,
    date: row.date,
    status,
    note: status === 'UNMARKED' ? null : draft.note.trim() || null,
    sessions: asSessions ? sessions : null,
    inTime: null,
    outTime: only?.out ?? null,
    ...(reason ? { reason: reason.reason, reasonText: reason.reasonText ?? null } : {}),
  };
}

/** "09:02–13:01, from 13:48"; with night hours a time on the next morning reads "06:10 (+1)". */
export function sessionsLine(
  sessions: readonly AttendanceSession[] | null | undefined,
  nextMorningBefore?: string | null,
): string {
  const list = sessions ?? [];
  const next = nextMorningFlags(
    list.flatMap((s) => [s.in, s.out]),
    nextMorningBefore,
  );
  const at = (time: string, i: number) => (next[i] ? t('staffAttDay.nextMorning', { time }) : time);
  return list
    .map((s, i) =>
      s.out
        ? t('staffToday.session', { from: at(s.in, 2 * i), to: at(s.out, 2 * i + 1) })
        : t('staffAttDay.from', { time: at(s.in, 2 * i) }),
    )
    .join(', ');
}

/** "8 h 15 m worked · 45 m break taken off", the server's numbers for the stored day. */
export function workedLine(row: AttendanceRowMore): string | null {
  const worked = workedText(row.workedMinutes);
  if (!worked) return null;
  const off = workedText(row.breakDeductedMinutes);
  const over = workedText(row.overtimeMinutes);
  return dotJoin(
    t('staffAttDay.worked', { time: worked }),
    off ? t('staffAttDay.breakOff', { time: off }) : null,
    over ? t('staffAttDay.overtime', { time: over }) : null,
  );
}

/** "Away 14:05–14:30 (25 m)", or "Away from 14:05" while still away: one line per stretch. */
export function awayLines(row: AttendanceRow): string[] {
  return (row.awaySessions ?? []).map((s) => {
    if (!s.to) return t('staffAttDay.awayFrom', { time: s.from });
    const [a, b] = workDayMinutes([s.from, s.to], row.nextMorningBefore);
    const minutes = a != null && b != null && b >= a ? workedText(b - a) : null;
    const span = t('staffToday.session', { from: s.from, to: s.to });
    return minutes
      ? t('staffAttDay.awayFor', { span, time: minutes })
      : t('staffAttDay.away', { span });
  });
}

/** The day in one sentence for the top of the day screen: "Present · 09:00–18:00". */
export function dayHeadline(row: AttendanceRow): string {
  const status = row.halfDayLeave
    ? t('staffAttDay.halfLeaveOther', {
        other: statusText({ ...row, status: row.otherHalf ?? 'UNMARKED', halfDayLeave: false }),
      })
    : statusText(row);
  return dotJoin(status, sessionsLine(sessionsOf(row), row.nextMorningBefore));
}

const PUNCH_SOURCE: Record<string, StringId> = {
  SELF: 'staffAttFlag.ownCheckIn',
  BIOMETRIC_APP: 'staffAttFlag.app',
  REQUEST: 'staffAttFlag.request',
  DEVICE_FILE: 'staffAttDay.machine',
  BRIDGE: 'staffAttDay.machine',
};

/** A punch in two lines: "09:02 · In · From the app" and "12 m from the shop · Outside the shop". */
export function punchLines(punch: DayPunch): { label: string; line: string } {
  const source = punch.source ? PUNCH_SOURCE[punch.source] : undefined;
  const flags = [
    ...new Set((punch.flags ?? []).map(punchFlagText).filter((f): f is string => !!f)),
  ];
  return {
    label: dotJoin(
      punch.time ?? '',
      punch.direction === 'IN' ? t('staffAttDay.in') : t('staffAttDay.out'),
      source ? t(source) : null,
    ),
    line: dotJoin(
      punch.distanceMetres != null
        ? t('staffAttDay.distance', { metres: Math.round(punch.distanceMetres) })
        : null,
      ...flags,
      punch.deviceModel?.trim() || null,
    ),
  };
}

const REASON_TEXT: Record<string, StringId> = {
  FORGOT_PHONE: 'staffReason.forgotPhone',
  PHONE_NOT_WORKING: 'staffReason.phoneNotWorking',
  NO_NETWORK: 'staffReason.noNetwork',
  BIOMETRIC_NOT_WORKING: 'staffReason.biometric',
};

/** A stored hand-mark reason in words: the quick pick's label, or the text after "OTHER: ". */
export function reasonWords(reason: string | null | undefined): string | null {
  if (!reason) return null;
  const id = REASON_TEXT[reason];
  if (id) return t(id);
  return reason.startsWith('OTHER: ') ? reason.slice('OTHER: '.length) : reason;
}

const STATUS_WORD: Record<string, StringId> = {
  PRESENT: 'staffToday.present',
  ABSENT: 'staffToday.absent',
  HALF_DAY: 'staffToday.halfDay',
  WEEK_OFF: 'staffToday.weekOff',
  HOLIDAY: 'staffToday.holiday',
};

function statusWord(value: unknown): string {
  const id = typeof value === 'string' ? STATUS_WORD[value] : undefined;
  return id ? t(id) : t('staffToday.notMarked');
}

function eventLabel(event: DayHistoryEvent): string {
  if (event.action === 'ATTENDANCE_BULK_SET') return t('staffAttDay.historyBulk');
  if (event.action === 'ATTENDANCE_REDERIVED') return t('staffAttDay.historyRederived');
  const hasStatus = event.before?.status != null || event.after?.status != null;
  return hasStatus
    ? t('staffAttDay.historyChange', {
        from: statusWord(event.before?.status),
        to: statusWord(event.after?.status),
      })
    : t('staffAttDay.historyChanged');
}

/** The day's history as rows, newest first, ending with who marked it first. */
export function historyLines(history: DayHistory): { label: string; line: string }[] {
  const who = (name: string | null | undefined) => name?.trim() || t('staffAttDay.someone');
  const rows = (history.events ?? []).map((event) => ({
    label: eventLabel(event),
    line: dotJoin(
      t('staffAttDay.historyBy', {
        when: dateTimeText(event.at, { year: true }),
        who: who(event.actorName),
      }),
      reasonWords(event.reason),
    ),
  }));
  if (history.markedAt) {
    rows.push({
      label:
        history.source === 'BULK_PRESENT'
          ? t('staffAttDay.historyFirstBulk')
          : t('staffAttDay.historyFirst'),
      line: t('staffAttDay.historyBy', {
        when: dateTimeText(history.markedAt, { year: true }),
        who: who(history.actorName),
      }),
    });
  }
  return rows;
}
