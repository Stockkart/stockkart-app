/**
 * Lists the person screens build from what the server has: one person's profile changes (the
 * server lists them per shop and status, at most 100 each), their payslip months (there is no
 * per-person payslip list: one finalised month = one payslip, found in that month's run), and
 * the filter line of the People list. Pure.
 */
import type { Employee, PayrollRun, ProfileChange } from '../../../api/contracts';
import type { ProfileChangeStatus } from '../../../api/staffPeopleCalls';
import { t } from '../../../i18n';
import { dotJoin } from '../../../lib/text';

/** The statuses read for the history, in the order they are asked for. */
export const CHANGE_STATUSES: readonly ProfileChangeStatus[] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
];

/** One person's changes out of the shop's lists, newest first. */
export function changesOf(
  lists: ReadonlyArray<readonly ProfileChange[]>,
  employeeId: string,
): ProfileChange[] {
  return lists
    .flat()
    .filter((c) => c.employeeId === employeeId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function changeStatusLabel(status: ProfileChangeStatus): string {
  if (status === 'APPROVED') return t('staffPersonChanges.approved');
  if (status === 'REJECTED') return t('staffPersonChanges.rejected');
  if (status === 'WITHDRAWN') return t('staffPersonChanges.withdrawn');
  return t('staffPersonChanges.waiting');
}

/** "Name: Ravi → Ravi Kumar · Phone: 98… → 99…": only what the change asks to change. */
export function changeLine(change: ProfileChange): string {
  const part = (label: string, before?: string | null, after?: string | null) =>
    after && after !== before
      ? t('staffPersonChanges.fromTo', {
          label,
          before: before || t('staffPersonChanges.empty'),
          after,
        })
      : null;
  return dotJoin(
    part(t('staffPersonChanges.name'), change.before?.name, change.requested?.name),
    part(t('staffPersonChanges.phone'), change.before?.phone, change.requested?.phone),
  );
}

/** Finalised months inside the person's time at the shop, newest first: one payslip each. */
export function payslipMonths(
  runs: readonly PayrollRun[],
  e: Pick<Employee, 'joinDate' | 'exitDate'>,
): PayrollRun[] {
  const join = e.joinDate?.slice(0, 7) ?? null;
  const exit = e.exitDate?.slice(0, 7) ?? null;
  return runs
    .filter((r) => r.status === 'FINALISED')
    .filter((r) => (!join || r.period >= join) && (!exit || r.period <= exit))
    .sort((a, b) => b.period.localeCompare(a.period));
}

export type PairedFilter = 'ALL' | 'PAIRED' | 'NOT_PAIRED';

export interface PeopleFilter {
  designation: string | null;
  paired: PairedFilter;
}

export const NO_FILTER: PeopleFilter = { designation: null, paired: 'ALL' };

/** "Cashier · Uses the app": what the People list is narrowed to; empty when it is not. */
export function filterSummary(filter: PeopleFilter): string {
  return dotJoin(
    filter.designation,
    filter.paired === 'PAIRED'
      ? t('staffPeople.usesApp')
      : filter.paired === 'NOT_PAIRED'
      ? t('staffPeople.noApp')
      : null,
  );
}

/** `paired` as `GET /hr/employees` takes it. */
export function pairedParam(paired: PairedFilter): boolean | null {
  return paired === 'ALL' ? null : paired === 'PAIRED';
}
