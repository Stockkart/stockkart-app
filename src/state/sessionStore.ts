/**
 * What the app keeps on the phone, all in the phone's secure store (Android Keystore-backed
 * `expo-secure-store`): the session token, who signed in, the shop being worked in, the theme
 * choice, and the id of the open bill per shop (so closing the app does not lose a half-made bill;
 * the bill itself lives on the server).
 *
 * Pure apart from the injected {@link SecureStorage}; `expoSecureStorage` (in `expoStorage.ts`) is
 * the phone's, tests pass `memoryStorage()`.
 */
import type { SessionUser, ShopMembership } from '../api/contracts';
import { isThemeOverride, type ThemeOverride } from '../theme/useTheme';

/** The three calls of `expo-secure-store` the app uses. */
export interface SecureStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

/** The shop being worked in, as `GET /users/me/shops` named it, plus its vertical. */
export interface ActiveShop {
  shopId: string;
  shopName: string;
  role: string;
  /** The shop's `verticalId` (`grocery`, `medical`, `cafe`, …): a bill's `businessType`. */
  verticalId: string;
}

export interface StoredSession {
  token: string;
  user: SessionUser;
  shop: ActiveShop | null;
}

const KEY = {
  token: 'sk.token',
  user: 'sk.user',
  shop: 'sk.shop',
  theme: 'sk.theme',
  openBill: (shopId: string) => `sk.bill.${shopId.replace(/[^A-Za-z0-9._-]/g, '_')}`,
} as const;

export interface SessionStore {
  load(): Promise<StoredSession | null>;
  saveSignIn(token: string, user: SessionUser): Promise<void>;
  saveShop(shop: ActiveShop | null): Promise<void>;
  /** Signs out: token, user and shop go; the theme and nothing else stays. */
  clearSession(): Promise<void>;
  theme(): Promise<ThemeOverride>;
  saveTheme(theme: ThemeOverride): Promise<void>;
  openBill(shopId: string): Promise<string | null>;
  saveOpenBill(shopId: string, purchaseId: string | null): Promise<void>;
}

export function createSessionStore(storage: SecureStorage): SessionStore {
  async function readJson<T>(key: string, valid: (v: unknown) => v is T): Promise<T | null> {
    const raw = await storage.getItemAsync(key);
    if (raw == null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return valid(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  return {
    async load() {
      const token = await storage.getItemAsync(KEY.token);
      const user = await readJson(KEY.user, isSessionUser);
      if (!token || !user) return null;
      const shop = await readJson(KEY.shop, isActiveShop);
      return { token, user, shop };
    },

    async saveSignIn(token, user) {
      await storage.setItemAsync(KEY.user, JSON.stringify(user));
      await storage.setItemAsync(KEY.token, token);
    },

    async saveShop(shop) {
      if (shop) await storage.setItemAsync(KEY.shop, JSON.stringify(shop));
      else await storage.deleteItemAsync(KEY.shop);
    },

    async clearSession() {
      const shop = await readJson(KEY.shop, isActiveShop);
      await storage.deleteItemAsync(KEY.token);
      await storage.deleteItemAsync(KEY.user);
      await storage.deleteItemAsync(KEY.shop);
      if (shop) await storage.deleteItemAsync(KEY.openBill(shop.shopId));
    },

    async theme() {
      const raw = await storage.getItemAsync(KEY.theme);
      return isThemeOverride(raw) ? raw : 'system';
    },

    async saveTheme(theme) {
      await storage.setItemAsync(KEY.theme, theme);
    },

    openBill: (shopId) => storage.getItemAsync(KEY.openBill(shopId)),

    async saveOpenBill(shopId, purchaseId) {
      if (purchaseId) await storage.setItemAsync(KEY.openBill(shopId), purchaseId);
      else await storage.deleteItemAsync(KEY.openBill(shopId));
    },
  };
}

/** Turns a membership into the stored shop once its vertical is known. */
export function activeShopOf(membership: ShopMembership, verticalId: string): ActiveShop {
  return {
    shopId: membership.shopId,
    shopName: membership.shopName,
    role: membership.role,
    verticalId,
  };
}

/** An in-memory {@link SecureStorage}, for tests. */
export function memoryStorage(initial: Record<string, string> = {}): SecureStorage & {
  readonly data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItemAsync: async (key) => data.get(key) ?? null,
    setItemAsync: async (key, value) => {
      data.set(key, value);
    },
    deleteItemAsync: async (key) => {
      data.delete(key);
    },
  };
}

function isSessionUser(value: unknown): value is SessionUser {
  const v = value as Partial<SessionUser> | null;
  return typeof v === 'object' && v !== null && typeof v.userId === 'string';
}

function isActiveShop(value: unknown): value is ActiveShop {
  const v = value as Partial<ActiveShop> | null;
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof v.shopId === 'string' &&
    typeof v.shopName === 'string' &&
    typeof v.verticalId === 'string'
  );
}
