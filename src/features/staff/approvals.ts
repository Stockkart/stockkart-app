/**
 * The Requests inbox's rows: everything this login may decide, from up to five HR lists, as one
 * list oldest first. Copied from the Stockkart Team app (`src/team/approvals.ts`, origin/main
 * 7e826f8) with its types taken from this app's contracts and the missing-name text moved to
 * `t()`. Pure: the screen loads, this shapes.
 */
import type {
  AttendanceRequest,
  HrPermission,
  JoinRequestRow,
  LeaveRequest,
  ProfileChange,
} from '../../api/contracts';
import { t } from '../../i18n';

export type ApprovalKind = 'leave' | 'leaveCancel' | 'attendance' | 'profile' | 'join';

/** The filter chips: All, then one per group (leave and leave-cancel are one group). */
export type ApprovalFilter = 'ALL' | 'LEAVE' | 'ATTENDANCE' | 'PROFILE' | 'JOIN';

export type ApprovalItem =
  | {
      kind: 'leave' | 'leaveCancel';
      id: string;
      name: string;
      askedAt: string;
      leave: LeaveRequest;
    }
  | { kind: 'attendance'; id: string; name: string; askedAt: string; request: AttendanceRequest }
  | { kind: 'profile'; id: string; name: string; askedAt: string; change: ProfileChange }
  | { kind: 'join'; id: string; name: string; askedAt: string; join: JoinRequestRow };

/** What was loaded; a list this login may not read, or that failed, is null. */
export interface ApprovalLists {
  leave: LeaveRequest[] | null;
  leaveCancel: LeaveRequest[] | null;
  attendance: AttendanceRequest[] | null;
  profile: ProfileChange[] | null;
  join: JoinRequestRow[] | null;
}

/**
 * Which lists a login may read and decide, from its permissions. Leave needs APPROVE_LEAVE to
 * decide and VIEW_ATTENDANCE to list (`LeaveService.java:125, 298`; APPROVE_LEAVE requires
 * VIEW_ATTENDANCE, so both hold together).
 */
export function approvalKindsFor(permissions: readonly HrPermission[]): ApprovalKind[] {
  const kinds: ApprovalKind[] = [];
  if (permissions.includes('APPROVE_LEAVE') && permissions.includes('VIEW_ATTENDANCE')) {
    kinds.push('leave', 'leaveCancel');
  }
  if (permissions.includes('MARK_ATTENDANCE')) {
    kinds.push('attendance');
  }
  if (permissions.includes('ADD_EDIT_EMPLOYEES')) {
    kinds.push('profile', 'join');
  }
  return kinds;
}

/** The lists as rows, oldest asked first; a row without a time goes last. */
export function approvalItems(lists: ApprovalLists): ApprovalItem[] {
  const items: ApprovalItem[] = [];
  for (const l of lists.leave ?? []) {
    items.push({
      kind: 'leave',
      id: l.id,
      name: nameOf(l.employeeName, l.employeeCode),
      askedAt: l.createdAt ?? '',
      leave: l,
    });
  }
  for (const l of lists.leaveCancel ?? []) {
    items.push({
      kind: 'leaveCancel',
      id: l.id,
      name: nameOf(l.employeeName, l.employeeCode),
      askedAt: l.cancelRequestedAt ?? l.createdAt ?? '',
      leave: l,
    });
  }
  for (const r of lists.attendance ?? []) {
    items.push({
      kind: 'attendance',
      id: r.id,
      name: nameOf(r.employeeName, r.employeeCode),
      askedAt: r.createdAt ?? '',
      request: r,
    });
  }
  for (const c of lists.profile ?? []) {
    items.push({
      kind: 'profile',
      id: c.id,
      name: nameOf(c.employeeName, c.employeeCode),
      askedAt: c.createdAt ?? '',
      change: c,
    });
  }
  for (const j of lists.join ?? []) {
    items.push({
      kind: 'join',
      id: j.id,
      name: nameOf(j.name, null),
      askedAt: j.requestedAt ?? '',
      join: j,
    });
  }
  return items.sort((a, b) => {
    if (!a.askedAt || !b.askedAt) {
      return a.askedAt ? -1 : b.askedAt ? 1 : 0;
    }
    return a.askedAt < b.askedAt ? -1 : a.askedAt > b.askedAt ? 1 : 0;
  });
}

export function filterOf(kind: ApprovalKind): Exclude<ApprovalFilter, 'ALL'> {
  switch (kind) {
    case 'leave':
    case 'leaveCancel':
      return 'LEAVE';
    case 'attendance':
      return 'ATTENDANCE';
    case 'profile':
      return 'PROFILE';
    case 'join':
      return 'JOIN';
  }
}

/** Rows per chip. */
export function approvalCounts(items: readonly ApprovalItem[]): Record<ApprovalFilter, number> {
  const counts: Record<ApprovalFilter, number> = {
    ALL: items.length,
    LEAVE: 0,
    ATTENDANCE: 0,
    PROFILE: 0,
    JOIN: 0,
  };
  for (const item of items) {
    counts[filterOf(item.kind)] += 1;
  }
  return counts;
}

export function filtered(items: readonly ApprovalItem[], filter: ApprovalFilter): ApprovalItem[] {
  return filter === 'ALL' ? [...items] : items.filter((i) => filterOf(i.kind) === filter);
}

/** The chips this login sees: All plus the groups it may decide. */
export function filtersFor(kinds: readonly ApprovalKind[]): ApprovalFilter[] {
  const groups = new Set(kinds.map(filterOf));
  return (['ALL', 'LEAVE', 'ATTENDANCE', 'PROFILE', 'JOIN'] as const).filter(
    (f) => f === 'ALL' || groups.has(f),
  );
}

/**
 * The waiting count for the Staff screen, from the list totals the server sent (not the rows on
 * screen, which a page size may cut): leave and leave-cancel `page.totalItems`, attendance
 * `pending`, join `pendingCount`, profile changes the array length.
 */
export function waitingCount(totals: {
  leave?: number | null;
  leaveCancel?: number | null;
  attendance?: number | null;
  profile?: number | null;
  join?: number | null;
}): number {
  return (
    (totals.leave ?? 0) +
    (totals.leaveCancel ?? 0) +
    (totals.attendance ?? 0) +
    (totals.profile ?? 0) +
    (totals.join ?? 0)
  );
}

function nameOf(name: string | null | undefined, code: string | null | undefined): string {
  return name?.trim() || code?.trim() || t('common.unnamed');
}
