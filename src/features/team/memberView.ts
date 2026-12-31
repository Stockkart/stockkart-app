/**
 * One member's page for the shop owner: who they are, the role they have here, and the switches
 * for what they may open (the web's Access control grid, one person at a time). Pure.
 *
 * The phone is stricter than the server on purpose (`PATCH /shops/{id}/users/{userId}` needs only
 * `manageShopUsers` there and would take any role):
 * - only the owner sees this page's controls;
 * - a role can be changed to Cashier, Manager or Admin, never to Owner;
 * - the owner's own row, the viewer's own row, Team app logins (WORKER), platform staff and
 *   people who are switched off cannot be changed.
 * Removing a person is not offered: the server's only call for it switches the person's whole
 * account off, in every shop, and a shop owner cannot switch it back on.
 */
import type { ShopAccess } from '../../api/contracts';
import { GIVABLE_ROLES } from '../../api/setupCalls';
import type {
  GivableRole,
  MemberAccess,
  MemberModuleKey,
  MemberModules,
} from '../../api/setupContracts';
import { t, type StringId } from '../../i18n';
import { roleLabel } from '../more/roles';

/** The viewer may manage members: the shop's owner, as the server's access answer says. */
export function isOwnerViewer(access: ShopAccess | null | undefined): boolean {
  return access?.owner === true && access.canManageAccess !== false;
}

export function isOwnerMember(member: Pick<MemberAccess, 'relationship' | 'role'>): boolean {
  return member.relationship === 'OWNER' || String(member.role).toUpperCase() === 'OWNER';
}

/** Why this member cannot be changed, or null when they can. */
export function lockedReason(
  member: MemberAccess,
  viewerUserId: string | null | undefined,
): string | null {
  const role = String(member.role ?? '').toUpperCase();
  if (isOwnerMember(member)) return t('member.lockedOwner');
  if (member.userId === viewerUserId) return t('member.lockedSelf');
  if (role === 'WORKER') return t('member.lockedWorker');
  if (!(GIVABLE_ROLES as readonly string[]).includes(role)) return t('member.lockedOther');
  if (!member.active) return t('member.lockedInactive');
  return null;
}

/** The roles the member can be moved to: the three staff roles minus the one they have. */
export function roleChoices(member: Pick<MemberAccess, 'role'>): GivableRole[] {
  const now = String(member.role ?? '').toUpperCase();
  return GIVABLE_ROLES.filter((r) => r !== now);
}

/** The switches as the web reads them: the stored grant where set, else what is in effect. */
export function modulesOf(member: MemberAccess): Required<MemberModules> {
  const effective = member.effectiveAccess?.modules ?? {};
  const stored = member.permissions?.modules ?? {};
  const pick = (key: MemberModuleKey, fallback = false) =>
    stored[key] ?? effective[key] ?? fallback;
  return {
    accounting: pick('accounting'),
    analytics: pick('analytics'),
    mis: pick('mis'),
    taxes: pick('taxes'),
    stockCorrection: pick('stockCorrection'),
    marketing: pick('marketing'),
    paymentPlan: pick('paymentPlan'),
    productSearchEdit: pick('productSearchEdit'),
    rateRulesEdit: pick('rateRulesEdit'),
    // A stored blank means on; an older server may not send it at all.
    hr: pick('hr', true),
  };
}

export interface ModuleRow {
  key: MemberModuleKey;
  label: string;
  line: string;
}

const ROWS: ReadonlyArray<{ key: MemberModuleKey; label: StringId; line: StringId }> = [
  { key: 'productSearchEdit', label: 'member.modProducts', line: 'member.modProductsLine' },
  { key: 'rateRulesEdit', label: 'member.modRates', line: 'member.modRatesLine' },
  { key: 'accounting', label: 'member.modAccounting', line: 'member.modAccountingLine' },
  { key: 'analytics', label: 'member.modAnalytics', line: 'member.modAnalyticsLine' },
  { key: 'mis', label: 'member.modMis', line: 'member.modMisLine' },
  { key: 'hr', label: 'member.modHr', line: 'member.modHrLine' },
  { key: 'taxes', label: 'member.modTaxes', line: 'member.modTaxesLine' },
  { key: 'marketing', label: 'member.modMarketing', line: 'member.modMarketingLine' },
  { key: 'paymentPlan', label: 'member.modPlan', line: 'member.modPlanLine' },
];

/**
 * The switches shown. With per-field product editing (`PERMISSION_BASED`) the product switch is
 * decided by the fields picked on the computer, so it is not offered here (as on the web).
 */
export function moduleRows(editMode: string): ModuleRow[] {
  return ROWS.filter(
    (row) => !(editMode === 'PERMISSION_BASED' && row.key === 'productSearchEdit'),
  ).map((row) => ({ key: row.key, label: t(row.label), line: t(row.line) }));
}

export function modulesChanged(a: MemberModules, b: MemberModules): boolean {
  return ROWS.some((row) => Boolean(a[row.key]) !== Boolean(b[row.key]));
}

/** "Rakesh Sharma" or the e-mail, never blank. */
export function memberName(member: Pick<MemberAccess, 'name' | 'email'>): string {
  return member.name?.trim() || member.email?.trim() || t('common.unnamed');
}

/** The confirm for a role change: it names the person and the new role. */
export function roleQuestion(member: MemberAccess, role: GivableRole): string {
  return t('member.roleQuestion', { name: memberName(member), role: roleLabel(role) });
}
