/**
 * The one sentence a screen shows for a failed call:
 * - not reachable (no network, timeout, 5xx): "Can't reach StockKart…";
 * - a refusal: the server's text word for word; for 402 (plan expired / feature not in plan) the
 *   app adds where to renew: More → My Plan (wave 6; the plan-expired 402 also offers it in a sheet);
 * - anything else: "Something went wrong…".
 * A 401 never gets here as a screen text: the client signs out first.
 */
import { isNotAuthenticated, isNotReachable, isServerRefusal } from '../api/transport';
import { t } from '../i18n';

export interface ErrorText {
  title: string;
  line?: string;
  /** Retrying can help (the network or the server was the problem). */
  retry: boolean;
}

export function errorText(error: unknown): ErrorText {
  if (isNotReachable(error)) {
    return { title: t('common.notReachable'), retry: true };
  }
  if (isServerRefusal(error)) {
    if (error.planProblem) {
      return { title: error.message, line: t('common.planInMyPlan'), retry: false };
    }
    return { title: error.message, retry: false };
  }
  if (isNotAuthenticated(error)) {
    return { title: error.message, retry: false };
  }
  return { title: t('common.somethingWentWrong'), retry: true };
}
