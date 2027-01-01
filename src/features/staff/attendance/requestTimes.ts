/**
 * Approving a worker's attendance request with corrected times, without losing sessions. The
 * server writes the body's `sessions` when sent, else `checkIn` / `checkOut` over the asked pair
 * (a null there falls back to the asked time), else what was asked
 * (`AttendanceRequestService.approvedTimes`). So: nothing changed → `{}` ("as asked"); every row
 * with a check-in → `sessions` (one or several, kept whole); a lone check-out → the pair. Pure.
 */
import type { AttendanceRequest } from '../../../api/contracts';
import type {
  AttendanceRequestFull,
  AttendanceRequestStatus,
  DecideAttendanceRequestBody,
} from '../../../api/staffAttendanceCalls';
import { t, type StringId } from '../../../i18n';
import { todayIst } from '../../../lib/today';
import {
  BLANK_SESSION,
  cleanSessions,
  sessionsLine,
  sessionsProblem,
  type DraftSession,
  type SessionProblem,
} from './dayEdit';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** What the worker asked for, as editable rows (at least one). */
export function askedSessions(request: AttendanceRequest): DraftSession[] {
  if (request.sessions && request.sessions.length > 0) {
    return request.sessions.map((s) => ({ in: s.in ?? '', out: s.out ?? '' }));
  }
  if (request.checkIn || request.checkOut) {
    return [{ in: request.checkIn ?? '', out: request.checkOut ?? '' }];
  }
  return [{ ...BLANK_SESSION }];
}

function key(sessions: readonly DraftSession[]): string {
  return cleanSessions(sessions)
    .map((s) => `${s.in}-${s.out ?? ''}`)
    .join(',');
}

/** The times differ from what was asked. */
export function timesChanged(
  request: AttendanceRequest,
  sessions: readonly DraftSession[],
): boolean {
  return key(askedSessions(request)) !== key(sessions);
}

/**
 * Minutes after the request day's midnight (IST) that "now" is, when the day is today or
 * yesterday (a night shift's next morning); null for an older day, where no time can be later
 * than now.
 */
export function latestMinute(date: string, now: number = Date.now()): number | null {
  const [y, m, d] = date.split('-').map(Number);
  const midnight = Date.UTC(y, m - 1, d) - IST_OFFSET_MS;
  const minutes = Math.floor((now - midnight) / 60_000);
  return date <= todayIst(now) && minutes < 2 * 24 * 60 ? minutes : null;
}

/** What is wrong with the corrected times, by the server's rules for a request; or null. */
export function approveProblem(
  request: AttendanceRequestFull,
  sessions: readonly DraftSession[],
  now: number = Date.now(),
): SessionProblem | null {
  const problem = sessionsProblem(sessions, {
    nextMorningBefore: request.nextMorningBefore,
    latest: latestMinute(request.date, now),
    outOnly: true,
  });
  if (problem) return problem;
  const clean = cleanSessions(sessions);
  if (clean.length === 0) {
    return { index: 0, field: 'in', message: t('staffAttApprove.timeNeeded') };
  }
  // A lone check-out is sent as the pair; the server would then put the asked check-in back.
  if (clean.length === 1 && clean[0].in === '' && request.checkIn) {
    return { index: 0, field: 'in', message: t('staffAttDay.inNeeded') };
  }
  return null;
}

/** The approve body: `{}` (with the note) when the times are as asked. */
export function approveBody(
  request: AttendanceRequest,
  sessions: readonly DraftSession[],
  note: string,
): DecideAttendanceRequestBody {
  const body: DecideAttendanceRequestBody = {};
  const text = note.trim();
  if (text) body.note = text;
  if (!timesChanged(request, sessions)) return body;
  const clean = cleanSessions(sessions);
  if (clean.every((s) => s.in !== '')) return { ...body, sessions: clean };
  return { ...body, checkOut: clean[0]?.out ?? null };
}

/** "09:00–13:00, 14:00–18:00" for what was asked (or approved); "from 09:00" for an open one. */
export function requestTimesLine(
  request: Pick<AttendanceRequestFull, 'sessions' | 'checkIn' | 'checkOut' | 'nextMorningBefore'>,
): string {
  if (request.sessions && request.sessions.length > 0) {
    return sessionsLine(request.sessions, request.nextMorningBefore);
  }
  if (request.checkIn) {
    return sessionsLine(
      [{ in: request.checkIn, out: request.checkOut }],
      request.nextMorningBefore,
    );
  }
  return request.checkOut ? t('staffAttApprove.outOnly', { time: request.checkOut }) : '';
}

/** "Marked 09:10–18:00" when the approved times differ from the asked ones; else null. */
export function markedLine(request: AttendanceRequestFull): string | null {
  if (request.status !== 'APPROVED') return null;
  const approved = requestTimesLine({
    sessions: request.approvedSessions,
    checkIn: request.approvedCheckIn,
    checkOut: request.approvedCheckOut,
    nextMorningBefore: request.nextMorningBefore,
  });
  return approved && approved !== requestTimesLine(request)
    ? t('staffAttApprove.marked', { times: approved })
    : null;
}

export type RequestFilter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';

export const REQUEST_FILTERS: readonly RequestFilter[] = ['PENDING', 'APPROVED', 'REJECTED', 'ALL'];

const STATUS_TEXT: Record<AttendanceRequestStatus, StringId> = {
  PENDING: 'staffAttAsked.waiting',
  APPROVED: 'staffRequests.approved',
  REJECTED: 'staffRequests.rejected',
  WITHDRAWN: 'staffAttAsked.withdrawn',
};

export function requestStatusText(status: AttendanceRequestStatus): string {
  return t(STATUS_TEXT[status] ?? 'staffAttAsked.waiting');
}

const REASON_TEXT: Record<string, StringId> = {
  NO_INTERNET: 'staffRequests.reasonNoInternet',
  PHONE_NOT_WORKING: 'staffRequests.reasonPhone',
  FORGOT: 'staffRequests.reasonForgot',
  OTHER: 'staffRequests.reasonOther',
};

/** Why the worker could not punch, in plain words. */
export function askReasonText(reason: string): string {
  return t(REASON_TEXT[reason] ?? 'staffRequests.reasonOther');
}
