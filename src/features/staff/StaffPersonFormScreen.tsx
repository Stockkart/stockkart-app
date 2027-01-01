/**
 * Add or edit a person. Adding is a short guided form: optionally pick someone from the shop's
 * logins ("Add from your team": their details are filled in and the login is linked), then name,
 * code (blank gives the next EMP-nnn), designation (chips of the ones in use, or type a new one),
 * phone, email and join date; "Pay" (a login that sees salaries) takes the first pay. After Add
 * the person's screen opens, where shift, payment, PF and the Attendance app each have a row.
 * An edit changes the basics only and sends the whole stored record back with the revision it
 * read (`employeeForm.ts`), so hours, break, pay and payment details are never cleared. "Someone
 * else changed this" (409) reloads the person. A plan that is full answers 402 with the server's
 * sentence and where to add staff (My Plan).
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import type { Employee, PayType } from '../../api/contracts';
import type { LinkableLogin } from '../../api/staffPeopleCalls';
import { isServerRefusal } from '../../api/transport';
import { useServices, useSession } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  Collapsible,
  DateSheet,
  dayLabel,
  FormField,
  ListCard,
  ListRow,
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
  salaryAmountOf,
  type EmployeeFormValues,
} from './employeeForm';
import { fillFromLogin, loginName, roleLabel, unlinkedLogins } from './people/logins';
import { amountLabel } from './people/pay';
import { ActionFailed, LoadFailed, StaffScreen, useStaffGate } from './staffKit';

export function StaffPersonFormScreen() {
  const { client } = useServices();
  const session = useSession();
  const shopData = useShopData();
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
        client.employeeDesignations().catch(() => []),
        // "Add from your team": only a login that may link gets the list (the server's rule).
        !id && canSeeSalaries ? client.linkableLogins().catch(() => []) : Promise.resolve([]),
      ]),
    [client, id, canSeeSalaries],
  );
  const [stored, setStored] = useState<Employee | null>(null);
  const [values, setValues] = useState<EmployeeFormValues>(emptyEmployeeForm(todayIst()));
  const [problems, setProblems] = useState<EmployeeFormProblems>({});
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [stale, setStale] = useState(false);
  const [login, setLogin] = useState<LinkableLogin | null>(null);
  const [pickLogin, setPickLogin] = useState(false);
  const [payType, setPayType] = useState<PayType>('MONTHLY');
  const [amount, setAmount] = useState('');
  const [amountError, setAmountError] = useState<string | undefined>(undefined);
  const currentUserId = 'user' in session ? session.user.userId : null;
  const isOwner = shopData.state.status === 'ready' && Boolean(shopData.state.data.access.owner);
  const team = unlinkedLogins(state.data?.[2] ?? [], currentUserId, isOwner);

  // The form is filled from the stored record once per revision: a second read of the same
  // record (the login's access arriving, a refresh) must not wipe what has been typed; a newer
  // revision (someone else saved, the 409 re-read) replaces it.
  const filled = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    if (state.status !== 'ready') return;
    const [employee] = state.data;
    if (employee && filled.current !== employee.revision) {
      filled.current = employee.revision;
      setStored(employee);
      setValues(formOf(employee));
    }
  }, [state]);

  const designations = (state.data?.[1] ?? []).slice(0, 8);
  const chips: readonly Choice<string>[] = designations.map((d) => ({ value: d, label: d }));

  const set = (field: keyof EmployeeFormValues) => (text: string) =>
    setValues((v) => ({ ...v, [field]: text }));
  const choose = (next: LinkableLogin | null) => {
    setValues((v) => fillFromLogin(v, login, next));
    setLogin(next);
    setPickLogin(false);
  };
  const PAY_TYPES: readonly Choice<PayType>[] = [
    { value: 'MONTHLY', label: t('staffPersonPay.typeMonthly') },
    { value: 'DAILY', label: t('staffPersonPay.typeDaily') },
    { value: 'ANNUAL', label: t('staffPersonPay.typeYearly') },
  ];

  async function save() {
    if (saving) return;
    const found = employeeFormProblems(values);
    setProblems(found);
    const badAmount = !id && amount.trim() !== '' && salaryAmountOf(amount) == null;
    setAmountError(badAmount ? t('staffPersonPay.amountWrong') : undefined);
    if (Object.keys(found).length > 0 || badAmount) return;
    setSaving(true);
    setFailure(null);
    setStale(false);
    try {
      if (id && stored) {
        await client.updateEmployee(id, employeeEditBody(stored, values, canSeeSalaries));
        navigation.goBack();
      } else {
        const added = await client.createEmployee(
          employeeCreateBody(
            values,
            { payType, salaryAmount: amount, userId: login?.userId ?? null },
            canSeeSalaries,
          ),
        );
        // Straight to the new person: shift, payment, PF and the app each have a row there.
        navigation.replace('StaffPerson', { id: added.id });
      }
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
            {team.length > 0 ? (
              <PickerField
                label={t('staffPersonForm.team')}
                value={login ? loginName(login) : ''}
                placeholder={t('staffPersonForm.teamNew')}
                helper={login ? t('staffPersonForm.teamLinked') : t('staffPersonForm.teamHelper')}
                onPress={() => setPickLogin(true)}
                testID="person-form-team"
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
              maxLength={50}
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
            {!id && canSeeSalaries ? (
              <Collapsible
                title={t('staffPersonPay.title')}
                summary={amount.trim() ? undefined : t('staffPersonForm.payLater')}
                defaultOpen={false}
                testID="person-form-pay"
              >
                <View style={{ gap: tokens.space.xs }}>
                  <ChoiceChips
                    choices={PAY_TYPES}
                    value={payType}
                    onChange={setPayType}
                    layout="fill"
                    label={t('staffPersonPay.type')}
                    testID="person-form-pay-type"
                  />
                  <FormField
                    label={amountLabel(payType)}
                    value={amount}
                    onChangeText={(text) => {
                      setAmount(text);
                      setAmountError(undefined);
                    }}
                    numeric="decimal"
                    prefix="₹"
                    maxLength={11}
                    helper={t('staffPersonForm.payHelper')}
                    error={amountError}
                    testID="person-form-pay-amount"
                  />
                </View>
              </Collapsible>
            ) : null}
            {!id ? (
              <AppText color="textSecondary" testID="person-form-next">
                {t('staffPersonForm.next')}
              </AppText>
            ) : null}
            <BottomSheet
              visible={pickLogin}
              title={t('staffPersonForm.team')}
              closeLabel={t('common.cancel')}
              onClose={() => setPickLogin(false)}
              testID="person-form-team-sheet"
            >
              <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
                <ListCard>
                  <ListRow
                    icon={login ? 'plus' : 'check'}
                    label={t('staffPersonForm.teamNew')}
                    onPress={() => choose(null)}
                    testID="person-form-team-none"
                  />
                  {team.map((l, i) => (
                    <ListRow
                      key={l.userId}
                      icon={login?.userId === l.userId ? 'check' : 'person'}
                      label={loginName(l)}
                      line={roleLabel(l.role) || undefined}
                      onPress={() => choose(l)}
                      last={i === team.length - 1}
                      testID={`person-form-team-${l.userId}`}
                    />
                  ))}
                </ListCard>
              </ScrollView>
            </BottomSheet>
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
