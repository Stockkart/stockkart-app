/**
 * Who is signed in and which shop they work in, as one small state machine the whole app reads.
 *
 * ```text
 * starting ──(stored token + shop)──────────────────────────────▶ ready
 *    │                                                              ▲
 *    ├─(stored token, no shop)──▶ loading shops ─(one)──────────────┤
 *    │                               │   └─(several)─▶ pickShop ─────┤
 *    │                               └─(none)──▶ noShop              │
 *    └─(nothing stored)──▶ signedOut ─(signIn)─▶ loading shops       │
 * ready ─(Switch shop)─▶ pickShop        any ─(401 / Sign out)─▶ signedOut
 * ```
 *
 * The shop's vertical (`GET /shops/me/schema`) is read when a shop is chosen and stored with it:
 * it is the `businessType` of every bill. Pure apart from the injected client and store.
 */
import type { LoginRequest, SessionUser, ShopMembership } from '../api/contracts';
import type { ShopClient } from '../api/shopClient';
import { activeShopOf, type ActiveShop, type SessionStore } from './sessionStore';

export type SessionState =
  | { phase: 'starting' }
  | { phase: 'signedOut'; expired: boolean }
  | { phase: 'loadingShops'; user: SessionUser }
  | { phase: 'noShop'; user: SessionUser }
  | {
      phase: 'pickShop';
      user: SessionUser;
      shops: ShopMembership[];
      /** The shop open before Switch shop, so the picker can go back to it. */
      current: ActiveShop | null;
      /** The shop list or the chosen shop could not be loaded. */
      error: unknown;
    }
  | { phase: 'ready'; user: SessionUser; shop: ActiveShop };

export interface SessionController {
  state(): SessionState;
  subscribe(listener: (state: SessionState) => void): () => void;
  /** The token for request headers, or null. */
  token(): string | null;
  /** The shop for the `X-Shop-Id` header, or null. */
  shopId(): string | null;
  start(): Promise<void>;
  /** Throws the client's error (wrong password, not reachable) and stays signed out. */
  signIn(request: LoginRequest): Promise<void>;
  chooseShop(shop: ShopMembership): Promise<void>;
  /** Reloads the shop list (Retry on the picker, or Switch shop from More). */
  showShops(): Promise<void>;
  /** Back from the picker to the shop that was open. */
  keepCurrentShop(): void;
  signOut(): Promise<void>;
  /** A signed-in call got 401. */
  sessionEnded(): void;
}

export interface SessionDeps {
  client: Pick<ShopClient, 'login' | 'logout' | 'myShops' | 'setActiveShop' | 'shopSchema'>;
  store: Pick<SessionStore, 'load' | 'saveSignIn' | 'saveShop' | 'clearSession'>;
  onError?: (context: string, error: unknown) => void;
}

export function createSessionController(deps: SessionDeps): SessionController {
  const { client, store } = deps;
  const report = deps.onError ?? ((context, error) => console.warn(`[session] ${context}`, error));
  const listeners = new Set<(state: SessionState) => void>();
  let state: SessionState = { phase: 'starting' };
  let token: string | null = null;
  /** The shop the headers name: the active one, or the one being chosen. */
  let headerShopId: string | null = null;

  function set(next: SessionState) {
    state = next;
    for (const listener of [...listeners]) listener(next);
  }

  async function loadShops(user: SessionUser, current: ActiveShop | null) {
    set({ phase: 'loadingShops', user });
    let shops: ShopMembership[];
    try {
      shops = await client.myShops();
    } catch (error) {
      if (token === null) return; // the 401 already signed out
      set({ phase: 'pickShop', user, shops: [], current, error });
      return;
    }
    if (token === null) return;
    if (shops.length === 0) {
      set({ phase: 'noShop', user });
    } else if (shops.length === 1 && current === null) {
      await choose(user, shops[0], shops, current);
    } else {
      set({ phase: 'pickShop', user, shops, current, error: null });
    }
  }

  async function choose(
    user: SessionUser,
    membership: ShopMembership,
    shops: ShopMembership[],
    current: ActiveShop | null,
  ) {
    const previous = headerShopId;
    headerShopId = membership.shopId;
    try {
      await client.setActiveShop(membership.shopId);
      const schema = await client.shopSchema();
      const shop = activeShopOf(membership, schema?.verticalId ?? '');
      await store.saveShop(shop);
      set({ phase: 'ready', user, shop });
    } catch (error) {
      headerShopId = previous;
      if (token === null) return;
      set({ phase: 'pickShop', user, shops, current, error });
    }
  }

  async function endLocally(expired: boolean) {
    token = null;
    headerShopId = null;
    set({ phase: 'signedOut', expired });
    try {
      await store.clearSession();
    } catch (error) {
      report('clear', error);
    }
  }

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    token: () => token,
    shopId: () => headerShopId,

    async start() {
      let stored = null;
      try {
        stored = await store.load();
      } catch (error) {
        report('load', error);
      }
      if (!stored) {
        set({ phase: 'signedOut', expired: false });
        return;
      }
      token = stored.token;
      if (stored.shop) {
        headerShopId = stored.shop.shopId;
        set({ phase: 'ready', user: stored.user, shop: stored.shop });
        return;
      }
      await loadShops(stored.user, null);
    },

    async signIn(request) {
      const answer = await client.login(request);
      token = answer.accessToken;
      headerShopId = null;
      await store.saveSignIn(answer.accessToken, answer.user);
      await loadShops(answer.user, null);
    },

    async chooseShop(membership) {
      if (state.phase !== 'pickShop') return;
      const { user, shops, current } = state;
      if (current && current.shopId === membership.shopId) {
        set({ phase: 'ready', user, shop: current });
        return;
      }
      set({ phase: 'loadingShops', user });
      await choose(user, membership, shops, current);
    },

    async showShops() {
      if (state.phase === 'ready') {
        await loadShops(state.user, state.shop);
      } else if (state.phase === 'pickShop' || state.phase === 'noShop') {
        await loadShops(state.user, state.phase === 'pickShop' ? state.current : null);
      }
    },

    keepCurrentShop() {
      if (state.phase === 'pickShop' && state.current) {
        headerShopId = state.current.shopId;
        set({ phase: 'ready', user: state.user, shop: state.current });
      }
    },

    async signOut() {
      const user = state.phase === 'starting' || state.phase === 'signedOut' ? null : state.user;
      const sent = token;
      if (user && sent) {
        // Best effort: a sign-out that cannot reach the server still signs out here.
        await client.logout({ userId: user.userId, accessToken: sent }).catch(() => undefined);
      }
      await endLocally(false);
    },

    sessionEnded() {
      if (token === null) return;
      void endLocally(true);
    },
  };
}
