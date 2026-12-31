import { describe, expect, it, vi } from 'vitest';

import type { ShopMembership } from '../api/contracts';
import { NotReachable } from '../api/transport';
import { createSessionController, type SessionDeps } from './sessionController';
import { createSessionStore, memoryStorage } from './sessionStore';

const USER = { userId: 'u1', role: 'OWNER', shopId: 's1', name: 'Rakesh' };
const STORE_A: ShopMembership = {
  shopId: 'a',
  shopName: 'Store A',
  role: 'OWNER',
  relationship: 'OWNER',
};
const STORE_B: ShopMembership = {
  shopId: 'b',
  shopName: 'Cafe B',
  role: 'MANAGER',
  relationship: 'INVITED',
};

function setup(
  shops: ShopMembership[] | Error = [STORE_A],
  verticals: Record<string, string> = { a: 'grocery', b: 'cafe' },
) {
  const store = createSessionStore(memoryStorage());
  let current: string | null = null;
  const client = {
    login: vi.fn(async () => ({ accessToken: 'tok', refreshToken: 'r', user: USER })),
    logout: vi.fn(async () => undefined),
    myShops: vi.fn(async () => {
      if (shops instanceof Error) throw shops;
      return shops;
    }),
    setActiveShop: vi.fn(async (id: string) => {
      current = id;
    }),
    shopSchema: vi.fn(async () => ({ verticalId: verticals[current ?? ''] ?? '' })),
  } satisfies SessionDeps['client'];
  const session = createSessionController({ client, store, onError: () => undefined });
  return { session, store, client };
}

describe('sessionController', () => {
  it('starts signed out with nothing stored', async () => {
    const { session } = setup();
    await session.start();
    expect(session.state()).toEqual({ phase: 'signedOut', expired: false });
    expect(session.token()).toBeNull();
  });

  it('one shop: sign in opens it with its vertical and stores it', async () => {
    const { session, store, client } = setup([STORE_A]);
    await session.start();
    await session.signIn({ email: 'a@b.in', password: 'x' });
    expect(session.state()).toMatchObject({
      phase: 'ready',
      shop: { shopId: 'a', shopName: 'Store A', verticalId: 'grocery' },
    });
    expect(client.setActiveShop).toHaveBeenCalledWith('a');
    expect(session.shopId()).toBe('a');
    expect((await store.load())?.shop?.shopId).toBe('a');
  });

  it('several shops: the picker, then the chosen one', async () => {
    const { session } = setup([STORE_A, STORE_B]);
    await session.signIn({ email: 'a@b.in', password: 'x' });
    expect(session.state()).toMatchObject({
      phase: 'pickShop',
      shops: [STORE_A, STORE_B],
      current: null,
    });
    await session.chooseShop(STORE_B);
    expect(session.state()).toMatchObject({
      phase: 'ready',
      shop: { shopId: 'b', verticalId: 'cafe' },
    });
  });

  it('no shop: the no-shop screen', async () => {
    const { session } = setup([]);
    await session.signIn({ email: 'a@b.in', password: 'x' });
    expect(session.state().phase).toBe('noShop');
  });

  it('a wrong password throws and stores nothing', async () => {
    const { session, store, client } = setup();
    client.login.mockRejectedValueOnce(new Error('Invalid email or password'));
    await session.start();
    await expect(session.signIn({ email: 'a@b.in', password: 'x' })).rejects.toThrow('Invalid');
    expect(session.state().phase).toBe('signedOut');
    await expect(store.load()).resolves.toBeNull();
  });

  it('a stored shop opens straight away on the next start, with no network', async () => {
    const first = setup([STORE_A]);
    await first.session.signIn({ email: 'a@b.in', password: 'x' });
    const again = createSessionController({ client: first.client, store: first.store });
    first.client.myShops.mockClear();
    await again.start();
    expect(again.state()).toMatchObject({ phase: 'ready', shop: { shopId: 'a' } });
    expect(again.token()).toBe('tok');
    expect(again.shopId()).toBe('a');
    expect(first.client.myShops).not.toHaveBeenCalled();
  });

  it('switch shop shows the picker with the open shop, and back keeps it', async () => {
    const { session } = setup([STORE_A, STORE_B]);
    await session.signIn({ email: 'a@b.in', password: 'x' });
    await session.chooseShop(STORE_A);
    await session.showShops();
    expect(session.state()).toMatchObject({ phase: 'pickShop', current: { shopId: 'a' } });
    session.keepCurrentShop();
    expect(session.state()).toMatchObject({ phase: 'ready', shop: { shopId: 'a' } });
  });

  it('a shop list that cannot load shows the picker with the error', async () => {
    const { session } = setup(new NotReachable('TIMEOUT'));
    await session.signIn({ email: 'a@b.in', password: 'x' });
    const state = session.state();
    expect(state.phase).toBe('pickShop');
    expect(state.phase === 'pickShop' && state.error).toBeInstanceOf(NotReachable);
  });

  it('a 401 signs out with the expired flag and clears the store', async () => {
    const { session, store } = setup([STORE_A]);
    await session.signIn({ email: 'a@b.in', password: 'x' });
    session.sessionEnded();
    expect(session.state()).toEqual({ phase: 'signedOut', expired: true });
    expect(session.token()).toBeNull();
    await vi.waitFor(async () => expect(await store.load()).toBeNull());
  });

  it('sign out tells the server, and signs out here even when that fails', async () => {
    const { session, client } = setup([STORE_A]);
    await session.signIn({ email: 'a@b.in', password: 'x' });
    client.logout.mockRejectedValueOnce(new NotReachable('CONNECTION'));
    await session.signOut();
    expect(client.logout).toHaveBeenCalledWith({ userId: 'u1', accessToken: 'tok' });
    expect(session.state()).toEqual({ phase: 'signedOut', expired: false });
  });

  it('tells subscribers about every change', async () => {
    const { session } = setup([STORE_A]);
    const phases: string[] = [];
    session.subscribe((s) => phases.push(s.phase));
    await session.start();
    await session.signIn({ email: 'a@b.in', password: 'x' });
    expect(phases).toEqual(['signedOut', 'loadingShops', 'ready']);
  });
});
