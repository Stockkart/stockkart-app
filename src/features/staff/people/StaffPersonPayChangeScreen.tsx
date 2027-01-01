/**
 * Change pay (the web's "Change salary from month"): the month the new pay starts in, the pay
 * type, the amount, and for a monthly or yearly pay whether this person gets their own split
 * (Basic %, HRA % of Basic, fixed allowances; the Special allowance is the rest). Saving the same
 * month again replaces that change, so a retry is safe. The server works out the split's amounts
 * and refuses a month whose salary is finalised; its sentence is shown word for word.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import type { PayType } from '../../../api/contracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  FieldRow,
  FormField,
  IconButton,
  ListCard,
  ListRow,
  PickerField,
  PrimaryButton,
  SecondaryButton,
  useFormErrors,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { periodLabel } from '../payroll';
import { ActionFailed } from '../staffKit';
import {
  ALLOWANCE_NAME_MAX,
  ALLOWANCES_MAX,
  amountLabel,
  monthNote,
  payChangeBody,
  payChangeProblems,
  payChangeStart,
  payMonthChoices,
  splitNote,
  type AllowanceDraft,
  type PayChangeField,
  type PayChangeValues,
} from './pay';
import { PersonTopic, usePerson } from './personKit';

type Split = 'SHOP' | 'OWN';

export function StaffPersonPayChangeScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonPayChange'>>();
  const { tokens } = useTheme();
  const id = route.params.id;
  const person = usePerson(id);
  const settings = useLoad(() => client.hrSettings().catch(() => null), [client]);
  const shop = useLoad(() => client.peopleSettings().catch(() => null), [client]);
  const form = useFormErrors<PayChangeField>();
  const [values, setValues] = useState<PayChangeValues | null>(null);
  const [pickMonth, setPickMonth] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const inFlight = useRef(false);
  const employee = person.employee;
  // The server's current salary month (India time); the phone's month only until it has answered.
  const currentPeriod = settings.state.data?.currentSalaryPeriod ?? null;
  const shopSplit = shop.state.data?.salaryStructure ?? null;
  const ready = settings.state.status !== 'loading' && shop.state.status !== 'loading';

  useEffect(() => {
    if (!employee || values || !ready) return;
    setValues(
      payChangeStart(
        currentPeriod ?? new Date().toISOString().slice(0, 7),
        employee.payType,
        employee.salaryRevisions,
        shopSplit,
      ),
    );
  }, [employee, values, ready, currentPeriod, shopSplit]);

  const patch = (change: Partial<PayChangeValues>) =>
    setValues((v) => (v ? { ...v, ...change } : v));
  const setAllowance = (index: number, change: Partial<AllowanceDraft>) => {
    form.clear('allowances');
    setValues((v) =>
      v
        ? {
            ...v,
            allowances: v.allowances.map((a, i) => (i === index ? { ...a, ...change } : a)),
          }
        : v,
    );
  };

  async function save() {
    if (!values || inFlight.current) return;
    if (!form.show(payChangeProblems(values))) return;
    inFlight.current = true;
    setSaving(true);
    setFailure(null);
    try {
      await client.addSalaryRevision(id, payChangeBody(values));
      navigation.goBack();
    } catch (error) {
      setFailure(error);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const types: readonly Choice<PayType>[] = [
    { value: 'MONTHLY', label: t('staffPersonPay.typeMonthly') },
    { value: 'DAILY', label: t('staffPersonPay.typeDaily') },
    { value: 'ANNUAL', label: t('staffPersonPay.typeYearly') },
  ];
  const splits: readonly Choice<Split>[] = [
    { value: 'SHOP', label: t('staffPersonPay.splitShop') },
    { value: 'OWN', label: t('staffPersonPay.splitOwn') },
  ];

  return (
    <PersonTopic
      title={t('staffPersonPay.changeTitle')}
      testID="pay-change"
      person={person}
      scrollRef={form.scrollRef}
      allowed={(gate) => gate.can('VIEW_SALARIES') && gate.can('ADD_EDIT_EMPLOYEES')}
      footer={() =>
        values ? (
          <PrimaryButton
            label={t('staffPersonPay.save')}
            onPress={() => void save()}
            loading={saving}
            disabled={saving}
            testID="pay-change-save"
          />
        ) : null
      }
    >
      {(e) =>
        !values ? null : (
          <View style={{ gap: tokens.space.sm }}>
            <ActionFailed error={failure} testID="pay-change-error" />
            <PickerField
              label={t('staffPersonPay.month')}
              value={periodLabel(values.month)}
              placeholder={t('staffPersonPay.month')}
              helper={monthNote(values.month, e.salaryRevisions)}
              onPress={() => setPickMonth(true)}
              {...form.field('month')}
              testID="pay-change-month"
            />
            <ChoiceChips
              choices={types}
              value={values.payType}
              onChange={(payType) => patch({ payType })}
              layout="fill"
              label={t('staffPersonPay.type')}
              testID="pay-change-type"
            />
            <FormField
              label={amountLabel(values.payType)}
              value={values.amount}
              onChangeText={form.changing('amount', (amount: string) => patch({ amount }))}
              numeric="decimal"
              prefix="₹"
              maxLength={11}
              {...form.field('amount')}
              testID="pay-change-amount"
            />
            {values.payType === 'DAILY' ? null : (
              <ChoiceChips
                choices={splits}
                value={values.ownSplit ? 'OWN' : 'SHOP'}
                onChange={(split) => patch({ ownSplit: split === 'OWN' })}
                layout="fill"
                label={t('staffPersonPay.split')}
                testID="pay-change-split"
              />
            )}
            <AppText color="textSecondary" testID="pay-change-split-note">
              {splitNote(values, shopSplit)}
            </AppText>
            {values.ownSplit && values.payType !== 'DAILY' ? (
              <View style={{ gap: tokens.space.xs }}>
                <FieldRow>
                  <FormField
                    label={t('staffPersonPay.basic')}
                    value={values.basicPercent}
                    onChangeText={form.changing('basicPercent', (basicPercent: string) =>
                      patch({ basicPercent }),
                    )}
                    numeric="whole"
                    suffix="%"
                    maxLength={3}
                    labelMinLines={2}
                    {...form.field('basicPercent')}
                    testID="pay-change-basic"
                  />
                  <FormField
                    label={t('staffPersonPay.hra')}
                    value={values.hraPercent}
                    onChangeText={form.changing('hraPercent', (hraPercent: string) =>
                      patch({ hraPercent }),
                    )}
                    numeric="whole"
                    suffix="%"
                    maxLength={3}
                    labelMinLines={2}
                    {...form.field('hraPercent')}
                    testID="pay-change-hra"
                  />
                </FieldRow>
                <View ref={form.anchor('allowances')} style={{ gap: tokens.space.xs }}>
                  <AppText variant="heading">{t('staffPersonPay.allowances')}</AppText>
                  {values.allowances.length === 0 ? (
                    <AppText color="textSecondary">{t('staffPersonPay.allowancesNone')}</AppText>
                  ) : null}
                  {values.allowances.map((a, i) => (
                    <View
                      key={i}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'flex-start',
                        gap: tokens.space.xs,
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <FieldRow shares={[1.3, 1]}>
                          <FormField
                            label={t('staffPersonPay.allowanceName')}
                            value={a.name}
                            onChangeText={(name) => setAllowance(i, { name })}
                            maxLength={ALLOWANCE_NAME_MAX}
                            testID={`pay-change-allowance-${i}-name`}
                          />
                          <FormField
                            label={t('staffPersonPay.allowanceAmount')}
                            value={a.amount}
                            onChangeText={(amount) => setAllowance(i, { amount })}
                            numeric="decimal"
                            prefix="₹"
                            maxLength={11}
                            testID={`pay-change-allowance-${i}-amount`}
                          />
                        </FieldRow>
                      </View>
                      <View style={{ paddingTop: tokens.space.lg }}>
                        <IconButton
                          icon="close"
                          size={20}
                          label={t('staffPersonPay.allowanceRemove', {
                            name: a.name.trim() || t('staffPersonPay.allowanceName'),
                          })}
                          onPress={() => {
                            form.clear('allowances');
                            patch({ allowances: values.allowances.filter((_, j) => j !== i) });
                          }}
                          testID={`pay-change-allowance-${i}-remove`}
                        />
                      </View>
                    </View>
                  ))}
                  {form.errors.allowances ? (
                    <AppText color="danger" testID="pay-change-allowances-error">
                      {form.errors.allowances}
                    </AppText>
                  ) : null}
                  {values.allowances.length < ALLOWANCES_MAX ? (
                    <SecondaryButton
                      label={t('staffPersonPay.allowanceAdd')}
                      icon="plus"
                      onPress={() =>
                        patch({ allowances: [...values.allowances, { name: '', amount: '' }] })
                      }
                      testID="pay-change-allowance-add"
                    />
                  ) : null}
                  <AppText color="textSecondary">{t('staffPersonPay.specialNote')}</AppText>
                </View>
              </View>
            ) : null}
            <BottomSheet
              visible={pickMonth}
              title={t('staffPersonPay.month')}
              closeLabel={t('common.cancel')}
              onClose={() => setPickMonth(false)}
              testID="pay-change-month-sheet"
            >
              <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
                <ListCard>
                  {payMonthChoices(currentPeriod ?? values.month, e.joinDate).map((m, i, all) => (
                    <ListRow
                      key={m.period}
                      icon={m.period === values.month ? 'check' : 'calendar'}
                      label={m.label}
                      line={
                        m.period === currentPeriod ? t('staffPersonPay.thisMonthTag') : undefined
                      }
                      onPress={() => {
                        form.clear('month');
                        patch({ month: m.period });
                        setPickMonth(false);
                      }}
                      last={i === all.length - 1}
                      testID={`pay-change-month-${m.period}`}
                    />
                  ))}
                </ListCard>
              </ScrollView>
            </BottomSheet>
          </View>
        )
      }
    </PersonTopic>
  );
}
