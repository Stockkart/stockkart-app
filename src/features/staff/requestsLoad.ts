/**
 * Loads the Requests inbox: only the lists this login may read (a list it may not read is never
 * asked for, so no 403), all at once. A list that fails stays null and its error is kept, so the
 * rest still show. No React or Expo import.
 */
import type { ShopClient } from '../../api/shopClient';
import { approvalKindsFor, waitingCount, type ApprovalLists } from './approvals';
import type { StaffGate } from './staffAccess';

export interface LoadedRequests {
  lists: ApprovalLists;
  /** The server's waiting total (list totals, not the rows shown). */
  waiting: number;
  /** The first list that failed, if any. */
  error: unknown;
}

const PERMISSIONS = [
  'VIEW_ATTENDANCE',
  'APPROVE_LEAVE',
  'MARK_ATTENDANCE',
  'ADD_EDIT_EMPLOYEES',
] as const;

export async function loadRequests(client: ShopClient, gate: StaffGate): Promise<LoadedRequests> {
  const kinds = new Set(approvalKindsFor(PERMISSIONS.filter((p) => gate.can(p))));
  let error: unknown = null;
  const keep = <T>(p: Promise<T>): Promise<T | null> =>
    p.then(
      (v) => v,
      (e: unknown) => {
        error = error ?? e;
        return null;
      },
    );
  const none = Promise.resolve(null);
  const [leave, leaveCancel, attendance, profile, join] = await Promise.all([
    kinds.has('leave') ? keep(client.leaveRequests('PENDING')) : none,
    kinds.has('leaveCancel') ? keep(client.leaveRequests('CANCEL_REQUESTED')) : none,
    kinds.has('attendance') ? keep(client.attendanceRequests()) : none,
    kinds.has('profile') ? keep(client.profileChanges()) : none,
    kinds.has('join') ? keep(client.hrJoinRequests()) : none,
  ]);
  return {
    lists: {
      leave: leave?.items ?? null,
      leaveCancel: leaveCancel?.items ?? null,
      attendance: attendance?.items ?? null,
      profile: profile ?? null,
      join: join?.items ?? null,
    },
    waiting: waitingCount({
      leave: leave?.page?.totalItems,
      leaveCancel: leaveCancel?.page?.totalItems,
      attendance: attendance?.pending,
      profile: profile?.length,
      join: join?.pendingCount,
    }),
    error,
  };
}
