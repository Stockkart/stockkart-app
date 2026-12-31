import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { JoinRequest, ShopAccess } from '../../api/contracts';
import { ServerRefusal } from '../../api/transport';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { InviteScreen } from './InviteScreen';
import { InvitationsForYou, MyInvitationsScreen } from './MyInvitationsScreen';
import { TeamScreen } from './TeamScreen';

const MEMBERS = [
  { userId: 'o', name: 'Rakesh Sharma', email: 'r@shop.in', role: 'OWNER', active: true },
  { userId: 'm', name: 'Ravi Kumar', email: 'ravi@mail.com', role: 'MANAGER', active: true },
  {
    userId: 'w',
    name: 'Mohan',
    email: null,
    role: 'WORKER',
    active: true,
    linkedEmployeeCode: 'EMP-014',
  },
];

const REQUEST: JoinRequest = {
  requestId: 'r1',
  shopId: 's1',
  userId: 'u9',
  userName: 'Sita Devi',
  userEmail: 'sita@mail.com',
  requestedRole: 'ADMIN',
  status: 'PENDING',
  message: 'I run the evening shift',
  createdAt: '2026-12-29T05:00:00Z',
};

const MANAGER: ShopAccess = {
  role: 'MANAGER',
  owner: false,
  team: {
    manageInvitations: true,
    manageJoinRequests: true,
    manageShopUsers: true,
    viewMyInvitations: true,
  },
};

describe('Team', () => {
  it('the owner sees people, invites and requests, and approves a request after a sheet naming the role', async () => {
    route.params = { start: 'requests' };
    const client = fakeClient({
      shopMembers: async () => MEMBERS,
      joinRequests: async () => [REQUEST],
      processJoinRequest: async () => ({
        requestId: 'r1',
        shopId: 's1',
        status: 'APPROVED',
        reviewedAt: null,
      }),
    });
    renderScreen(<TeamScreen />, { client });
    expect(await screen.findByTestId('team-tabs-people')).toBeTruthy();
    expect(screen.getByTestId('team-tabs-invites')).toBeTruthy();
    const card = await screen.findByTestId('team-request-r1');
    expect(card.textContent).toContain('Wants to join as Admin');
    expect(card.textContent).toContain('"I run the evening shift"');
    fireEvent.click(screen.getByTestId('team-request-r1-approve'));
    const sheet = await screen.findByTestId('team-decide-sheet');
    expect(sheet.textContent).toContain('Sita Devi will join as Admin. Approve?');
    expect(client.processJoinRequest).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('team-decide-sheet-confirm'));
    await waitFor(() => expect(client.processJoinRequest).toHaveBeenCalledWith('r1', 'ACCEPT'));
    expect(screen.getByTestId('team-invite')).toBeTruthy();
  });

  it('people: staff with their role here, workers apart', async () => {
    const client = fakeClient({ shopMembers: async () => MEMBERS });
    renderScreen(<TeamScreen />, { client });
    expect((await screen.findByTestId('team-person-m')).textContent).toContain('Manager');
    expect(screen.getByTestId('team-worker-w').textContent).toContain('Employee EMP-014');
    fireEvent.click(screen.getByTestId('team-invite'));
    expect(navigation.navigate).toHaveBeenCalledWith('Invite');
  });

  it('a manager sees people only: no invite, and invitations and requests are never asked for', async () => {
    const client = fakeClient({
      shopAccess: async () => MANAGER,
      shopMembers: async () => MEMBERS,
    });
    route.params = { start: 'requests' };
    renderScreen(<TeamScreen />, { client });
    expect(await screen.findByTestId('team-person-m')).toBeTruthy();
    expect(screen.queryByTestId('team-tabs')).toBeNull();
    expect(screen.queryByTestId('team-invite')).toBeNull();
    expect(client.joinRequests).not.toHaveBeenCalled();
    expect(client.shopInvitations).not.toHaveBeenCalled();
  });

  it('a cashier is told who can see the team, and nothing is called', async () => {
    const client = fakeClient({
      shopAccess: async () => ({
        role: 'CASHIER',
        owner: false,
        team: {
          ...MANAGER.team!,
          manageShopUsers: false,
          manageInvitations: false,
          manageJoinRequests: false,
        },
      }),
    });
    renderScreen(<TeamScreen />, { client });
    expect(await screen.findByTestId('team-not-allowed')).toBeTruthy();
    expect(client.shopMembers).not.toHaveBeenCalled();
  });
});

