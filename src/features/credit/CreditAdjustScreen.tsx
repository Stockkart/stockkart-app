/**
 * Add a charge to a credit account, or write an amount off: amount, the day it belongs to
 * (calendar, today or earlier) and a note (a write-off needs its reason). The save asks first,
 * naming the person and the amount; one key per screen visit, so a repeat cannot post twice. The
 * server posts it to the ledger and the books; its refusal is shown word for word.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../app/services';
import {
  AppText,
  ConfirmSheet,
  DateSheet,
  dayLabel,
  FormField,
  Notice,
  PickerField,
  PrimaryButton,
  Screen,
  useFormErrors,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { attemptId } from '../../lib/ids';
import { parseAmount, rupees } from '../../lib/money';
import { addDays, todayIst } from '../../lib/today';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  adjustErrors,
  adjustWords,
  chargeRequest,
  writeOffRequest,
  type AdjustForm,
} from './creditAdjust';
import { BALANCE_EPS } from './creditView';

export function CreditAdjustScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'CreditAdjust'>>();
  const { tokens } = useTheme();
  const { account, kind } = route.params;
  const today = useRef(todayIst()).current;
  const vendor = account.partyType === 'VENDOR';
  const owed = Math.max(0, account.currentBalance);
  const [form, setForm] = useState<AdjustForm>({
    amount: kind === 'writeOff' && owed >= BALANCE_EPS ? owed.toFixed(2) : '',
    day: today,
    note: '',
  });
  const errors = useFormErrors<'amount' | 'note'>();
  const [dateOpen, setDateOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const sourceKey = useRef(attemptId()).current;
  const set = (patch: Partial<AdjustForm>) => setForm((f) => ({ ...f, ...patch }));

  function check() {
    if (saving) return;
    if (!errors.show(adjustErrors(kind, form, account.currentBalance))) return;
    setAsking(true);
  }

  async function save() {
    setAsking(false);
    if (saving) return;
    setSaving(true);
    setFailure(null);
    try {
      if (kind === 'charge')
        await client.recordCharge(chargeRequest(account, form, today, sourceKey));
      else await client.recordDetailedSettlement(writeOffRequest(account, form, today, sourceKey));
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      setSaving(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  const amount = parseAmount(form.amount);
  const words = adjustWords(kind, vendor, {
    name: account.partyDisplayName,
    amount: amount === null ? '' : rupees(amount),
  });
  return (
    <Screen
      title={words.title}
      onBack={() => navigation.goBack()}
      backTestID="adjust-back"
      scroll
      scrollRef={errors.scrollRef}
      testID="adjust"
      footer={
        <PrimaryButton label={words.save} onPress={check} loading={saving} testID="adjust-save" />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <View style={{ gap: tokens.space.xs }}>
          <AppText variant="heading" testID="adjust-name">
            {account.partyDisplayName}
          </AppText>
          <AppText color="textSecondary">{words.line}</AppText>
          {kind === 'writeOff' ? (
            <AppText color="textSecondary" testID="adjust-owed">
              {vendor
                ? t('adjust.vendorOwed', { amount: rupees(owed) })
                : t('adjust.customerOwed', { amount: rupees(owed) })}
            </AppText>
          ) : null}
        </View>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="adjust-error"
          />
        ) : null}
        <FormField
          label={words.amount}
          value={form.amount}
          onChangeText={errors.changing('amount', (v) => set({ amount: v }))}
          numeric="decimal"
          prefix={t('payment.rupeeSign')}
          {...errors.field('amount')}
          testID="adjust-amount"
        />
        <PickerField
          label={t('adjust.day')}
          value={dayLabel(form.day)}
          placeholder=""
          icon="calendar"
          onPress={() => setDateOpen(true)}
          testID="adjust-day"
        />
        <FormField
          label={words.note}
          value={form.note}
          onChangeText={errors.changing('note', (v) => set({ note: v }))}
          maxLength={200}
          {...errors.field('note')}
          testID="adjust-note"
        />
      </View>
      <DateSheet
        visible={dateOpen}
        title={t('adjust.day')}
        value={form.day}
        min={addDays(today, -365)}
        max={today}
        today={today}
        onDone={(day) => {
          setDateOpen(false);
          set({ day });
        }}
        onCancel={() => setDateOpen(false)}
        testID="adjust-day-sheet"
      />
      <ConfirmSheet
        visible={asking}
        question={words.question}
        explanation={t('adjust.confirmLine')}
        confirmLabel={words.save}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void save()}
        onCancel={() => setAsking(false)}
        testID="adjust-confirm"
      />
    </Screen>
  );
}
