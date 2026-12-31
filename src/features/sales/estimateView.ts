/**
 * Sell estimates' pure rules: what each state allows (inventory-api `EstimateInventoryPolicy`,
 * `EstimateService`), the words for a state, and the in-memory store that lets the Sell bill's
 * controller edit one estimate (its queue keeps every +1 / −1 in order).
 */
import type { CartResponse, SellEstimateState } from '../../api/contracts';
import { t } from '../../i18n';
import type { SessionStore } from '../../state/sessionStore';

export type EstimateAction = 'edit' | 'lock' | 'share' | 'convert' | 'discard';

export interface EstimateActions {
  /** The one main button, or null when the estimate is done with. */
  primary: EstimateAction | null;
  /** The rarer actions, in the More sheet. */
  more: EstimateAction[];
}

type EstimateFacts = Pick<CartResponse, 'estimateState' | 'billingMode'> & { itemCount: number };

/**
 * - OPEN: lock it to share it (needs an item); change items, turn into a bill, throw away.
 * - LOCKED: share it; turn into a bill, throw away.
 * - CONVERTED: share it.
 * - Estimate-only (BASIC) stock never turns into a bill: lock and share instead.
 */
export function estimateActions(e: EstimateFacts): EstimateActions {
  const hasItems = e.itemCount > 0;
  const canConvert = hasItems && e.billingMode !== 'BASIC';
  switch (e.estimateState) {
    case 'OPEN':
      return {
        primary: hasItems ? 'lock' : 'edit',
        more: [
          ...(hasItems ? (['edit'] as const) : []),
          ...(canConvert ? (['convert'] as const) : []),
          'discard',
        ],
      };
    case 'LOCKED':
      return {
        primary: 'share',
        more: [...(canConvert ? (['convert'] as const) : []), 'discard'],
      };
    case 'CONVERTED':
      return { primary: 'share', more: [] };
    default:
      return { primary: null, more: [] };
  }
}

export function estimateStateLabel(state: SellEstimateState | null | undefined): string {
  switch (state) {
    case 'OPEN':
      return t('sellEstimates.open');
    case 'LOCKED':
      return t('sellEstimates.locked');
    case 'CONVERTED':
      return t('sellEstimates.converted');
    case 'DISCARDED':
      return t('sellEstimates.discarded');
    default:
      return state ?? '';
  }
}

/** Item lines on an estimate (the count the list row shows). */
export function itemCountOf(cart: Pick<CartResponse, 'items'> | null | undefined): number {
  return (cart?.items ?? []).length;
}

/**
 * The store a bill controller reads its open bill from: always this estimate, and nothing is
 * written to the phone (the Sell tab's own bill stays where it is).
 */
export function estimateStore(estimateId: string): Pick<SessionStore, 'openBill' | 'saveOpenBill'> {
  return {
    openBill: async () => estimateId,
    saveOpenBill: async () => undefined,
  };
}

/** Converting is refused while the Sell tab has items on its own open bill. */
export function sellTabBusy(bill: Pick<CartResponse, 'items'> | null | undefined): boolean {
  return (bill?.items ?? []).length > 0;
}
