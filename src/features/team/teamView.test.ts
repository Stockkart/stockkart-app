import { describe, expect, it } from 'vitest';

import type { Invitation, JoinRequest, ShopAccess } from '../../api/contracts';
import { ServerRefusal } from '../../api/transport';
import {
  grantedRole,
  inviteEmailError,
  inviteFailureText,
  inviteRows,
  inviteStatus,
  isSeatLimit,
  openInvitations,
  peopleView,
  requestsView,
  startTab,
  teamTabs,
} from './teamView';

const NOW = Date.parse('2026-12-31T00:00:00Z');

const owner: ShopAccess = { role: 'OWNER', owner: true };
const manager: ShopAccess = {
  role: 'MANAGER',
  owner: false,
  team: {
    manageInvitations: true,
    manageJoinRequests: true,
    manageShopUsers: true,
    viewMyInvitations: true,
  },
};
const cashier: ShopAccess = {
  role: 'CASHIER',
  owner: false,
  team: {
    manageInvitations: false,
    manageJoinRequests: false,
    manageShopUsers: false,
    viewMyInvitations: true,
  },
};

function invite(over: Partial<Invitation>): Invitation {
  return {
    invitationId: 'i1',
    shopId: 's1',
    inviteeEmail: 'ravi@mail.com',
    role: 'CASHIER',
    status: 'PENDING',
    createdAt: '2026-12-20T00:00:00Z',
    expiresAt: '2027-01-03T00:00:00Z',
    ...over,
  };
}

describe('team tabs', () => {
  it('invites and requests are the owner only (the server refuses everyone else)', () => {
    expect(teamTabs(owner)).toEqual(['people', 'invites', 'requests']);
    expect(teamTabs(manager)).toEqual(['people']);
    expect(teamTabs(cashier)).toEqual([]);
    expect(teamTabs(null)).toEqual([]);
  });

  it('opens the asked tab only when allowed', () => {
    expect(startTab(['people', 'invites', 'requests'], 'requests')).toBe('requests');
    expect(startTab(['people'], 'requests')).toBe('people');
    expect(startTab([], 'people')).toBeNull();
  });
});

describe('people', () => {
  it('owners first, active before inactive; workers apart with their employee code', () => {
    const view = peopleView([
      { userId: 'c', name: 'Zara', email: 'z@m.in', role: 'CASHIER', active: true },
      { userId: 'x', name: 'Amit', email: 'a@m.in', role: 'MANAGER', active: false },
      { userId: 'o', name: 'Rakesh', email: 'r@m.in', role: 'OWNER', active: true },
      {
        userId: 'w',
        name: 'Mohan',
        email: null,
        role: 'WORKER',
        active: true,
        linkedEmployeeCode: 'EMP-014',
      },
      { userId: 'w2', name: null, email: 'sita@m.in', role: 'WORKER', active: true },
    ]);
    expect(view.staff.map((p) => p.userId)).toEqual(['o', 'c', 'x']);
    expect(view.staff[0]).toMatchObject({ role: 'Owner', owner: true, line: 'r@m.in' });
    expect(view.workers.map((w) => [w.name, w.line])).toEqual([
      ['Mohan', 'Employee EMP-014'],
      ['sita@m.in', 'Not linked to an employee'],
    ]);
    expect(view.total).toBe(5);
    expect(view.active).toBe(4);
  });
});

describe('invitations', () => {
  it('a pending invitation past its expiry reads as Expired', () => {
    expect(inviteStatus(invite({ expiresAt: '2026-12-30T00:00:00Z' }), NOW)).toBe('EXPIRED');
    expect(inviteStatus(invite({}), NOW)).toBe('PENDING');
  });

  it('pending first, then accepted; newest first; the line says role and date', () => {
    const rows = inviteRows(
      [
        invite({ invitationId: 'a', status: 'ACCEPTED', acceptedAt: '2026-12-22T00:00:00Z' }),
        invite({ invitationId: 'p1', createdAt: '2026-12-10T00:00:00Z' }),
        invite({ invitationId: 'p2', inviteeName: 'Ravi', role: 'MANAGER' }),
      ],
      NOW,
    );
    expect(rows.map((r) => r.id)).toEqual(['p2', 'p1', 'a']);
    expect(rows[0]).toMatchObject({
      who: 'Ravi',
      line: 'ravi@mail.com\u00a0· Manager\u00a0· Expires 3\u00a0Jan\u00a02027',
      statusLabel: 'Pending',
    });
    expect(rows[2].line).toBe('Cashier\u00a0· Joined 22\u00a0Dec\u00a02026');
  });

  it('only invitations that can still be accepted are offered to me', () => {
    expect(
      openInvitations(
        [
          invite({}),
          invite({ invitationId: 'old', expiresAt: '2026-01-01T00:00:00Z' }),
          invite({ invitationId: 'acc', status: 'ACCEPTED' }),
        ],
        NOW,
      ).map((i) => i.invitationId),
    ).toEqual(['i1']);
  });
});

describe('join requests', () => {
  const req = (over: Partial<JoinRequest>): JoinRequest => ({
    requestId: 'r1',
    shopId: 's1',
    userId: 'u1',
    requestedRole: 'ADMIN',
    status: 'PENDING',
    createdAt: '2026-12-20T00:00:00Z',
    ...over,
  });

  it('approving gives the role asked for, Cashier when it is not a role', () => {
    expect(grantedRole(req({}))).toBe('ADMIN');
    expect(grantedRole(req({ requestedRole: 'boss' }))).toBe('CASHIER');
    expect(grantedRole(req({ requestedRole: null }))).toBe('CASHIER');
  });

  it('pending newest first, then the decided ones', () => {
    const view = requestsView([
      req({ requestId: 'old', createdAt: '2026-12-01T00:00:00Z' }),
      req({ requestId: 'done', status: 'APPROVED', reviewedAt: '2026-12-25T00:00:00Z' }),
      req({ requestId: 'new' }),
    ]);
    expect(view.pending.map((r) => r.requestId)).toEqual(['new', 'old']);
    expect(view.done.map((r) => r.requestId)).toEqual(['done']);
  });
});

describe('invite form', () => {
  it('checks the email the way the web does', () => {
    expect(inviteEmailError('')).toBe('Enter their email.');
    expect(inviteEmailError('ravi')).toBe('Enter an email like name@mail.com.');
    expect(inviteEmailError(' ravi@mail.com ')).toBeUndefined();
  });

  it('rewords only "user not found"; knows the seat limit', () => {
    expect(inviteFailureText(new ServerRefusal(404, 'User not found with email: x'))).toContain(
      'sign up first',
    );
    expect(
      inviteFailureText(new ServerRefusal(409, 'User is already a member of this shop')),
    ).toBeNull();
    expect(
      isSeatLimit(new ServerRefusal(402, 'Your plan allows 1 user(s).', 'SEAT_LIMIT_REACHED')),
    ).toBe(true);
    expect(isSeatLimit(new ServerRefusal(402, 'expired'))).toBe(false);
  });
});
