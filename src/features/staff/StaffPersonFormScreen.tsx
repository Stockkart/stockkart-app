/**
 * Add or edit a person: name, code (blank gives the next EMP-nnn), designation (chips of the ones
 * in use, or type a new one), phone, email and join date. An edit sends the whole stored record
 * back with only these changed and the revision it read (`employeeForm.ts`), so hours, break,
 * pay and payment details are never cleared. "Someone else changed this" (409) reloads the
 * person. Pay, hours and PF/ESI are set on the computer.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { Employee } from '../../api/contracts';
import { isServerRefusal } from '../../api/transport';
import { useServices } from '../../app/services';
import {
  ChoiceChips,
  DateSheet,
  dayLabel,
  FormField,
  Notice,
  PickerField,
  PrimaryButton,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { todayIst } from '../../lib/today';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  emptyEmployeeForm,
  employeeCreateBody,
  employeeEditBody,
  employeeFormProblems,
  formOf,
  type EmployeeFormProblems,
  type EmployeeFormValues,
} from './employeeForm';
import { ActionFailed, ComputerRows, LoadFailed, StaffScreen, useStaffGate } from './staffKit';

export function StaffPersonFormScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonForm'>>();
  const { tokens } = useTheme();
  const id = route.params?.id ?? null;
  const access = useStaffGate();
  const canSeeSalaries = access.status === 'ready' && access.gate.can('VIEW_SALARIES');
  const { state, reload } = useLoad(
    () =>
      Promise.all([
        id ? client.employee(id) : Promise.resolve(null),
        client.employees({ status: 'ACTIVE', size: 100 }).catch(() => null),
      ]),
    [client, id],
  );
  const [stored, setStored] = useState<Employee | null>(null);
  const [values, setValues] = useState<EmployeeFormValues>(emptyEmployeeForm(todayIst()));
  const [problems, setProblems] = useState<EmployeeFormProblems>({});
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (state.status !== 'ready') return;
    const [employee] = state.data;
    if (employee) {
      setStored(employee);
      setValues(formOf(employee));
    }
  }, [state]);

  const designations = [
    ...new Set(
      (state.data?.[1]?.items ?? [])
        .map((e) => e.designation?.trim())
        .filter((d): d is string => Boolean(d)),
    ),
  ]
    .sort()
    .slice(0, 8);
  const chips: readonly Choice<string>[] = designations.map((d) => ({ value: d, label: d }));

  const set = (field: keyof EmployeeFormValues) => (text: string) =>
    setValues((v) => ({ ...v, [field]: text }));

  async function save() {
    if (saving) return;
    const found = employeeFormProblems(values);
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    setFailure(null);
    setStale(false);
    try {
      if (id && stored) {
        await client.updateEmployee(id, employeeEditBody(stored, values, canSeeSalaries));
      } else {
        await client.createEmployee(employeeCreateBody(values));
      }
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      if (isServerRefusal(error) && error.status === 409 && id) {
        // Someone else changed the record: read it again (the typed basics stay).
        setStale(true);
        client.employee(id).then(setStored, () => undefined);
      }
      setSaving(false);
    }
  }

  const loading = id !== null && !stored;

  return (
    <StaffScreen
      title={id ? t('staffPersonForm.editTitle') : t('staffPersonForm.addTitle')}
      area="people"
      testID="person-form"
      footer={(gate) =>
        gate.can('ADD_EDIT_EMPLOYEES') && !loading ? (
          <PrimaryButton
            label={id ? t('staffPersonForm.save') : t('staffPersonForm.add')}
            onPress={() => void save()}
            loading={saving}
            disabled={saving}
            testID="person-form-save"
          />
        ) : null
      }
    >
      {(gate) =>
        !gate.can('ADD_EDIT_EMPLOYEES') ? (
          <Notice tone="info" title={t('staff.notAllowed')} testID="person-form-not-allowed" />
        ) : state.status === 'failed' ? (
          <LoadFailed error={state.error} onRetry={reload} testID="person-form-error" />
        ) : loading ? (
          <SkeletonList rows={5} testID="person-form-loading" />
        ) : (
          <View style={{ gap: tokens.space.xs }}>
            <ActionFailed error={failure} testID="person-form-save-error" />
            {stale ? (
              <Notice
                tone="info"
                title={t('staffPersonForm.reloaded')}
                testID="person-form-stale"
              />
            ) : null}
            <FormField
              label={t('staffPersonForm.name')}
              value={values.name}
              onChangeText={set('name')}
              error={problems.name}
              maxLength={100}
              testID="person-form-name"
            />
            <FormField
              label={t('staffPersonForm.code')}
              value={values.code}
              onChangeText={set('code')}
              helper={id ? undefined : t('staffPersonForm.codeHelper')}
              error={problems.code}
              autoCapitalize="characters"
              maxLength={20}
              testID="person-form-code"
            />
            <FormField
              label={t('staffPersonForm.designation')}
              value={values.designation}
              onChangeText={set('designation')}
              maxLength={60}
              testID="person-form-designation"
            />
            {chips.length > 0 ? (
              <ChoiceChips
                choices={chips}
                value={values.designation.trim() || null}
                onChange={set('designation')}
                label={t('staffPersonForm.designation')}
                testID="person-form-designations"
              />
            ) : null}
            <FormField
              label={t('staffPersonForm.phone')}
              value={values.phone}
              onChangeText={set('phone')}
              error={problems.phone}
              keyboardType="phone-pad"
              maxLength={20}
              testID="person-form-phone"
            />
            <FormField
              label={t('staffPersonForm.email')}
              value={values.email}
              onChangeText={set('email')}
              error={problems.email}
              keyboardType="email-address"
              autoCapitalize="none"
              editable={!id || canSeeSalaries}
              testID="person-form-email"
            />
            <PickerField
              label={t('staffPersonForm.joinDate')}
              value={values.joinDate ? dayLabel(values.joinDate) : ''}
              placeholder={t('staffPersonForm.joinDate')}
              icon="calendar"
              error={problems.joinDate}
              onPress={() => setPicking(true)}
              testID="person-form-join"
            />
            <ComputerRows
              rows={[{ label: 'staffPersonForm.computerRest', path: '/dashboard/hr/employees' }]}
              testID="person-form-computer"
            />
            <DateSheet
              visible={picking}
              title={t('staffPersonForm.joinDate')}
              value={values.joinDate}
              today={todayIst()}
              onDone={(d) => {
                set('joinDate')(d);
                setPicking(false);
              }}
              onCancel={() => setPicking(false)}
              testID="person-form-join-sheet"
            />
          </View>
        )
      }
    </StaffScreen>
  );
}
