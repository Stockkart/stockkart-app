/**
 * Live contract test for the wave 6 screens (team, plan, referrals, shop profile): every request
 * is built with the app's own client and view modules and sent to a real inventory-api, so a path,
 * field or gate the server does not take fails here rather than on a phone. Skipped unless
 * `SHOP_CONTRACT_URL` is set (same variables as `liveStock.contract.test.ts`):
 *
 *   SHOP_CONTRACT_URL=http://127.0.0.1:18110/api/v1 SHOP_CONTRACT_EMAIL=… SHOP_CONTRACT_PASSWORD=… \
 *     SHOP_CONTRACT_SHOP=<shopId> pnpm vitest run src/contract
 *
 * It writes to that shop (two new staff accounts per run, an invitation, a join request, the
 * profile tagline): point it at a throwaway stack only.
 */
import { describe, expect, it } from 'vitest';

import { createShopClient, type ShopClient } from '../api/shopClient';
import { createTransport, isServerRefusal, ServerRefusal } from '../api/transport';
import { currentPlan, featureRows, planCards, usageRows } from '../features/plan/planView';
import { formOf, updateRequest } from '../features/profile/profileView';
import {
  grantedRole,
  inviteFailureText,
  inviteRows,
  openInvitations,
  peopleView,
  requestsView,
  teamTabs,
} from '../features/team/teamView';

const URL_ = process.env.SHOP_CONTRACT_URL;
const live = URL_ ? describe : describe.skip;
const SHOP = process.env.SHOP_CONTRACT_SHOP ?? '';
const transport = createTransport((input, init) => fetch(input, init));

/** A client signed in as `email`, working in `shopId` (null: no shop yet, the picker). */
function clientFor(shopId: string | null) {
  const session = { token: null as string | null, ended: 0 };
  const client: ShopClient = createShopClient({
    transport,
    baseUrl: URL_ ?? '',
    token: () => session.token,
    shopId: () => shopId,
    onSessionEnded: () => {
      session.ended += 1;
    },
  });
  return {
    client,
    session,
    async signIn(email: string, password: string) {
      session.token = (await client.login({ email, password })).accessToken;
    },
  };
}

/** A fresh staff account (the phone has no sign-up; the web makes these). */
async function newStaff(tag: string) {
  const email = `w6.${tag}.${Date.now().toString(36)}@stockkart.test`;
  const answer = await transport.send<{ accessToken: string }>(
    'POST',
    `${URL_}/auth/signup`,
    {},
    {
      name: `Contract ${tag}`,
      email,
      password: 'Staff#Demo2026',
      phone: '9811122233',
      role: 'CASHIER',
    },
  );
  return { email, token: answer.accessToken };
}

