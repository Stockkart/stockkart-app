/**
 * "Send to kitchen" without cooking twice. `POST /cafe/purchases/{id}/kots` takes an
 * `Idempotency-Key`: the same key answers with the same tickets. So the key of a press is parked
 * on the phone (per bill, with the take-away choice) **before** the call, and:
 *
 * - cleared on an answer (a 2xx, or a refusal: the server decided);
 * - kept when the server was not reached (timeout, no network, 5xx), so the next press, or opening
 *   the bill again after the app was closed, sends the same key (web `lib/punchKeyStore.ts`,
 *   `idempotencyAttempt.ts`).
 *
 * Pure apart from the injected storage (the phone's secure store; memory in tests).
 */
import type { CafeOrderType, KotTicket } from '../../api/cafeContracts';
import type { CafeClient } from '../../api/cafeClient';
import { isNotReachable } from '../../api/transport';
import { attemptId } from '../../lib/ids';
import type { SecureStorage } from '../../state/sessionStore';

export interface ParkedPunch {
  key: string;
  orderType: CafeOrderType;
}

export interface PunchKeyStore {
  get(purchaseId: string): Promise<ParkedPunch | null>;
  set(purchaseId: string, punch: ParkedPunch): Promise<void>;
  clear(purchaseId: string): Promise<void>;
}

const keyOf = (purchaseId: string) => `sk.kot.${purchaseId.replace(/[^A-Za-z0-9._-]/g, '_')}`;

export function punchKeyStore(storage: SecureStorage): PunchKeyStore {
  return {
    async get(purchaseId) {
      const raw = await storage.getItemAsync(keyOf(purchaseId));
      if (!raw) return null;
      try {
        const v = JSON.parse(raw) as Partial<ParkedPunch>;
        if (typeof v.key !== 'string' || !v.key) return null;
        return { key: v.key, orderType: v.orderType === 'TAKE_AWAY' ? 'TAKE_AWAY' : 'DINE_IN' };
      } catch {
        return null;
      }
    },
    set: (purchaseId, punch) => storage.setItemAsync(keyOf(purchaseId), JSON.stringify(punch)),
    clear: (purchaseId) => storage.deleteItemAsync(keyOf(purchaseId)),
  };
}

/**
 * One press: reuse a parked key (and its order type) or park a new one, send, then clear or keep
 * it by the rule above. Resolves with the tickets made (empty: nothing new to send).
 */
export async function sendToKitchen(
  deps: { client: Pick<CafeClient, 'punchKot'>; keys: PunchKeyStore; newKey?: () => string },
  purchaseId: string,
  orderType: CafeOrderType,
): Promise<KotTicket[]> {
  let punch = await deps.keys.get(purchaseId);
  if (!punch) {
    punch = { key: (deps.newKey ?? attemptId)(), orderType };
    await deps.keys.set(purchaseId, punch);
  }
  try {
    const tickets = await deps.client.punchKot(purchaseId, punch.key, punch.orderType);
    await deps.keys.clear(purchaseId);
    return tickets;
  } catch (error) {
    if (!isNotReachable(error)) await deps.keys.clear(purchaseId);
    throw error;
  }
}

/** A memory store, for tests. */
export function memoryPunchKeys(): PunchKeyStore & { data: Map<string, ParkedPunch> } {
  const data = new Map<string, ParkedPunch>();
  return {
    data,
    get: async (id) => data.get(id) ?? null,
    set: async (id, punch) => {
      data.set(id, punch);
    },
    clear: async (id) => {
      data.delete(id);
    },
  };
}
