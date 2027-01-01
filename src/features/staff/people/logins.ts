/**
 * The shop's logins a person can be linked to (the web's `LoginLinkPicker`, `TeamLoginPicker`
 * and `employee-form.ts`): a login is linked to at most one person, and a member's own login is
 * offered only to the owner (`EmployeeService.assertMayChangeLink`: the server answers 403
 * otherwise). Picking a login on the add form fills in what is still empty. Pure.
 */
import type { LinkableLogin } from '../../../api/staffPeopleCalls';
import { t } from '../../../i18n';
import type { EmployeeFormValues } from '../employeeForm';

/** "Manager" for `MANAGER`; nothing for a Team app worker or an unknown role. */
export function roleLabel(role: string | null | undefined): string {
  switch ((role ?? '').toUpperCase()) {
    case 'OWNER':
      return t('staffPersonLogin.roleOwner');
    case 'ADMIN':
      return t('staffPersonLogin.roleAdmin');
    case 'MANAGER':
      return t('staffPersonLogin.roleManager');
    case 'CASHIER':
      return t('staffPersonLogin.roleCashier');
    default:
      return '';
  }
}

export function loginName(login: LinkableLogin | null | undefined): string {
  return login?.name?.trim() || t('staffPersonLogin.unnamed');
}

/** Logins this person may be linked to: free ones and their own, the caller's own only for the owner. */
export function loginsFor(
  logins: readonly LinkableLogin[],
  employeeId: string,
  linkedUserId: string | null,
  currentUserId: string | null,
  isOwner: boolean,
): LinkableLogin[] {
  return logins.filter(
    (l) =>
      (!l.linkedEmployeeId || l.linkedEmployeeId === employeeId || l.userId === linkedUserId) &&
      (isOwner || !currentUserId || l.userId !== currentUserId || l.userId === linkedUserId),
  );
}

/** Logins offered under "Add from your team": not linked to anyone. */
export function unlinkedLogins(
  logins: readonly LinkableLogin[],
  currentUserId: string | null,
  isOwner: boolean,
): LinkableLogin[] {
  return logins.filter(
    (l) => !l.linkedEmployeeId && (isOwner || !currentUserId || l.userId !== currentUserId),
  );
}

type Filled = 'name' | 'phone' | 'email' | 'designation';

const valueOf = (login: LinkableLogin | null, key: Filled): string =>
  key === 'designation' ? roleLabel(login?.role) : login?.[key]?.trim() ?? '';

/**
 * The add form after picking a login: name, phone, email and (from the shop role) designation
 * are filled in where the box is empty or still shows what the previous pick put there, so
 * anything typed stays. `next` null ("New person") takes back what the previous pick filled in.
 */
export function fillFromLogin(
  form: EmployeeFormValues,
  previous: LinkableLogin | null,
  next: LinkableLogin | null,
): EmployeeFormValues {
  const out = { ...form };
  for (const key of ['name', 'phone', 'email', 'designation'] as const) {
    const current = form[key].trim();
    if (current === '' || current === valueOf(previous, key)) out[key] = valueOf(next, key);
  }
  return out;
}
