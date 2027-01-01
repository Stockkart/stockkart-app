/**
 * The plan rule the web uses for Dine In (`CAFE_QR_ORDERING`,
 * `platform/access/src/plan-entitlements.ts`): a feature counts as on unless the server enforces
 * plans and the plan lacks it. What the table board shows lives in `board/boardView.ts`.
 */
import type { ShopEntitlements } from '../../api/cafeContracts';

export const DINE_IN_FEATURE = 'CAFE_QR_ORDERING';

export function featureOn(entitlements: ShopEntitlements | null | undefined, feature: string) {
  if (!entitlements || entitlements.enforcement !== 'ENFORCE') return true;
  return (entitlements.features ?? []).some((f) => f === feature);
}
