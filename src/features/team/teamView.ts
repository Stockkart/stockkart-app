/**
 * Team (the web's Shop Users, Invitations and Join Requests pages) as rows: who is in the shop,
 * the invitations the owner sent, and the requests to join. Which parts a user sees follows the
 * server's gates: Shop Users needs `team.manageShopUsers`; sending and listing invitations and
 * the join requests need the owner relationship (the server answers 401 / 400 to anyone else), so
 * the phone shows them to `access.owner` only.
 *
 * Pure: no Expo or React Native import.
 */
import { isServerRefusal } from '../../api/transport';
import type {
  InviteRole,
  Invitation,
  InvitationStatus,
  JoinRequest,
  ShopAccess,
  ShopMember,
} from '../../api/contracts';
import { t, type StringId } from '../../i18n';
import { instantLabel, isPast } from '../../lib/instant';
import { roleLabel } from '../more/roles';

export type TeamTab = 'people' | 'invites' | 'requests';

/** The tabs this user may open, in order. A WORKER (no team flags) gets none. */
export function teamTabs(access: ShopAccess | null): TeamTab[] {
  if (!access) return [];
  const tabs: TeamTab[] = [];
  if (access.owner || access.team?.manageShopUsers) tabs.push('people');
  if (access.owner) tabs.push('invites', 'requests');
  return tabs;
}

/** The tab to open: the one asked for when allowed, else the first allowed. */
export function startTab(tabs: readonly TeamTab[], asked: TeamTab | undefined): TeamTab | null {
  if (asked && tabs.includes(asked)) return asked;
  return tabs[0] ?? null;
}

// --- people ---

export interface PersonRow {
  userId: string;
  name: string;
  line: string;
  role: string;
  owner: boolean;
  active: boolean;
}

export interface PeopleView {
  staff: PersonRow[];
  workers: PersonRow[];
  total: number;
  active: number;
}

const ROLE_ORDER: Record<string, number> = { OWNER: 0, ADMIN: 1, MANAGER: 2, CASHIER: 3 };

/** Staff: owners first, then active before inactive, then by name. Workers are listed apart. */
export function peopleView(members: readonly ShopMember[]): PeopleView {
  const staff: Array<PersonRow & { order: number }> = [];
  const workers: PersonRow[] = [];
  for (const m of members) {
    const role = (m.role ?? '').toUpperCase();
    const name = m.name?.trim() || m.email?.trim() || t('common.unnamed');
    const email = m.name?.trim() ? m.email?.trim() ?? '' : '';
    if (role === 'WORKER') {
      workers.push({
        userId: m.userId,
        name,
        line: [
          email,
          m.linkedEmployeeCode
            ? t('team.employeeCode', { code: m.linkedEmployeeCode })
            : t('team.notLinked'),
        ]
          .filter(Boolean)
          .join(' · '),
        role: t('team.worker'),
        owner: false,
        active: m.active,
      });
      continue;
    }
    staff.push({
      userId: m.userId,
      name,
      line: email,
      role: roleLabel(role),
      owner: role === 'OWNER',
      active: m.active,
      order: ROLE_ORDER[role] ?? 9,
    });
  }
  staff.sort(
    (a, b) =>
      Number(b.owner) - Number(a.owner) ||
      Number(b.active) - Number(a.active) ||
      a.order - b.order ||
      a.name.localeCompare(b.name),
  );
  return {
    staff: staff.map(({ order: _order, ...row }) => row),
    workers: workers.sort((a, b) => a.name.localeCompare(b.name)),
    total: members.length,
    active: members.filter((m) => m.active).length,
  };
}

// --- invitations ---

/** What the row shows: a PENDING invitation past its expiry reads as Expired (as the web does). */
export function inviteStatus(invite: Invitation, now: number = Date.now()): InvitationStatus {
  if (invite.status === 'PENDING' && isPast(invite.expiresAt, now)) return 'EXPIRED';
  return invite.status;
}

const STATUS_ORDER: Record<InvitationStatus, number> = {
  PENDING: 0,
  ACCEPTED: 1,
  REJECTED: 2,
  EXPIRED: 3,
};

