import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ShopAccess } from '../../api/contracts';
import type { AccessAdmin, MemberAccess } from '../../api/setupContracts';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import {
  isOwnerViewer,
  lockedReason,
  moduleRows,
  modulesChanged,
  modulesOf,
  roleChoices,
  roleQuestion,
} from './memberView';
import { TeamMemberScreen } from './TeamMemberScreen';
import { TeamScreen } from './TeamScreen';

const member = (over: Partial<MemberAccess> = {}): MemberAccess => ({
  userId: 'm',
  name: 'Ravi Kumar',
  email: 'ravi@mail.com',
  role: 'CASHIER',
  relationship: 'INVITED',
  active: true,
  joinedAt: '2026-12-01T05:00:00Z',
  permissions: { modules: { analytics: true } },
  effectiveAccess: { modules: { analytics: true, accounting: false, hr: true, taxes: false } },
  ...over,
});

const ADMIN: AccessAdmin = {
  productSearchEditMode: 'FULL_EDIT',
  members: [
    member({ userId: 'u1', name: 'Rakesh Sharma', role: 'OWNER', relationship: 'OWNER' }),
    member(),
  ],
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

describe('memberView', () => {
  it('only the owner manages members', () => {
    expect(isOwnerViewer({ role: 'OWNER', owner: true, canManageAccess: true })).toBe(true);
    expect(isOwnerViewer(MANAGER)).toBe(false);
    expect(isOwnerViewer(null)).toBe(false);
  });

  it('the owner, yourself, Team app logins and switched-off people cannot be changed', () => {
    expect(lockedReason(member({ relationship: 'OWNER' }), 'x')).toContain('owner');
    expect(lockedReason(member({ role: 'OWNER', relationship: null }), 'x')).toContain('owner');
    expect(lockedReason(member(), 'm')).toContain('This is you');
    expect(lockedReason(member({ role: 'WORKER' }), 'x')).toContain('Team app');
    expect(lockedReason(member({ role: 'SUPER_USER' }), 'x')).not.toBeNull();
    expect(lockedReason(member({ active: false }), 'x')).toContain('switched off');
    expect(lockedReason(member(), 'x')).toBeNull();
  });

  it('a role can only become Cashier, Manager or Admin, never Owner', () => {
    expect(roleChoices(member({ role: 'CASHIER' }))).toEqual(['MANAGER', 'ADMIN']);
    expect(roleChoices(member({ role: 'ADMIN' }))).toEqual(['CASHIER', 'MANAGER']);
    expect(roleQuestion(member(), 'MANAGER')).toBe('Make Ravi Kumar Manager?');
  });

  it('reads the switches as stored, else as in effect; HR is on when nothing says otherwise', () => {
    const modules = modulesOf(member({ effectiveAccess: { modules: { accounting: true } } }));
    expect(modules).toMatchObject({ analytics: true, accounting: true, hr: true, taxes: false });
    expect(modulesChanged(modules, { ...modules, taxes: true })).toBe(true);
    expect(modulesChanged(modules, { ...modules })).toBe(false);
  });

  it('per-field product editing hides the product switch', () => {
    expect(moduleRows('FULL_EDIT').map((r) => r.key)).toContain('productSearchEdit');
    expect(moduleRows('PERMISSION_BASED').map((r) => r.key)).not.toContain('productSearchEdit');
  });
});

describe('TeamMemberScreen', () => {
  it('the owner changes a role after a confirm that names the person and the role', async () => {
    route.params = { userId: 'm' };
    const client = fakeClient({
      accessAdmin: async () => ADMIN,
      changeMemberRole: async () => undefined,
    });
    renderScreen(<TeamMemberScreen />, { client });
    expect((await screen.findByTestId('member-name')).textContent).toBe('Ravi Kumar');
    fireEvent.click(screen.getByTestId('member-change-role'));
    // Owner is never offered.
    expect(screen.queryByTestId('member-role-sheet-option-OWNER')).toBeNull();
    expect(screen.queryByTestId('member-role-sheet-option-CASHIER')).toBeNull();
    fireEvent.click(screen.getByTestId('member-role-sheet-option-MANAGER'));
    expect(client.changeMemberRole).not.toHaveBeenCalled();
    expect(screen.getByTestId('member-role-confirm').textContent).toContain(
      'Make Ravi Kumar Manager?',
    );
    fireEvent.click(screen.getByTestId('member-role-confirm-confirm'));
    await waitFor(() => expect(client.changeMemberRole).toHaveBeenCalledWith('m', 'MANAGER'));
    expect((await screen.findByTestId('member-notice')).textContent).toContain(
      'Ravi Kumar is now Manager.',
    );
  });

  it('saves the whole set of switches once, and says when nothing changed', async () => {
    route.params = { userId: 'm' };
    const client = fakeClient({
      accessAdmin: async () => ADMIN,
      saveMemberModules: async () => member(),
    });
    renderScreen(<TeamMemberScreen />, { client });
    await screen.findByTestId('member-module-accounting');
    fireEvent.click(screen.getByTestId('member-save'));
    expect(screen.getByTestId('member-notice').textContent).toBe('Nothing was changed.');
    expect(client.saveMemberModules).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('member-module-accounting'));
    fireEvent.click(screen.getByTestId('member-save'));
    await waitFor(() => expect(client.saveMemberModules).toHaveBeenCalledTimes(1));
    expect(client.saveMemberModules.mock.calls[0]).toEqual([
      'm',
      {
        accounting: true,
        analytics: true,
        mis: false,
        taxes: false,
        stockCorrection: false,
        marketing: false,
        paymentPlan: false,
        productSearchEdit: false,
        rateRulesEdit: false,
        hr: true,
      },
    ]);
  });

  it("the owner's own access shows why it cannot be changed, with no controls", async () => {
    route.params = { userId: 'u1' };
    const client = fakeClient({ accessAdmin: async () => ADMIN });
    renderScreen(<TeamMemberScreen />, { client });
    expect((await screen.findByTestId('member-locked')).textContent).toContain('owner');
    expect(screen.queryByTestId('member-change-role')).toBeNull();
    expect(screen.queryByTestId('member-save')).toBeNull();
  });

  it('a manager is told it is for the owner, and the server is not asked', async () => {
    route.params = { userId: 'm' };
    const client = fakeClient({ shopAccess: async () => MANAGER });
    renderScreen(<TeamMemberScreen />, { client });
    expect(await screen.findByTestId('member-owner-only')).toBeTruthy();
    expect(client.accessAdmin).not.toHaveBeenCalled();
  });
});

describe('Team people → member', () => {
  const MEMBERS = [
    { userId: 'o', name: 'Rakesh Sharma', email: 'r@shop.in', role: 'OWNER', active: true },
    { userId: 'm', name: 'Ravi Kumar', email: 'ravi@mail.com', role: 'MANAGER', active: true },
  ];

  it('for the owner a person opens their page; the owner row does not', async () => {
    const client = fakeClient({ shopMembers: async () => MEMBERS });
    renderScreen(<TeamScreen />, { client });
    fireEvent.click(await screen.findByTestId('team-person-m'));
    expect(navigation.navigate).toHaveBeenCalledWith('TeamMember', { userId: 'm' });
    navigation.navigate.mockClear();
    fireEvent.click(screen.getByTestId('team-person-o'));
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it('for a manager the rows do nothing', async () => {
    const client = fakeClient({
      shopMembers: async () => MEMBERS,
      shopAccess: async () => MANAGER,
    });
    renderScreen(<TeamScreen />, { client });
    fireEvent.click(await screen.findByTestId('team-person-m'));
    expect(navigation.navigate).not.toHaveBeenCalled();
    expect(screen.queryByTestId('team-people-hint')).toBeNull();
  });
});
