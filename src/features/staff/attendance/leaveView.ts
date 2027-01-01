/**
 * Leave on a phone (the web's Leave page): the status chips, what a login may do with a request
 * (the server's rules: `LeaveService` approve / reject need APPROVE_LEAVE, cancel needs
 * APPROVE_LEAVE or MARK_ATTENDANCE), what a decision does to the days, the balance lines as the
 * server sends them, and the leave-year names (`LeaveYearUtils`: "2026", or "2026-27" for an
 * April year). Pure.
 */
import type {
  LeaveBalanceRow,
  LeaveDecision,
  LeaveRequest,
  LeaveRequestStatus,
} from '../../../api/contracts';
import type { LeaveRequestFull } from '../../../api/staffAttendanceCalls';
import { t, type StringId } from '../../../i18n';
import { dayText } from '../../../lib/dateText';
import { count } from '../../../lib/money';
import { dotJoin } from '../../../lib/text';

export type LeaveFilter = LeaveRequestStatus | 'ALL';

/** The chips, waiting first (the web's order), then All. */
export const LEAVE_FILTERS: readonly LeaveFilter[] = [
  'PENDING',
  'CANCEL_REQUESTED',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'ALL',
];

const STATUS_TEXT: Record<LeaveFilter, StringId> = {
  PENDING: 'staffAttLeave.waiting',
  CANCEL_REQUESTED: 'staffAttLeave.cancelAsked',
  APPROVED: 'staffRequests.approved',
  REJECTED: 'staffRequests.rejected',
  CANCELLED: 'staffAttLeave.cancelled',
  ALL: 'staffAttLeave.all',
};

export function leaveStatusText(status: LeaveFilter): string {
  return t(STATUS_TEXT[status] ?? 'staffAttLeave.all');
}

/** The chip tone of a status: waiting stands out, a refusal is red, the rest is quiet. */
export function leaveStatusTone(
  status: LeaveRequestStatus,
): 'neutral' | 'success' | 'warning' | 'danger' {
  switch (status) {
    case 'PENDING':
    case 'CANCEL_REQUESTED':
      return 'warning';
    case 'APPROVED':
      return 'success';
    case 'REJECTED':
      return 'danger';
    default:
      return 'neutral';
  }
}

/** "Casual · 2 Jan 2027 to 3 Jan 2027 · 2 days", with "half day" said when it is one. */
export function leaveLine(leave: LeaveRequest): string {
  const dates =
    leave.fromDate === leave.toDate
      ? dayText(leave.fromDate)
      : t('staffRequests.dateRange', { from: dayText(leave.fromDate), to: dayText(leave.toDate) });
  return dotJoin(
    leave.leaveTypeName ?? t('staffRequests.leaveType'),
    dates,
    leave.halfDay ? t('staffToday.halfDay') : t('staffLeave.days', { days: count(leave.days) }),
  );
}

/** What this login may do with a request, the main one first. */
export function leaveActions(
  leave: LeaveRequest,
  may: { decide: boolean; cancel: boolean },
): LeaveDecision[] {
  const actions: LeaveDecision[] = [];
  if (leave.status === 'PENDING') {
    if (may.decide) actions.push('approve', 'reject');
    if (may.cancel) actions.push('cancel');
  } else if (leave.status === 'APPROVED') {
    if (may.cancel) actions.push('cancel');
  } else if (leave.status === 'CANCEL_REQUESTED') {
    if (may.decide) actions.push('approve-cancel', 'keep');
    // Someone who marks attendance but cannot approve may still cancel it outright.
    else if (may.cancel) actions.push('cancel');
  }
  return actions;
}

const ACTION_TEXT: Record<LeaveDecision, StringId> = {
  approve: 'staffRequests.approve',
  reject: 'staffRequests.reject',
  cancel: 'staffRequests.cancelLeave',
  'approve-cancel': 'staffAttLeave.approveCancel',
  keep: 'staffRequests.keepLeave',
};

export function leaveActionText(decision: LeaveDecision): string {
  return t(ACTION_TEXT[decision]);
}

const DONE_TEXT: Record<LeaveDecision, StringId> = {
  approve: 'staffRequests.approved',
  reject: 'staffRequests.rejected',
  cancel: 'staffRequests.leaveCancelled',
  'approve-cancel': 'staffRequests.leaveCancelled',
  keep: 'staffRequests.leaveKept',
};

export function leaveDoneText(decision: LeaveDecision): string {
  return t(DONE_TEXT[decision]);
}

/** What happens to the days, for the decisions that take approved leave back or keep it. */
export function leaveConsequence(decision: LeaveDecision, leave: LeaveRequest): string | null {
  const taken = leave.status === 'APPROVED' || leave.status === 'CANCEL_REQUESTED';
  if (decision === 'approve-cancel' || (decision === 'cancel' && taken)) {
    return t('staffAttLeave.daysGoBack');
  }
  if (decision === 'keep') return t('staffAttLeave.staysApproved');
  return null;
}

/** The notes on a request, each said for what it is; empty when there is none. */
export function leaveNotes(leave: LeaveRequestFull): string[] {
  return [
    leave.reason ? t('staffAttLeave.reason', { text: leave.reason }) : null,
    leave.decisionNote ? t('staffAttLeave.note', { text: leave.decisionNote }) : null,
    leave.cancelReason ? t('staffAttLeave.whyCancel', { text: leave.cancelReason }) : null,
    leave.cancelDecisionNote
      ? t('staffAttLeave.cancelNote', { text: leave.cancelDecisionNote })
      : null,
  ].filter((line): line is string => line !== null);
}

type Balance = LeaveBalanceRow['balances'][number];

/** "2 left" (or "No limit") on the right of a leave type's row. */
export function balanceLeft(balance: Balance): string {
  return balance.available == null
    ? t('staffAttBalances.noLimit')
    : t('staffAttBalances.left', { left: count(balance.available) });
}

/** "Paid · 4 used of 6" under a leave type's name, as the server sends the numbers. */
export function balanceLine(balance: Balance): string {
  return dotJoin(
    balance.paid ? t('staffAttBalances.paid') : t('staffAttBalances.unpaid'),
    balance.quota == null
      ? t('staffAttBalances.used', { used: count(balance.used) })
      : t('staffAttBalances.usedOf', { used: count(balance.used), quota: count(balance.quota) }),
  );
}

/**
 * The leave year the server answered with and the two before it, newest first. The name's shape
 * says which kind of year the shop uses ("2026-27" = April to March).
 */
export function leaveYears(current: string, years = 3): string[] {
  const first = Number(current.slice(0, 4));
  if (!Number.isFinite(first) || first <= 0) return [];
  const fiscal = /^\d{4}-\d{2}$/.test(current);
  return Array.from({ length: years }, (_, i) => {
    const year = first - i;
    return fiscal ? `${year}-${String((year + 1) % 100).padStart(2, '0')}` : String(year);
  });
}

/** `leave-balances-2026.xlsx`: the server's own file name for the balances export. */
export function balancesFileName(year: string): string {
  return `leave-balances-${year.replace(/[^0-9-]/g, '')}.xlsx`;
}
