/**
 * Today's grouping: what each employee-day of the daily register shows, and the filter counts.
 * Copied from the Stockkart Team app (`src/team/today.ts`, origin/main 7e826f8) with its types
 * taken from this app's contracts and its visible texts moved to `t()`. The owner's rules hold:
 * punches alternate IN/OUT, worked time is the sum of the IN→OUT pairs (the server's
 * `workedMinutes`), and there is no "duplicate punch". Pure.
 */
import type {
  AttendanceRow,
  AttendanceSession,
  SaveDayRow,
  SaveDayStatus,
} from '../../api/contracts';
import { t } from '../../i18n';

export type TodayFilter = 'ALL' | 'IN' | 'NOT_IN' | 'LEAVE';

/** The day's sessions: the stored mark's, else the app punches paired into sessions. */
export function sessionsOf(row: AttendanceRow): AttendanceSession[] {
  if (row.sessions && row.sessions.length > 0) {
    return row.sessions;
  }
  if (row.punchSessions && row.punchSessions.length > 0) {
    return row.punchSessions;
  }
  if (row.inTime) {
    return [{ in: row.inTime, out: row.outTime ?? null }];
  }
  return [];
}

/** Checked in right now: the last session has no check-out and the day is not a missing check-out. */
export function isIn(row: AttendanceRow): boolean {
  const sessions = sessionsOf(row);
  const last = sessions[sessions.length - 1];
  return !!last && !last.out && !row.missingCheckOut;
}

/** Nobody marked the day and there is no punch: "Not in yet" today, "Not marked" on a past day. */
export function isNotIn(row: AttendanceRow): boolean {
  return row.status === 'UNMARKED' && sessionsOf(row).length === 0;
}

export function matches(row: AttendanceRow, filter: TodayFilter): boolean {
  switch (filter) {
    case 'ALL':
      return true;
    case 'IN':
      return isIn(row) || row.status === 'PRESENT' || row.status === 'HALF_DAY';
    case 'NOT_IN':
      return isNotIn(row);
    case 'LEAVE':
      return row.status === 'LEAVE' || row.halfDayLeave;
  }
}

/** Display counts per filter (counting statuses, not money: the server sends no summary). */
export function todayCounts(rows: readonly AttendanceRow[]): Record<TodayFilter, number> {
  const counts: Record<TodayFilter, number> = { ALL: rows.length, IN: 0, NOT_IN: 0, LEAVE: 0 };
  for (const row of rows) {
    for (const f of ['IN', 'NOT_IN', 'LEAVE'] as const) {
      if (matches(row, f)) {
        counts[f] += 1;
      }
    }
  }
  return counts;
}

/** The rows the screen lists: people not employed that day are left out. */
export function registerRows(rows: readonly AttendanceRow[]): AttendanceRow[] {
  return rows.filter((r) => r.status !== 'NOT_EMPLOYED');
}

/** "09:00–13:05, 14:00–" for a list of sessions; empty for none. */
export function sessionsText(sessions: readonly AttendanceSession[]): string {
  return sessions
    .map((s) => t('staffToday.session', { from: s.in, to: s.out ?? '' }).trim())
    .join(', ');
}

