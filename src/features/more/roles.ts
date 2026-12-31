/**
 * A shop role as the user reads it. Roles are inventory-api's `MembershipRole` names; an unknown
 * one is shown as written, in title case, so a new role never shows as blank.
 */
import { t } from '../../i18n';

export function roleLabel(role: string | null | undefined): string {
  switch ((role ?? '').toUpperCase()) {
    case 'OWNER':
      return t('role.owner');
    case 'ADMIN':
      return t('role.admin');
    case 'MANAGER':
      return t('role.manager');
    case 'CASHIER':
      return t('role.cashier');
    default: {
      const text = (role ?? '').trim().toLowerCase();
      return text ? text[0].toUpperCase() + text.slice(1) : t('role.member');
    }
  }
}
