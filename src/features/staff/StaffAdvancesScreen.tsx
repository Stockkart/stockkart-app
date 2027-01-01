/**
 * Advances (the web's Advances page): money given ahead of salary, still-owed ones first. Each
 * shows the amount, the monthly cut, and what the server says is recovered and still owed
 * (recovery counts finalised salary months only). Chips: All / Owed / Fully back / Cancelled. A
 * row opens that person's advances and statement, where an advance can be cancelled. "Give
 * advance" opens its own screen: person, amount, monthly cut, paid by, date and a note; one
 * request per tap, because the server has no key for it and a second request would be a second
 * advance.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { Advance, HrPaymentMethod } from '../../api/contracts';
import { isNotReachable } from '../../api/transport';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  ChoiceChips,
  DateSheet,
  dayLabel,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  SkeletonList,
  useFormErrors,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { parseAmount, rupees } from '../../lib/money';
import { todayIst } from '../../lib/today';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { dotJoin } from '../../lib/text';
import { useTheme } from '../../theme';
import { advanceCounts, advanceMatches, type AdvanceFilter } from './pay/advanceView';
import { advanceOrder } from './payroll';
import { ActionFailed, LoadFailed, StaffScreen } from './staffKit';

/** Under the name: when it was given, the monthly cut, what is back so far; one fact a line. */
export function advanceLine(a: Advance): string {
  const given = t('staffAdvances.given', { date: dayLabel(a.date) });
  if (a.status === 'CANCELLED') return given;
  return [
    given,
    t('staffAdvances.cut', { amount: rupees(a.monthlyDeduction) }),
    a.recovered > 0 ? t('staffAdvances.recovered', { amount: rupees(a.recovered) }) : null,
    a.journalPosted ? null : t('staffAdvances.notInAccounts'),
  ]
    .filter(Boolean)
    .join('\n');
}

export function StaffAdvancesScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(() => client.advances(), [client, shop.shopId]);
  useFocusReload(reload);
  const [filter, setFilter] = useState<AdvanceFilter>('ALL');
  const all = state.data ? advanceOrder(state.data) : [];
  const counts = advanceCounts(all);
  const advances = all.filter((a) => advanceMatches(a, filter));
  const chips: readonly Choice<AdvanceFilter>[] = [
    { value: 'ALL', label: t('staffAdvances.chipAll', { count: counts.ALL }) },
    { value: 'OWED', label: t('staffAdvances.chipOwed', { count: counts.OWED }) },
    { value: 'REPAID', label: t('staffAdvances.chipRepaid', { count: counts.REPAID }) },
    { value: 'CANCELLED', label: t('staffAdvances.chipCancelled', { count: counts.CANCELLED }) },
  ];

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
          ) : all.length === 0 ? (
            <EmptyState sentence={t('staffAdvances.none')} testID="advances-none" />
          ) : (
            <ChoiceChips
              choices={chips}
              value={filter}
              onChange={setFilter}
              label={t('staffAdvances.title')}
              layout="scroll"
              testID="advances-filter"
            />
          )}
          {!state.data || all.length === 0 ? null : advances.length === 0 ? (
            <EmptyState sentence={t('staffAdvances.noneHere')} testID="advances-none-here" />
          ) : (
            <ListCard testID="advances-list">
              {advances.map((a, i) => (
                <ListRow
                  key={a.id}
                  label={a.employeeName ?? a.employeeCode ?? t('common.unnamed')}
                  line={advanceLine(a)}
                  amount={rupees(a.amount)}
                  amountLine={
                    a.status !== 'ACTIVE'
                      ? t('staffAdvances.cancelled')
                      : a.outstanding > 0
                      ? t('staffAdvances.owed', { amount: rupees(a.outstanding) })
                      : t('staffAdvances.repaid')
                  }
                  onPress={() =>
                    navigation.navigate('StaffAdvanceStatement', { employeeId: a.employeeId })
                  }
                  last={i === advances.length - 1}
                  testID={`advance-${a.id}`}
                />
              ))}
            </ListCard>
          )}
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
  const route = useRoute<RouteProp<RootParams, 'StaffGiveAdvance'>>();
  const [employeeId, setEmployeeId] = useState<string | null>(route.params?.employeeId ?? null);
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
  const form = useFormErrors<'person' | 'amount' | 'cut'>();

  async function give() {
    if (saving || unsure) return;
    const ok = form.show({
      person: employeeId ? undefined : t('staffAdvances.personNeeded'),
      amount: amountValue ? undefined : t('staffAdvances.amountNeeded'),
      cut: !cutValue
        ? t('staffAdvances.cutNeeded')
        : cutTooBig
        ? t('staffAdvances.cutTooBig')
        : undefined,
    });
    if (!ok || !employeeId || !amountValue || !cutValue) return;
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
      scrollRef={form.scrollRef}
      footer={() => (
        <PrimaryButton
          label={
            amountValue
              ? t('staffAdvances.giveAmount', { amount: rupees(amountValue) })
              : t('staffAdvances.give')
          }
          onPress={() => void give()}
          loading={saving}
          disabled={saving || unsure}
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
              value={person ? dotJoin(person.name, person.code) : ''}
              placeholder={t('staffAdvances.pickPerson')}
              onPress={() => setPicking('person')}
              {...form.field('person')}
              testID="give-advance-person"
            />
            <FormField
              label={t('staffAdvances.amount')}
              value={amount}
              onChangeText={(v) => {
                form.clear('cut');
                form.changing('amount', setAmount)(v);
              }}
              numeric="decimal"
              prefix={t('staffAdvances.rupee')}
              {...form.field('amount')}
              testID="give-advance-amount"
            />
            <FormField
              label={t('staffAdvances.monthlyCut')}
              value={cut}
              onChangeText={form.changing('cut', setCut)}
              numeric="decimal"
              prefix={t('staffAdvances.rupee')}
              helper={t('staffAdvances.monthlyCutHelper')}
              {...form.field('cut')}
              testID="give-advance-cut"
            />
            <View style={{ gap: tokens.space.xs, marginBottom: tokens.space.md }}>
              <AppText variant="secondary" color="textSecondary">
                {t('staffAdvances.paidBy')}
              </AppText>
              <ChoiceChips
                choices={PAID_BY}
                value={paidBy}
                onChange={setPaidBy}
                label={t('staffAdvances.paidBy')}
                layout="fill"
                testID="give-advance-paid-by"
              />
            </View>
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
                line: dotJoin(p.code, p.designation),
              }))}
              value={employeeId}
              onPick={(id) => {
                form.clear('person');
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
