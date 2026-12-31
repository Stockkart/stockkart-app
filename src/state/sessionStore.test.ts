import { describe, expect, it } from 'vitest';

import { activeShopOf, createSessionStore, memoryStorage } from './sessionStore';

const USER = { userId: 'u1', role: 'OWNER', shopId: 's1', name: 'Rakesh' };
const SHOP = { shopId: 's1', shopName: 'Sharma Store', role: 'OWNER', verticalId: 'grocery' };

describe('sessionStore', () => {
  it('loads nothing until a sign-in is saved, then the token, user and shop', async () => {
    const store = createSessionStore(memoryStorage());
    await expect(store.load()).resolves.toBeNull();
    await store.saveSignIn('tok', USER);
    await expect(store.load()).resolves.toEqual({ token: 'tok', user: USER, shop: null });
    await store.saveShop(SHOP);
    await expect(store.load()).resolves.toEqual({ token: 'tok', user: USER, shop: SHOP });
  });

  it('a damaged stored value reads as signed out, never as a crash', async () => {
    const store = createSessionStore(memoryStorage({ 'sk.token': 'tok', 'sk.user': '{not json' }));
    await expect(store.load()).resolves.toBeNull();
  });

  it('sign out removes the session and the open bill but keeps the theme', async () => {
    const storage = memoryStorage();
    const store = createSessionStore(storage);
    await store.saveSignIn('tok', USER);
    await store.saveShop(SHOP);
    await store.saveTheme('dark');
    await store.saveOpenBill('s1', 'p1');
    await store.clearSession();
    await expect(store.load()).resolves.toBeNull();
    await expect(store.openBill('s1')).resolves.toBeNull();
    await expect(store.theme()).resolves.toBe('dark');
    expect([...storage.data.keys()]).toEqual(['sk.theme']);
  });

  it('keeps one open bill per shop, under a key the secure store accepts', async () => {
    const storage = memoryStorage();
    const store = createSessionStore(storage);
    await store.saveOpenBill('s1', 'p1');
    await store.saveOpenBill('s:2', 'p2');
    await expect(store.openBill('s1')).resolves.toBe('p1');
    await expect(store.openBill('s:2')).resolves.toBe('p2');
    for (const key of storage.data.keys()) expect(key).toMatch(/^[A-Za-z0-9._-]+$/);
    await store.saveOpenBill('s1', null);
    await expect(store.openBill('s1')).resolves.toBeNull();
  });

  it('an unknown theme value reads as system', async () => {
    const store = createSessionStore(memoryStorage({ 'sk.theme': 'purple' }));
    await expect(store.theme()).resolves.toBe('system');
  });

  it('activeShopOf keeps the membership and adds the vertical', () => {
    expect(
      activeShopOf(
        { shopId: 's1', shopName: 'Sharma Store', role: 'OWNER', relationship: 'OWNER' },
        'grocery',
      ),
    ).toEqual(SHOP);
  });
});
