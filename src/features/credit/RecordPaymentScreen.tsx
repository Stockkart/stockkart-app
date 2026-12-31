/**
 * Record money a customer paid against what they owe (`POST /credit/settlement`): amount (filled
 * with the full balance, editable), how they paid, an optional note. The server checks the amount
 * and posts it to the ledger; its refusal is shown word for word.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import type { SettlementMethod } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  ChoiceChips,
  Collapsible,
  DateSheet,
  dayLabel,
  FormField,
  Notice,
  PickerField,
  PrimaryButton,
  Screen,
  useFormErrors,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { attemptId } from '../../lib/ids';
import { parseAmount, rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';
import { addDays, todayIst } from '../../lib/today';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { methodTakesReference, paymentExtras } from './creditAdjust';
import { BALANCE_EPS } from './creditView';

const METHODS: readonly Choice<SettlementMethod>[] = [
  { value: 'CASH', label: t('method.cash') },
  { value: 'UPI', label: t('method.upi') },
  { value: 'BANK', label: t('method.bank') },
  { value: 'CARD', label: t('method.card') },
];

/** The amount field's first value: the balance owed, or empty when nothing is owed. */
export function initialAmount(balance: number): string {
  return balance >= BALANCE_EPS ? (Math.round(balance * 100) / 100).toFixed(2) : '';
}

export function RecordPaymentScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'RecordPayment'>>();
  const { tokens } = useTheme();
  const { account } = route.params;
  const [amount, setAmount] = useState(initialAmount(account.currentBalance));
  const [method, setMethod] = useState<SettlementMethod>('CASH');
  const [note, setNote] = useState('');
  // Parity: a payment taken on an earlier day, and its UPI / bank / card reference.
  const today = useRef(todayIst()).current;
  const [day, setDay] = useState(today);
  const [reference, setReference] = useState('');
  const [dateOpen, setDateOpen] = useState(false);
  const form = useFormErrors<'amount'>();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  // One key for this screen: pressing Save again after a lost answer cannot post twice.
  const sourceKey = useRef(attemptId()).current;
  const owed = Math.max(0, account.currentBalance);
  // Wave 3: the same screen pays a vendor, in vendor words (a vendor's balance > 0 = you owe).
  const vendor = account.partyType === 'VENDOR';
  const typed = parseAmount(amount);
  const extra = typed !== null && typed - owed >= BALANCE_EPS ? typed - owed : 0;

  async function save() {
    if (saving) return;
    const value = parseAmount(amount);
    if (!form.show({ amount: value === null ? t('payment.amountInvalid') : undefined })) return;
    if (value === null) return;
    setSaving(true);
    setFailure(null);
    try {
      const request = {
        partyType: account.partyType,
        partyId: account.partyId,
        partyDisplayName: account.partyDisplayName,
        ...(account.partyPhone ? { partyPhone: account.partyPhone } : {}),
        amount: value,
        paymentMethod: method,
        ...(note.trim() ? { note: note.trim() } : {}),
        sourceKey,
      };
      const extras = paymentExtras(method, day, reference, today);
      // A plain payment goes as before; a date or a reference goes with the fuller request.
      if (Object.keys(extras).length === 0) await client.recordSettlement(request);
      else await client.recordDetailedSettlement({ ...request, ...extras });
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      setSaving(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;

  return (
    <Screen
      title={vendor ? t('vendorPayment.title') : t('payment.title')}
      onBack={() => navigation.goBack()}
      backTestID="payment-back"
      scroll
      scrollRef={form.scrollRef}
      testID="payment"
      footer={
        <PrimaryButton
          label={t('payment.save')}
          onPress={() => void save()}
          loading={saving}
          testID="payment-save"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <AppText color="textSecondary">
          {owed < BALANCE_EPS
            ? vendor
              ? t('vendorPayment.owesNothing', { name: account.partyDisplayName })
              : t('payment.owesNothing', { name: account.partyDisplayName })
            : vendor
            ? t('vendorPayment.owes', { name: account.partyDisplayName, amount: rupees(owed) })
            : t('payment.owes', { name: account.partyDisplayName, amount: rupees(owed) })}
        </AppText>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="payment-error"
          />
        ) : null}
        <FormField
          label={vendor ? t('vendorPayment.amount') : t('payment.amount')}
          value={amount}
          onChangeText={form.changing('amount', setAmount)}
          numeric="decimal"
          prefix={t('payment.rupeeSign')}
          {...form.field('amount')}
          helper={
            extra > 0
              ? vendor
                ? t('vendorPayment.extra', { amount: rupees(extra) })
                : t('payment.extra', { amount: rupees(extra) })
              : undefined
          }
          testID="payment-amount"
        />
        <AppText variant="heading" accessibilityRole="header">
          {vendor ? t('vendorPayment.how') : t('payment.how')}
        </AppText>
        <ChoiceChips
          choices={METHODS}
          value={method}
          onChange={setMethod}
          label={vendor ? t('vendorPayment.how') : t('payment.how')}
          testID="payment-method"
        />
        <FormField
          label={t('payment.note')}
          value={note}
          onChangeText={setNote}
          maxLength={200}
          testID="payment-note"
        />
        <Collapsible
          title={t('payment.more')}
          summary={dotJoin(
            nb(day === today ? t('payment.today') : dayLabel(day)),
            reference.trim() && methodTakesReference(method) ? reference.trim() : null,
          )}
          defaultOpen={false}
          testID="payment-more"
        >
          <View style={{ gap: tokens.space.md }}>
            <PickerField
              label={vendor ? t('vendorPayment.day') : t('payment.day')}
              value={dayLabel(day)}
              placeholder=""
              icon="calendar"
              onPress={() => setDateOpen(true)}
              helper={t('payment.dayHelper')}
              testID="payment-day"
            />
            {methodTakesReference(method) ? (
              <FormField
                label={t('payment.reference')}
                value={reference}
                onChangeText={setReference}
                autoCapitalize="characters"
                maxLength={128}
                helper={t('payment.referenceHelper')}
                testID="payment-reference"
              />
            ) : null}
          </View>
        </Collapsible>
      </View>
      <DateSheet
        visible={dateOpen}
        title={vendor ? t('vendorPayment.day') : t('payment.day')}
        value={day}
        min={addDays(today, -365)}
        max={today}
        today={today}
        onDone={(picked) => {
          setDateOpen(false);
          setDay(picked);
        }}
        onCancel={() => setDateOpen(false)}
        testID="payment-day-sheet"
      />
    </Screen>
  );
}
