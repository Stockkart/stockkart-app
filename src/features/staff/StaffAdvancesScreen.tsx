/**
 * Advances (the web's Advances page): money given ahead of salary, still-owed ones first. Each
 * shows the amount, the monthly cut, and what the server says is recovered and still owed
 * (recovery counts finalised salary months only). "Give advance" opens its own screen: person,
 * amount, monthly cut, paid by, date and a note; one request per tap, because the server has no
 * key for it and a second request would be a second advance. Cancelling an advance and the
 * statement stay on the computer.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { Advance, HrPaymentMethod } from '../../api/contracts';
import { isNotReachable } from '../../api/transport';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  DateSheet,
  dayLabel,
  EmptyState,
  FormField,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { parseAmount, rupees } from '../../lib/money';
import { todayIst } from '../../lib/today';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { advanceOrder } from './payroll';
import { ActionFailed, ComputerRows, LoadFailed, StaffScreen } from './staffKit';

export function advanceLine(a: Advance): string {
  if (a.status === 'CANCELLED') return t('staffAdvances.cancelled');
  return [
    t('staffAdvances.cut', { amount: rupees(a.monthlyDeduction) }),
    t('staffAdvances.recovered', { amount: rupees(a.recovered) }),
    a.journalPosted ? null : t('staffAdvances.notInAccounts'),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function StaffAdvancesScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(() => client.advances(), [client, shop.shopId]);
  useFocusReload(reload);
  const advances = state.data ? advanceOrder(state.data) : [];

  return (
    <StaffScreen
      title={t('staffAdvances.title')}
      area="advances"
      testID="advances"
      refreshing={refreshing}
      onRefresh={reload}
      footer={() => (
        <PrimaryButton
          label={t('staffAdvances.give')}
          onPress={() => navigation.navigate('StaffGiveAdvance')}
          testID="advances-give"
        />
      )}
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          {state.status === 'failed' ? (
            <LoadFailed error={state.error} onRetry={reload} testID="advances-error" />
          ) : !state.data ? (
            <SkeletonList rows={4} testID="advances-loading" />
          ) : advances.length === 0 ? (
            <EmptyState sentence={t('staffAdvances.none')} testID="advances-none" />
          ) : (
            advances.map((a) => (
              <Card key={a.id} testID={`advance-${a.id}`}>
                <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
                  <AppText variant="heading" style={{ flex: 1 }}>
                    {a.employeeName ?? a.employeeCode ?? t('common.unnamed')}
                  </AppText>
                  <AppText variant="heading">{rupees(a.amount)}</AppText>
                </View>
                <AppText color="textSecondary">
                  {t('staffAdvances.given', { date: dayLabel(a.date) })}
                </AppText>
                <AppText color="textSecondary">{advanceLine(a)}</AppText>
                {a.status === 'ACTIVE' ? (
                  <AppText
                    color={a.outstanding > 0 ? 'danger' : 'success'}
                    testID={`advance-${a.id}-owed`}
                  >
                    {a.outstanding > 0
                      ? t('staffAdvances.owed', { amount: rupees(a.outstanding) })
                      : t('staffAdvances.repaid')}
                  </AppText>
                ) : null}
              </Card>
            ))
          )}
          <ComputerRows
            rows={[{ label: 'staffAdvances.computerRest', path: '/dashboard/hr/advances' }]}
            testID="advances-computer"
          />
        </View>
      )}
    </StaffScreen>
  );
}

const PAID_BY: readonly Choice<HrPaymentMethod>[] = [
  { value: 'CASH', label: t('staffLine.cash') },
  { value: 'UPI', label: t('staffLine.upi') },
  { value: 'BANK', label: t('staffLine.bank') },
];

export function StaffGiveAdvanceScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const today = todayIst();
  const { state, reload } = useLoad(
    () => client.employees({ status: 'ACTIVE', size: 100 }),
    [client, shop.shopId],
  );
  const people = state.data?.items ?? [];
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [cut, setCut] = useState('');
  const [paidBy, setPaidBy] = useState<HrPaymentMethod>('CASH');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [picking, setPicking] = useState<'person' | 'date' | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [unsure, setUnsure] = useState(false);
  const person = people.find((p) => p.id === employeeId) ?? null;
  const amountValue = parseAmount(amount);
  const cutValue = parseAmount(cut);
  const cutTooBig = amountValue != null && cutValue != null && cutValue > amountValue;
  const ready = Boolean(employeeId && amountValue && cutValue && !cutTooBig);

  async function give() {
    if (saving || !ready || !employeeId || !amountValue || !cutValue) return;
    setSaving(true);
    setFailure(null);
    try {
      await client.giveAdvance({
        employeeId,
        date,
        amount: amountValue,
        monthlyDeduction: cutValue,
        paidBy,
        note: note.trim() || null,
      });
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      // No answer: the advance may be saved. Look at the list before giving it again.
      setUnsure(isNotReachable(error));
      setSaving(false);
    }
  }

  return (
    <StaffScreen
      title={t('staffAdvances.give')}
      area="advances"
      testID="give-advance"
      footer={() => (
        <PrimaryButton
          label={
            amountValue
              ? t('staffAdvances.giveAmount', { amount: rupees(amountValue) })
              : t('staffAdvances.give')
          }
          onPress={() => void give()}
          loading={saving}
          disabled={!ready || saving || unsure}
          testID="give-advance-save"
        />
      )}
    >
      {() =>
        state.status === 'failed' ? (
          <LoadFailed error={state.error} onRetry={reload} testID="give-advance-error" />
        ) : !state.data ? (
          <SkeletonList rows={4} testID="give-advance-loading" />
        ) : (
          <View style={{ gap: tokens.space.xs }}>
            {unsure ? (
              <Notice
                tone="warning"
                title={t('staff.unsure')}
                action={{ label: t('staff.checkList'), onPress: () => navigation.goBack() }}
                testID="give-advance-unsure"
              />
            ) : (
              <ActionFailed error={failure} testID="give-advance-save-error" />
            )}
            <PickerField
              label={t('staffAdvances.person')}
              value={person ? `${person.name} · ${person.code}` : ''}
              placeholder={t('staffAdvances.pickPerson')}
              onPress={() => setPicking('person')}
              testID="give-advance-person"
            />
            <FormField
              label={t('staffAdvances.amount')}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              testID="give-advance-amount"
            />
            <FormField
              label={t('staffAdvances.monthlyCut')}
              value={cut}
              onChangeText={setCut}
              keyboardType="decimal-pad"
              helper={t('staffAdvances.monthlyCutHelper')}
              error={cutTooBig ? t('staffAdvances.cutTooBig') : undefined}
              testID="give-advance-cut"
            />
            <AppText variant="secondary" color="textSecondary">
              {t('staffAdvances.paidBy')}
            </AppText>
            <ChoiceChips
              choices={PAID_BY}
              value={paidBy}
              onChange={setPaidBy}
              label={t('staffAdvances.paidBy')}
              testID="give-advance-paid-by"
            />
            <PickerField
              label={t('staffAdvances.date')}
              value={dayLabel(date)}
              placeholder={t('staffAdvances.date')}
              icon="calendar"
              onPress={() => setPicking('date')}
              testID="give-advance-date"
            />
            <FormField
              label={t('staffAdvances.note')}
              value={note}
              onChangeText={setNote}
              maxLength={500}
              testID="give-advance-note"
            />
            <OptionSheet
              visible={picking === 'person'}
              title={t('staffAdvances.pickPerson')}
              options={people.map((p) => ({
                value: p.id,
                label: p.name,
                line: [p.code, p.designation].filter(Boolean).join(' · '),
              }))}
              value={employeeId}
              onPick={(id) => {
                setEmployeeId(id);
                setPicking(null);
              }}
              onCancel={() => setPicking(null)}
              testID="give-advance-person-sheet"
            />
            <DateSheet
              visible={picking === 'date'}
              title={t('staffAdvances.date')}
              value={date}
              max={today}
              today={today}
              onDone={(d) => {
                setDate(d);
                setPicking(null);
              }}
              onCancel={() => setPicking(null)}
              testID="give-advance-calendar"
            />
          </View>
        )
      }
    </StaffScreen>
  );
}
