/**
 * What the small screens about one person share: the person read whole (`GET /hr/employees/{id}`),
 * a save that changes only the screen's own fields of the record (`employeePatchBody`, one request
 * in flight, a 409 re-reads the person and says so), the line naming who the screen is about (the
 * top bar carries the screen's name), and the frame: gate, failure, skeleton, then the body.
 */
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import type { ScrollView } from 'react-native';
import { View } from 'react-native';

import type { EmployeeFull } from '../../../api/staffPeopleCalls';
import { isServerRefusal } from '../../../api/transport';
import { useServices } from '../../../app/services';
import { AppText, Notice, SkeletonList, type TopBarAction } from '../../../components';
import { t } from '../../../i18n';
import { dotJoin } from '../../../lib/text';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import { useTheme } from '../../../theme';
import { employeePatchBody, type EmployeePatch } from '../employeeForm';
import type { StaffGate } from '../staffAccess';
import { ActionFailed, LoadFailed, StaffScreen, useStaffGate } from '../staffKit';

export interface Person {
  employee: EmployeeFull | null;
  loadError: unknown;
  refreshing: boolean;
  reload: () => void;
  saving: boolean;
  /** The last refusal of a save, shown word for word. */
  failure: unknown;
  /** The record was changed elsewhere: it was read again, the typed values stay. */
  stale: boolean;
  canSeeSalaries: boolean;
  /** True when the server took the change. */
  save: (patch: EmployeePatch) => Promise<boolean>;
}

export function usePerson(id: string): Person {
  const { client } = useServices();
  const access = useStaffGate();
  const canSeeSalaries = access.status === 'ready' && access.gate.can('VIEW_SALARIES');
  const { state, refreshing, reload } = useLoad(() => client.employeeFull(id), [client, id]);
  useFocusReload(reload);
  const [employee, setEmployee] = useState<EmployeeFull | null>(null);
  useEffect(() => {
    if (state.data) setEmployee(state.data);
  }, [state.data]);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [stale, setStale] = useState(false);
  const inFlight = useRef(false);

  async function save(patch: EmployeePatch): Promise<boolean> {
    if (inFlight.current || !employee) return false;
    inFlight.current = true;
    setSaving(true);
    setFailure(null);
    setStale(false);
    try {
      await client.updateEmployee(id, employeePatchBody(employee, patch, canSeeSalaries));
      return true;
    } catch (error) {
      setFailure(error);
      if (isServerRefusal(error) && error.status === 409) {
        setStale(true);
        client.employeeFull(id).then(setEmployee, () => undefined);
      }
      return false;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return {
    employee,
    loadError: state.status === 'failed' && !employee ? state.error : null,
    refreshing,
    reload,
    saving,
    failure,
    stale,
    canSeeSalaries,
    save,
  };
}

/** Who the screen is about: the name, then code and designation. */
export function PersonLine({ employee, testID }: { employee: EmployeeFull; testID?: string }) {
  return (
    <View testID={testID}>
      <AppText variant="heading">{employee.name}</AppText>
      <AppText color="textSecondary">
        {dotJoin(
          employee.code,
          employee.designation,
          employee.status === 'EXITED' ? t('staffPeople.left') : null,
        )}
      </AppText>
    </View>
  );
}

/** One screen about a person: the gate, the load's failure or skeleton, then the body. */
export function PersonTopic({
  title,
  testID,
  person,
  allowed = () => true,
  footer,
  action,
  scrollRef,
  children,
}: {
  title: string;
  testID: string;
  person: Person;
  /** The permission this screen needs beyond seeing people; a plain sentence shows without it. */
  allowed?: (gate: StaffGate) => boolean;
  footer?: (employee: EmployeeFull, gate: StaffGate) => ReactNode;
  action?: TopBarAction;
  scrollRef?: Ref<ScrollView>;
  children: (employee: EmployeeFull, gate: StaffGate) => ReactNode;
}) {
  const { tokens } = useTheme();
  const { employee } = person;
  return (
    <StaffScreen
      title={title}
      area="people"
      testID={testID}
      refreshing={person.refreshing}
      onRefresh={person.reload}
      action={action}
      scrollRef={scrollRef}
      footer={(gate) => (employee && allowed(gate) && footer ? footer(employee, gate) : null)}
    >
      {(gate) =>
        !allowed(gate) ? (
          <Notice tone="info" title={t('staff.notAllowed')} testID={`${testID}-not-allowed`} />
        ) : person.loadError ? (
          <LoadFailed error={person.loadError} onRetry={person.reload} testID={`${testID}-error`} />
        ) : !employee ? (
          <SkeletonList rows={4} testID={`${testID}-loading`} />
        ) : (
          <View style={{ gap: tokens.space.md }}>
            <PersonLine employee={employee} testID={`${testID}-who`} />
            <ActionFailed error={person.failure} testID={`${testID}-save-error`} />
            {person.stale ? (
              <Notice
                tone="info"
                title={t('staffPersonForm.reloaded')}
                testID={`${testID}-stale`}
              />
            ) : null}
            {children(employee, gate)}
          </View>
        )
      }
    </StaffScreen>
  );
}
