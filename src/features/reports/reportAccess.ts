/**
 * Who may open the wave 4 areas, the way inventory-api decides (`RbacModuleInterceptor`,
 * `@RequiresEntitlement`) and the web hides them (`platform/shell/src/lib/accessNav.ts`,
 * `platform/access/src/plan-entitlements.ts`):
 *
 * - each area needs its `/shops/me/access` module (`analytics`, `mis`, `accounting`, `taxes`);
 *   off answers 403, so the menu hides the page;
 * - Accounting also needs the plan's `ACCOUNTING` feature when the plan rules are enforced
 *   (402 otherwise).
 *
 * Until the access has loaded a gated page is hidden (the web does the same). When the plan call
 * fails the page is shown: the server still answers 402 with its message, which the screen shows.
 *
 * Pure: no Expo or React Native import.
 */
import type { ShopAccess, ShopEntitlements } from '../../api/contracts';

/** `/shops/me/access` → `modules.*` names this wave reads. */
export type ReportModule = 'analytics' | 'mis' | 'accounting' | 'taxes';

/** Plan features (`PlanFeature`) a page may need. */
export type PlanFeatureName = 'ACCOUNTING';

/** A page's gate: its module and, optionally, a plan feature. */
export interface PageGate {
  module?: string;
  planFeature?: PlanFeatureName;
}

/** Allowed unless the plan rules are enforced and the feature is missing; unknown = allowed. */
export function planAllows(
  feature: PlanFeatureName,
  entitlements: ShopEntitlements | null | undefined,
): boolean {
  if (!entitlements || entitlements.enforcement !== 'ENFORCE') return true;
  return (entitlements.features ?? []).includes(feature);
}

/**
 * The module flag; a server that sends no `modules` map at all falls back to the owner (the
 * server's defaults: on for owners).
 */
export function moduleOn(module: string, access: ShopAccess): boolean {
  const flag = access.modules?.[module];
  return typeof flag === 'boolean' ? flag : access.owner === true;
}

/**
 * Whether a menu page can open for this user. `access` null = not loaded yet: a gated page waits
 * hidden. `entitlements` undefined = still loading (a plan-gated page waits hidden); null = the
 * plan call failed (shown, the server decides).
 */
export function pageOpens(
  gate: PageGate,
  access: ShopAccess | null,
  entitlements: ShopEntitlements | null | undefined,
): boolean {
  if (!gate.module && !gate.planFeature) return true;
  if (!access) return false;
  if (gate.module && !moduleOn(gate.module, access)) return false;
  if (gate.planFeature) {
    if (entitlements === undefined) return false;
    return planAllows(gate.planFeature, entitlements);
  }
  return true;
}

/**
 * Whether this user may write to the books (a manual entry, Reverse, opening balances, an account
 * added, renamed or switched off). inventory-api has no role check on any accounting endpoint and
 * the web shows these actions to everyone who can open Accounting, so the gate is the same as
 * for reading: the `accounting` module (the plan is checked by the menu and, again, by the
 * server's 402). A user without the module never sees a write.
 */
export function canWriteBooks(access: ShopAccess | null | undefined): boolean {
  return access != null && moduleOn('accounting', access);
}
