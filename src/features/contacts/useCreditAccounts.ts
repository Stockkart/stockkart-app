/**
 * The shop's credit accounts for the contact screens (`GET /credit/accounts`). A plan without
 * credit answers 402: then `allowed` is false and the screens hide every money part (balances,
 * Pay vendor) and keep the contact parts. Any other failure leaves `accounts` empty.
 */
import type { CreditAccount } from '../../api/contracts';
import { isServerRefusal } from '../../api/transport';
import { useServices, useShop } from '../../app/services';
import { useLoad } from '../../lib/useLoad';

export interface CreditAccounts {
  /** Null until loaded (or after a failure). */
  accounts: CreditAccount[] | null;
  /** False when the plan has no credit (402). */
  allowed: boolean;
  /** True once the first answer (or failure) is in. */
  settled: boolean;
  reload(): void;
}

export function isPlanRefusal(error: unknown): boolean {
  return isServerRefusal(error) && error.planProblem;
}

export function useCreditAccounts(): CreditAccounts {
  const { client } = useServices();
  const shop = useShop();
  const { state, reload } = useLoad(() => client.creditAccounts(), [client, shop.shopId]);
  const allowed = !(state.status === 'failed' && isPlanRefusal(state.error));
  return {
    accounts: allowed ? state.data : null,
    allowed,
    settled: state.status !== 'loading' || state.data !== null,
    reload,
  };
}
