/**
 * The plan-expired signal. When the shop's plan or trial has ended, inventory-api answers 402
 * with no `data.code` to almost every call (`PlanExpiryInterceptor`); the client reports it here
 * (`onPlanExpired`) and the signed-in navigator offers My Plan once per shop it opens
 * (`PlanExpiredSheet`). Every screen still shows the server's sentence where its call failed.
 *
 * Pure: no Expo or React Native import.
 */
export interface PlanExpirySignal {
  /** A call got the plan-expired 402. */
  notify(): void;
  /** Runs `listener` on each notify; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

export function createPlanExpirySignal(): PlanExpirySignal {
  const listeners = new Set<() => void>();
  return {
    notify() {
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The app's one signal (`deps.ts` hands `notify` to the client). */
export const planExpirySignal = createPlanExpirySignal();