const INVITE_STATUS_LABEL: Record<InvitationStatus, StringId> = {
  PENDING: 'team.invitePending',
  ACCEPTED: 'team.inviteAccepted',
  REJECTED: 'team.inviteRejected',
  EXPIRED: 'team.inviteExpired',
};

export interface InviteRow {
  id: string;
  who: string;
  line: string;
  status: InvitationStatus;
  statusLabel: string;
}

/** Pending first, then accepted, declined, expired; newest first within each. */
export function inviteRows(invites: readonly Invitation[], now: number = Date.now()): InviteRow[] {
  return [...invites]
    .map((invite) => ({ invite, status: inviteStatus(invite, now) }))
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        (Date.parse(b.invite.createdAt ?? '') || 0) - (Date.parse(a.invite.createdAt ?? '') || 0),
    )
    .map(({ invite, status }) => {
      const name = invite.inviteeName?.trim();
      const when =
        status === 'PENDING'
          ? t('team.expires', { day: instantLabel(invite.expiresAt) })
          : status === 'ACCEPTED' && invite.acceptedAt
          ? t('team.joined', { day: instantLabel(invite.acceptedAt) })
          : t('team.invited', { day: instantLabel(invite.createdAt) });
      return {
        id: invite.invitationId,
        who: name || invite.inviteeEmail,
        line: [name ? invite.inviteeEmail : '', roleLabel(invite.role), when]
          .filter(Boolean)
          .join(' · '),
        status,
        statusLabel: t(INVITE_STATUS_LABEL[status]),
      };
    });
}

/** Invitations for me that can still be accepted. */
export function openInvitations(
  invites: readonly Invitation[],
  now: number = Date.now(),
): Invitation[] {
  return invites.filter((i) => inviteStatus(i, now) === 'PENDING');
}

// --- join requests ---

const GRANTABLE = new Set(['OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'WORKER', 'SUPER_USER']);

/**
 * The role approving gives: the one asked for (the server takes it as it is), or Cashier when it
 * is missing or not a role (`JoinRequestService` falls back the same way).
 */
export function grantedRole(request: Pick<JoinRequest, 'requestedRole'>): string {
  const role = (request.requestedRole ?? '').toUpperCase();
  return GRANTABLE.has(role) ? role : 'CASHIER';
}

export interface RequestsView {
  pending: JoinRequest[];
  done: JoinRequest[];
}

/** Pending (newest first), then the ones already decided (most recently decided first). */
export function requestsView(requests: readonly JoinRequest[]): RequestsView {
  const time = (s: string | null | undefined) => Date.parse(s ?? '') || 0;
  return {
    pending: requests
      .filter((r) => r.status === 'PENDING')
      .sort((a, b) => time(b.createdAt) - time(a.createdAt)),
    done: requests
      .filter((r) => r.status !== 'PENDING')
      .sort((a, b) => time(b.reviewedAt ?? b.createdAt) - time(a.reviewedAt ?? a.createdAt)),
  };
}

// --- invite form ---

export const INVITE_ROLES: readonly InviteRole[] = ['CASHIER', 'MANAGER', 'ADMIN'];

/** What each role may do by default (`RbacService.defaultModulesForRole`). */
export const ROLE_LINE: Record<InviteRole, StringId> = {
  CASHIER: 'invite.cashierLine',
  MANAGER: 'invite.managerLine',
  ADMIN: 'invite.adminLine',
};

/** The web's own check: not empty and shaped like `x@y.z`. The server checks the rest. */
export function inviteEmailError(email: string): string | undefined {
  const text = email.trim();
  if (!text) return t('invite.emailMissing');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return t('invite.emailBad');
  return undefined;
}

/**
 * The sentence for a failed invite. Every refusal is the server's text, except "User not found
 * with email: …" (404), which does not say what to do.
 */
export function inviteFailureText(error: unknown): string | null {
  if (isServerRefusal(error) && error.status === 404) return t('invite.noAccount');
  return null;
}

/** A refusal about seats (402 `SEAT_LIMIT_REACHED`): the screen offers My Plan. */
export function isSeatLimit(error: unknown): boolean {
  return isServerRefusal(error) && error.status === 402 && error.code === 'SEAT_LIMIT_REACHED';
}
