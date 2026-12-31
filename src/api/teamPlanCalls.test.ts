import { describe, expect, it, vi } from 'vitest';

import { createShopClient, isPlanExpiredRefusal } from './shopClient';
import { NotAuthenticated, ServerRefusal, type Transport } from './transport';

interface Sent {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

function setup(answer: (sent: Sent) => unknown = () => ({})) {
  const sent: Sent[] = [];
  const transport: Transport = {
    async send<T>(method: string, url: string, headers: Record<string, string>, body: unknown) {
      const call = { method, url, headers, body };
      sent.push(call);
      const value = answer(call);
      if (value instanceof Error) throw value;
      return value as T;
    },
  };
  const onSessionEnded = vi.fn();
  const onPlanExpired = vi.fn();
  const client = createShopClient({
    transport,
    baseUrl: 'https://api.test/api/v1',
    token: () => 'tok',
    shopId: () => 'aaaaaaaaaaaaaaaaaaaaaaaa',
    onSessionEnded,
    onPlanExpired,
  });
  return { client, sent, onSessionEnded, onPlanExpired };
}

const SHOP = 'aaaaaaaaaaaaaaaaaaaaaaaa';

describe('wave 6 calls', () => {
  it('team paths carry the same shop in the path and X-Shop-Id, and unwrap data.data', async () => {
    const { client, sent } = setup(() => ({ data: [{ userId: 'u1' }] }));
    expect(await client.shopMembers()).toEqual([{ userId: 'u1' }]);
    await client.shopInvitations();
    await client.joinRequests();
    await client.myInvitations();
    expect(sent.map((s) => `${s.method} ${s.url.replace('https://api.test/api/v1', '')}`)).toEqual([
      `GET /shops/${SHOP}/users`,
      `GET /shops/${SHOP}/invitations`,
      `GET /shops/join-requests?shopId=${SHOP}`,
      'GET /users/invitations',
    ]);
    expect(sent[0].headers['X-Shop-Id']).toBe(SHOP);
  });

  it('an empty answer is an empty list', async () => {
    const { client } = setup(() => null);
    expect(await client.shopMembers()).toEqual([]);
    expect(await client.plans()).toEqual([]);
    expect(await client.wallet()).toEqual({
      availableBalance: 0,
      reservedBalance: 0,
      outstandingClawback: 0,
      entries: [],
    });
  });

  it('sending an invitation: trimmed email; a 401 (not the owner) is a refusal, not a sign-out', async () => {
    const { client, sent, onSessionEnded } = setup(
      () => new NotAuthenticated('User does not have owner access to this shop'),
    );
    const error = await client
      .sendInvitation({ inviteeEmail: ' ravi@mail.com ', role: 'MANAGER' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServerRefusal);
    expect((error as ServerRefusal).status).toBe(401);
    expect((error as Error).message).toBe('User does not have owner access to this shop');
    expect(onSessionEnded).not.toHaveBeenCalled();
    expect(sent[0]).toMatchObject({
      method: 'POST',
      url: `https://api.test/api/v1/shops/${SHOP}/invitations`,
      body: { inviteeEmail: 'ravi@mail.com', role: 'MANAGER' },
    });
  });

  it('a 401 elsewhere still ends the session', async () => {
    const { client, onSessionEnded } = setup(() => new NotAuthenticated('Token expired'));
    await expect(client.planStatus()).rejects.toThrow('Token expired');
    expect(onSessionEnded).toHaveBeenCalledTimes(1);
  });

  it('join request, accept, profile save', async () => {
    const { client, sent } = setup(() => ({}));
    await client.processJoinRequest('r 1', 'ACCEPT');
    await client.acceptInvitation('i1');
    await client.updateActiveShop({ tagline: '' });
    expect(
      sent.map((s) => [s.method, s.url.replace('https://api.test/api/v1', ''), s.body]),
    ).toEqual([
      ['POST', '/shops/join-requests/r%201/process', { action: 'ACCEPT' }],
      ['POST', '/invitations/i1/accept', {}],
      ['PATCH', '/shops/active-shop', { tagline: '' }],
    ]);
  });

  it('the plan-expired 402 (no code) is reported; a plan-limit 402 (with a code) is not', async () => {
    const expired = setup(() => new ServerRefusal(402, 'Your plan or trial has expired.'));
    await expect(expired.client.dashboard()).rejects.toThrow('expired');
    expect(expired.onPlanExpired).toHaveBeenCalledTimes(1);

    const seat = setup(
      () => new ServerRefusal(402, 'Your plan allows 1 user(s).', 'SEAT_LIMIT_REACHED'),
    );
    await expect(
      seat.client.sendInvitation({ inviteeEmail: 'a@b.in', role: 'CASHIER' }),
    ).rejects.toThrow();
    expect(seat.onPlanExpired).not.toHaveBeenCalled();

    expect(isPlanExpiredRefusal(new ServerRefusal(402, 'x'))).toBe(true);
    expect(isPlanExpiredRefusal(new ServerRefusal(402, 'x', 'FEATURE_NOT_IN_PLAN'))).toBe(false);
    expect(isPlanExpiredRefusal(new ServerRefusal(400, 'x'))).toBe(false);
  });
});