describe('Invite someone', () => {
  it('sends the email and role', async () => {
    const client = fakeClient({
      sendInvitation: async () => ({
        invitationId: 'i1',
        shopId: 's1',
        inviteeEmail: 'ravi@mail.com',
        role: 'MANAGER',
        status: 'PENDING',
        createdAt: null,
        expiresAt: null,
      }),
    });
    renderScreen(<InviteScreen />, { client });
    fireEvent.click(screen.getByTestId('invite-send'));
    expect(screen.getByTestId('invite').textContent).toContain('Enter their email.');
    fireEvent.change(screen.getByTestId('invite-email-input'), {
      target: { value: 'Ravi@Mail.com' },
    });
    fireEvent.click(screen.getByTestId('invite-role-MANAGER'));
    expect(screen.getByTestId('invite-role-line').textContent).toContain('Manager');
    fireEvent.click(screen.getByTestId('invite-send'));
    await waitFor(() =>
      expect(client.sendInvitation).toHaveBeenCalledWith({
        inviteeEmail: 'Ravi@Mail.com',
        role: 'MANAGER',
      }),
    );
    expect((await screen.findByTestId('invite-sent')).textContent).toContain('ravi@mail.com');
  });

  it('no account: says what to do; a full plan offers My Plan', async () => {
    const client = fakeClient({
      sendInvitation: async () => {
        throw new ServerRefusal(404, 'User not found with email: x@y.in');
      },
    });
    renderScreen(<InviteScreen />, { client });
    fireEvent.change(screen.getByTestId('invite-email-input'), { target: { value: 'x@y.in' } });
    fireEvent.click(screen.getByTestId('invite-send'));
    expect((await screen.findByTestId('invite-error')).textContent).toContain('sign up first');

    client.sendInvitation.mockImplementation(async () => {
      throw new ServerRefusal(402, 'Your plan allows 1 user(s).', 'SEAT_LIMIT_REACHED');
    });
    fireEvent.click(screen.getByTestId('invite-send'));
    fireEvent.click(await screen.findByTestId('invite-error-action'));
    expect(navigation.navigate).toHaveBeenCalledWith('MyPlan');
  });
});

describe('My Invitations', () => {
  const INVITE = {
    invitationId: 'i7',
    shopId: 's2',
    shopName: 'Gupta Kirana',
    inviterName: 'Anil Gupta',
    inviteeEmail: 'r@shop.in',
    role: 'CASHIER',
    status: 'PENDING' as const,
    createdAt: '2026-12-20T00:00:00Z',
    expiresAt: '2099-01-03T00:00:00Z',
  };

  it('accepting opens the shop list', async () => {
    const client = fakeClient({
      myInvitations: async () => [INVITE],
      acceptInvitation: async () => ({
        invitationId: 'i7',
        shopId: 's2',
        userId: 'u1',
        role: 'CASHIER',
        acceptedAt: null,
      }),
    });
    const { session } = renderScreen(<MyInvitationsScreen />, { client });
    expect((await screen.findByTestId('my-invites-i7')).textContent).toContain('Gupta Kirana');
    fireEvent.click(screen.getByTestId('my-invites-i7-accept'));
    await waitFor(() => expect(client.acceptInvitation).toHaveBeenCalledWith('i7'));
    await waitFor(() => expect(session.showShops).toHaveBeenCalled());
  });

  it('the shop picker block draws nothing without an open invitation', async () => {
    const client = fakeClient({
      myInvitations: async () => [{ ...INVITE, status: 'ACCEPTED' as const }],
    });
    renderScreen(<InvitationsForYou />, { client, bill: false });
    await waitFor(() => expect(client.myInvitations).toHaveBeenCalled());
    expect(screen.queryByTestId('invites-for-you')).toBeNull();
  });
});
