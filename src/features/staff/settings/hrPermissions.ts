/**
 * The HR role grid on a phone: one role (or one person) at a time, a switch per permission under
 * the HR page it belongs to. The rules are the server's (`HrPermission.requires`,
 * `RolePermissionService`): switching a permission on also switches on what it needs, and a needed
 * permission cannot be switched off while something that needs it is on. Self check-in is not
 * offered (check-in from the browser is gone); a role that still holds it keeps it. Pure.
 */
import type { HrPermission } from '../../../api/contracts';
import type { HrGridRole, HrRoleGrid } from '../../../api/staffSettingsCalls';
import { t, type StringId } from '../../../i18n';

/** Every permission, in the server's enum order (the order rows are stored in). */
export const HR_PERMISSIONS: readonly HrPermission[] = [
  'VIEW_ATTENDANCE',
  'MARK_ATTENDANCE',
  'APPROVE_LEAVE',
  'VIEW_EMPLOYEES',
  'ADD_EDIT_EMPLOYEES',
  'VIEW_SALARIES',
  'RUN_PAYROLL',
  'RECORD_PAYMENTS',
  'MANAGE_ADVANCES',
  'MANAGE_SETTINGS',
  'SELF_CHECK_IN',
  'SEND_NOTICES',
];

/** The permissions the screen shows, and so decides on when it saves (`knownPermissions`). */
export const GRID_PERMISSIONS: readonly HrPermission[] = HR_PERMISSIONS.filter(
  (p) => p !== 'SELF_CHECK_IN',
);

export const GRID_ROLES: readonly HrGridRole[] = ['ADMIN', 'MANAGER', 'CASHIER'];

const ROLE_LABELS: Record<HrGridRole, StringId> = {
  ADMIN: 'staffRoles.admin',
  MANAGER: 'staffRoles.manager',
  CASHIER: 'staffRoles.cashier',
};

export function roleLabel(role: HrGridRole): string {
  return t(ROLE_LABELS[role]);
}

export function isGridRole(role: string | null | undefined): role is HrGridRole {
  return role === 'ADMIN' || role === 'MANAGER' || role === 'CASHIER';
}

const PERMISSION_LABELS: Record<HrPermission, StringId> = {
  VIEW_ATTENDANCE: 'staffRoles.viewAttendance',
  MARK_ATTENDANCE: 'staffRoles.markAttendance',
  APPROVE_LEAVE: 'staffRoles.approveLeave',
  VIEW_EMPLOYEES: 'staffRoles.viewEmployees',
  ADD_EDIT_EMPLOYEES: 'staffRoles.editEmployees',
  VIEW_SALARIES: 'staffRoles.viewSalaries',
  RUN_PAYROLL: 'staffRoles.runPayroll',
  RECORD_PAYMENTS: 'staffRoles.recordPayments',
  MANAGE_ADVANCES: 'staffRoles.manageAdvances',
  MANAGE_SETTINGS: 'staffRoles.manageSettings',
  SELF_CHECK_IN: 'staffRoles.selfCheckIn',
  SEND_NOTICES: 'staffRoles.sendNotices',
};

export function permissionLabel(permission: HrPermission): string {
  return t(PERMISSION_LABELS[permission]);
}

/** The HR pages and what can be allowed on each (the desktop's per-person grouping). */
export const PERMISSION_GROUPS: ReadonlyArray<{
  title: StringId;
  permissions: readonly HrPermission[];
}> = [
  {
    title: 'staffRoles.groupPeople',
    permissions: ['VIEW_EMPLOYEES', 'ADD_EDIT_EMPLOYEES', 'VIEW_SALARIES'],
  },
  { title: 'staffRoles.groupAttendance', permissions: ['VIEW_ATTENDANCE', 'MARK_ATTENDANCE'] },
  { title: 'staffRoles.groupLeave', permissions: ['APPROVE_LEAVE'] },
  { title: 'staffRoles.groupNotices', permissions: ['SEND_NOTICES'] },
  { title: 'staffRoles.groupSalaries', permissions: ['RUN_PAYROLL', 'RECORD_PAYMENTS'] },
  { title: 'staffRoles.groupAdvances', permissions: ['MANAGE_ADVANCES'] },
  { title: 'staffRoles.groupSettings', permissions: ['MANAGE_SETTINGS'] },
];

export type RequiresMap = HrRoleGrid['requires'];

/** The row after switching `permission`; switching on also switches on what it needs. */
export function togglePermission(
  row: readonly HrPermission[],
  permission: HrPermission,
  on: boolean,
  requires: RequiresMap,
): HrPermission[] {
  const next = new Set(row);
  if (on) {
    next.add(permission);
    for (const needed of requires[permission] ?? []) next.add(needed);
  } else {
    next.delete(permission);
  }
  return HR_PERMISSIONS.filter((p) => next.has(p));
}

/** Permissions something else in `row` needs: they cannot be switched off. */
export function lockedPermissions(
  row: readonly HrPermission[],
  requires: RequiresMap,
): Set<HrPermission> {
  const locked = new Set<HrPermission>();
  for (const p of row) for (const needed of requires[p] ?? []) locked.add(needed);
  return locked;
}

/** "Needed by Run payroll" under a locked switch: the permissions in `row` that need it. */
export function neededBy(
  permission: HrPermission,
  row: readonly HrPermission[],
  requires: RequiresMap,
): string | null {
  const users = row.filter((p) => (requires[p] ?? []).includes(permission));
  return users.length
    ? t('staffRoles.neededBy', { what: users.map(permissionLabel).join(', ') })
    : null;
}

/** "Also allows View people, View salaries" under a switch that brings others with it. */
export function alsoAllows(permission: HrPermission, requires: RequiresMap): string | null {
  const needs = requires[permission] ?? [];
  return needs.length
    ? t('staffRoles.alsoAllows', { what: needs.map(permissionLabel).join(', ') })
    : null;
}

export function sameRow(a: readonly HrPermission[], b: readonly HrPermission[]): boolean {
  return a.length === b.length && a.every((p) => b.includes(p));
}

/** "7 of 11 allowed" / "Nothing allowed" / "Everything allowed" for a role's row. */
export function rowLine(row: readonly HrPermission[]): string {
  const on = GRID_PERMISSIONS.filter((p) => row.includes(p)).length;
  if (on === 0) return t('staffRoles.nothing');
  if (on === GRID_PERMISSIONS.length) return t('staffRoles.everything');
  return t('staffRoles.someLine', { on, all: GRID_PERMISSIONS.length });
}

/** This person's own row when they have one, else their role's. */
export function rowOf(
  grid: HrRoleGrid,
  role: HrGridRole,
  userId?: string,
): { row: HrPermission[]; own: boolean } {
  const member = userId
    ? (grid.members ?? []).find((m) => m.userId === userId && m.role === role)
    : undefined;
  return { row: [...(member?.permissions ?? grid.roles[role] ?? [])], own: Boolean(member) };
}