/** "6 h 10 m", "45 m"; null for none. */
export function workedText(minutes: number | null | undefined): string | null {
  if (minutes == null || minutes <= 0) {
    return null;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return t('staffToday.minutes', { m });
  return m > 0 ? t('staffToday.hoursMinutes', { h, m }) : t('staffToday.hours', { h });
}

/** HH:mm, 00:00–23:59. */
export function isClockTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * The sessions of a hand mark are usable: each in and out a time, in order, only the last may be
 * open. Returns the cleaned list or null.
 */
export function cleanSessions(
  rows: readonly { in: string; out: string }[],
): AttendanceSession[] | null {
  const out: AttendanceSession[] = [];
  let previous = '';
  for (let i = 0; i < rows.length; i++) {
    const inT = rows[i].in.trim();
    const outT = rows[i].out.trim();
    if (!inT && !outT) {
      continue;
    }
    if (!isClockTime(inT) || (outT && !isClockTime(outT))) {
      return null;
    }
    if (inT < previous || (outT && outT <= inT)) {
      return null;
    }
    if (
      !outT &&
      i < rows.length - 1 &&
      rows.slice(i + 1).some((r) => r.in.trim() || r.out.trim())
    ) {
      return null;
    }
    out.push(outT ? { in: inT, out: outT } : { in: inT });
    previous = outT || inT;
  }
  return out;
}

/** The marks a person's row offers: P, A, ½ (a full-day leave row is not marked by hand). */
export function canMarkRow(row: AttendanceRow, dayLocked: boolean): boolean {
  if (dayLocked || row.locked) return false;
  if (row.status === 'LEAVE' && !row.halfDayLeave) return false;
  return row.status !== 'NOT_EMPLOYED';
}

/**
 * The one-row save for a tap on P, A, ½ or Clear. The save is absolute (`markUpdate` `$set`s
 * every field), so the row's own sessions and note go back with the new status; the reason goes
 * only when the server asks for one.
 */
export function markBody(
  row: AttendanceRow,
  status: SaveDayStatus,
  reason?: { reason: SaveDayRow['reason']; reasonText?: string | null } | null,
): SaveDayRow {
  const stored = row.source === 'MARK' && row.sessions && row.sessions.length > 0;
  return {
    employeeId: row.employeeId,
    date: row.date,
    status,
    note: row.note ?? null,
    sessions: status === 'UNMARKED' ? null : stored ? row.sessions : null,
    ...(reason ? { reason: reason.reason, reasonText: reason.reasonText ?? null } : {}),
  };
}

/** The status the row's chips show as picked. */
export function pickedMark(row: AttendanceRow): SaveDayStatus | null {
  if (row.source !== 'MARK') return null;
  return row.status === 'PRESENT' || row.status === 'ABSENT' || row.status === 'HALF_DAY'
    ? row.status
    : null;
}

/** One line under a person's name: status, late, the IN→OUT pairs and the server's worked time. */
export function rowLine(row: AttendanceRow): string {
  const parts: string[] = [];
  if (row.halfDayLeave) parts.push(t('staffToday.halfDayLeave'));
  else parts.push(statusText(row));
  if (row.late) parts.push(t('staffToday.late'));
  const sessions = sessionsOf(row);
  if (sessions.length > 0) parts.push(sessionsText(sessions));
  const worked = workedText(row.workedMinutes);
  if (worked) parts.push(worked);
  if (row.missingCheckOut) parts.push(t('staffToday.noCheckOut'));
  return parts.join(' · ');
}

export function statusText(row: AttendanceRow): string {
  switch (row.status) {
    case 'PRESENT':
      return isIn(row) ? t('staffToday.inNow') : t('staffToday.present');
    case 'ABSENT':
      return t('staffToday.absent');
    case 'HALF_DAY':
      return t('staffToday.halfDay');
    case 'LEAVE':
      return t('staffToday.onLeave');
    case 'WEEK_OFF':
      return t('staffToday.weekOff');
    case 'HOLIDAY':
      return t('staffToday.holiday');
    case 'NOT_EMPLOYED':
      return t('staffToday.notEmployed');
    case 'UNMARKED':
      return isIn(row) ? t('staffToday.inNow') : t('staffToday.notMarked');
  }
}

/** Mark-all needs a reason when any person it would mark uses the Attendance app. */
export function bulkNeedsReason(rows: readonly AttendanceRow[]): boolean {
  return rows.some((r) => isNotIn(r) && r.markReasonRequired);
}

/** The register with the saved rows put in place (the server's answer, not a guess). */
export function mergeRows(
  rows: readonly AttendanceRow[],
  saved: readonly AttendanceRow[],
): AttendanceRow[] {
  const byId = new Map(saved.map((r) => [r.employeeId, r]));
  return rows.map((r) => byId.get(r.employeeId) ?? r);
}
