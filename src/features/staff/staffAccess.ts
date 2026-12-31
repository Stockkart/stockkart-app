/**
 * Who may see and do what in Staff, the way the server decides it (`HrAccessService.java:96-133`,
 * the web's `accessNav.ts:29-53`): the owner holds every HR permission; with the shop's HR module
 * off (`modules.hr === false`) everyone else holds none; otherwise the `hr.permissions` list of
 * `GET /shops/me/access` is the answer. A plan lock (`FEATURE_NOT_IN_PLAN`) shows only when the
 * server enforces plans (`enforcement === 'ENFORCE'`) and the feature is missing; under the
 * default `LOG_ONLY` nothing is locked (the web's rule, `plan-entitlements.ts:15-23`). Pure.
 */
import type { HrPermission, ShopAccess, ShopEntitlements } from '../../api/contracts';

export type StaffArea =
  | 'today'
  | 'requests'
  | 'people'
  | 'salaries'
  | 'advances'
  | 'notices'
  | 'settings';

export interface StaffGate {
  /** The shop has switched HR off for this login. */
  hrOff: boolean;
  can(permission: HrPermission): boolean;
  /** The login may open this area. */
  sees(area: StaffArea): boolean;
}

export function staffGate(access: ShopAccess | null | undefined): StaffGate {
  const hrOff = !access?.owner && access?.modules?.hr === false;
  const held = new Set<HrPermission>(hrOff ? [] : access?.hr?.permissions ?? []);
  const can = (p: HrPermission) => held.has(p);
  const sees = (area: StaffArea): boolean => {
    switch (area) {
      case 'today':
        return can('VIEW_ATTENDANCE');
      case 'requests':
        return (
          (can('APPROVE_LEAVE') && can('VIEW_ATTENDANCE')) ||
          can('MARK_ATTENDANCE') ||
          can('ADD_EDIT_EMPLOYEES')
        );
      case 'people':
        return can('VIEW_EMPLOYEES');
      case 'salaries':
        return can('RUN_PAYROLL') || can('RECORD_PAYMENTS');
      case 'advances':
        return can('MANAGE_ADVANCES');
      case 'notices':
        return can('SEND_NOTICES');
      case 'settings':
        return [...held].some((p) => p !== 'SELF_CHECK_IN');
    }
  };
  return { hrOff, can, sees };
}

/** The plan feature an area's server endpoints are gated by, if any (`@RequiresEntitlement`). */
export function planFeatureOf(area: StaffArea): 'BIOMETRIC_ATTENDANCE' | 'SALARY' | null {
  if (area === 'today') return 'BIOMETRIC_ATTENDANCE';
  if (area === 'salaries' || area === 'advances') return 'SALARY';
  return null;
}

/** The plan leaves this area out and the server enforces it (unknown or failed: not locked). */
export function planLocked(
  area: StaffArea,
  entitlements: ShopEntitlements | null | undefined,
): boolean {
  const feature = planFeatureOf(area);
  if (!feature || !entitlements) return false;
  return entitlements.enforcement === 'ENFORCE' && !(entitlements.features ?? []).includes(feature);
}

/** Staff areas in the order the Staff screen lists them. */
export const STAFF_AREAS: readonly StaffArea[] = [
  'today',
  'requests',
  'people',
  'salaries',
  'advances',
  'notices',
  'settings',
];