live('inventory-api takes the team, plan and profile requests the app builds', () => {
  async function owner() {
    const o = clientFor(SHOP);
    await o.signIn(process.env.SHOP_CONTRACT_EMAIL ?? '', process.env.SHOP_CONTRACT_PASSWORD ?? '');
    return o;
  }

  it('access carries the team flags; People reads membership roles', async () => {
    const { client } = await owner();
    const access = await client.shopAccess();
    expect(access.owner).toBe(true);
    expect(access.team).toMatchObject({ manageShopUsers: true, manageInvitations: true });
    expect(typeof access.modules?.paymentPlan).toBe('boolean');
    expect(teamTabs(access)).toEqual(['people', 'invites', 'requests']);
    const people = peopleView(await client.shopMembers());
    expect(people.staff[0]).toMatchObject({ owner: true, role: 'Owner' });
  });

  it('invite: a new account gets it, sees it with no shop picked, and accepts it', async () => {
    const o = await owner();
    const staff = await newStaff('invitee');
    const sent = await o.client.sendInvitation({
      inviteeEmail: ` ${staff.email} `,
      role: 'MANAGER',
    });
    expect(sent.status).toBe('PENDING');
    const rows = inviteRows(await o.client.shopInvitations());
    expect(rows.find((r) => r.id === sent.invitationId)?.status).toBe('PENDING');

    const again = await o.client
      .sendInvitation({ inviteeEmail: staff.email, role: 'MANAGER' })
      .catch((e: unknown) => e);
    expect(isServerRefusal(again) && again.status).toBe(409);
    console.log('[contract] second invite refusal:', (again as Error).message);

    const nobody = await o.client
      .sendInvitation({ inviteeEmail: `nobody.${Date.now()}@stockkart.test`, role: 'CASHIER' })
      .catch((e: unknown) => e);
    expect(isServerRefusal(nobody) && nobody.status).toBe(404);
    expect(inviteFailureText(nobody)).toContain('sign up first');

    // The invitee on the shop picker: no X-Shop-Id.
    const invitee = clientFor(null);
    invitee.session.token = staff.token;
    const mine = openInvitations(await invitee.client.myInvitations());
    expect(mine.map((i) => i.invitationId)).toContain(sent.invitationId);
    const accepted = await invitee.client.acceptInvitation(sent.invitationId);
    expect(accepted.shopId).toBe(SHOP);
    expect((await invitee.client.myShops()).map((s) => s.shopId)).toContain(SHOP);
    const members = await o.client.shopMembers();
    expect(members.find((m) => m.email === staff.email)?.role).toBe('MANAGER');
  });

  it('a non-owner sending an invite gets a refusal, not a signed-out session', async () => {
    const o = await owner();
    const staff = await newStaff('manager');
    const sent = await o.client.sendInvitation({ inviteeEmail: staff.email, role: 'MANAGER' });
    const m = clientFor(null);
    m.session.token = staff.token;
    await m.client.acceptInvitation(sent.invitationId);
    const asManager = clientFor(SHOP);
    asManager.session.token = staff.token;
    const access = await asManager.client.shopAccess();
    expect(access.owner).toBe(false);
    expect(teamTabs(access)).toEqual(['people']);
    const refused = await asManager.client
      .sendInvitation({ inviteeEmail: 'x@stockkart.test', role: 'CASHIER' })
      .catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(ServerRefusal);
    expect((refused as ServerRefusal).status).toBe(401);
    expect(asManager.session.ended).toBe(0);
  });

  it('join request: listed with the role asked for, approved, and the person is in People', async () => {
    const o = await owner();
    const staff = await newStaff('joiner');
    await transport.send(
      'POST',
      `${URL_}/shops/join-request`,
      { Authorization: `Bearer ${staff.token}` },
      {
        ownerEmail: process.env.SHOP_CONTRACT_EMAIL,
        shopId: SHOP,
        role: 'MANAGER',
        message: 'contract',
      },
    );
    const view = requestsView(await o.client.joinRequests());
    const request = view.pending.find((r) => r.userEmail === staff.email);
    expect(request).toBeTruthy();
    expect(grantedRole(request!)).toBe('MANAGER');
    const done = await o.client.processJoinRequest(request!.requestId, 'ACCEPT');
    expect(done.status).toBe('APPROVED');
    const members = await o.client.shopMembers();
    expect(members.find((m) => m.email === staff.email)?.role).toBe('MANAGER');
    const twice = await o.client
      .processJoinRequest(request!.requestId, 'REJECT')
      .catch((e: unknown) => e);
    expect(isServerRefusal(twice)).toBe(true);
    console.log('[contract] second decision refusal:', (twice as Error).message);
  });

  it('My Plan: status, plans, entitlements and add-ons read into the screen', async () => {
    const { client } = await owner();
    const [status, plans, entitlements, addOns] = await Promise.all([
      client.planStatus(),
      client.plans(),
      client.entitlements(),
      client.addOnOptions(),
    ]);
    expect(currentPlan(status).name).toBeTruthy();
    expect(usageRows(status, entitlements).length).toBe(4);
    expect(featureRows(entitlements)).toHaveLength(12);
    const cards = planCards(plans, status);
    expect(cards.length).toBeGreaterThan(0);
    expect(Array.isArray(addOns)).toBe(true);
    console.log(
      '[contract] plan cards',
      cards.map((c) => [c.name, c.action, c.button]),
    );
  });

  it('Referrals & Wallet', async () => {
    const { client } = await owner();
    const [summary, rewards, wallet] = await Promise.all([
      client.referralSummary(),
      client.referralRewards(),
      client.wallet(),
    ]);
    expect(typeof summary.resolvedReferrals).toBe('number');
    expect(Array.isArray(rewards.rewards)).toBe(true);
    expect(typeof wallet.availableBalance).toBe('number');
  });

  it('profile: PATCH sets and clears the tagline and keeps the address', async () => {
    const { client } = await owner();
    const before = await client.activeShop();
    const form = formOf(before);
    const set = await client.updateActiveShop(
      updateRequest({ ...form, tagline: 'Fresh every day' }, before),
    );
    expect(set.tagline).toBe('Fresh every day');
    expect(set.location?.city).toBe(before.location?.city);
    const cleared = await client.updateActiveShop(updateRequest({ ...form, tagline: '' }, before));
    expect(cleared.tagline ?? null).toBeNull();
    expect(cleared.location?.pin).toBe(before.location?.pin);
    expect(cleared.location?.country).toBe(before.location?.country);
    if (before.tagline) await client.updateActiveShop({ tagline: before.tagline });
  });
});
