/**
 * Money on a guest's phone order, in a bottom sheet: take a payment (Cash, UPI, Card or Bank, one
 * mode at a time; the amount starts at what is still due) or hand money back (the amount starts at
 * what the shop owes). For cash the cashier may type what the guest handed over and the server
 * works out the change; cash above what is due is refused by the server, so the sheet stops it
 * first (`cafeForms.paymentRequest`). Splitting cash and UPI stays on the computer. One request
 * in flight; the server's refusal is shown word for word.
 */
import { useState } from 'react';
import { View } from 'react-native';

import type { CafePaymentMode, CafeTableOrder } from '../../api/cafeContracts';
import { useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  FormField,
  Notice,
  PrimaryButton,
  TextButton,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useTheme } from '../../theme';
import { actionRefused } from '../../theme/haptics';
import { paymentRequest, refundAmount, type PaymentProblem } from './cafeForms';

const MODES: readonly Choice<CafePaymentMode>[] = [
  { value: 'CASH', label: t('pay.cash'), icon: 'payment' },
  { value: 'UPI', label: t('pay.upi'), icon: 'phone' },
  { value: 'CARD', label: t('cafe.card') },
  { value: 'BANK', label: t('cafe.bank') },
];

const PROBLEM: Record<PaymentProblem, Parameters<typeof t>[0]> = {
  amount: 'cafe.amountProblem',
  cashOverDue: 'cafe.cashOverDue',
  handedShort: 'cafe.handedShort',
};

/** Two decimals without grouping, for an amount field. */
function plain(amount: number): string {
  return amount > 0 ? amount.toFixed(2).replace(/\.00$/, '') : '';
}

export interface PhoneMoneySheetProps {
  order: CafeTableOrder;
  kind: 'pay' | 'refund';
  onDone: () => void;
  onClose: () => void;
}

export function PhoneMoneySheet({ order, kind, onDone, onClose }: PhoneMoneySheetProps) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const due = Math.max(0, order.balance ?? 0);
  const owed = Math.abs(Math.min(0, order.balance ?? 0)) || (order.paid ?? 0);
  const [mode, setMode] = useState<CafePaymentMode>('CASH');
  const [amount, setAmount] = useState(plain(kind === 'pay' ? due : owed));
  const [handed, setHanded] = useState('');
  const [problem, setProblem] = useState<PaymentProblem | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  async function save() {
    if (saving) return;
    setProblem(null);
    setFailure(null);
    let send: () => Promise<unknown>;
    if (kind === 'pay') {
      const built = paymentRequest({ mode, amount, handed }, due);
      if ('problem' in built) {
        setProblem(built.problem);
        return;
      }
      send = () => client.payTableOrder(order.id, built.request);
    } else {
      const value = refundAmount(amount);
      if (value == null) {
        setProblem('amount');
        return;
      }
      send = () => client.refundTableOrder(order.id, { mode, amount: value });
    }
    setSaving(true);
    try {
      await send();
      onDone();
    } catch (error) {
      void actionRefused();
      setFailure(error);
    } finally {
      setSaving(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  return (
    <BottomSheet visible closeLabel={t('common.cancel')} onClose={onClose} testID="money">
      <View style={{ gap: tokens.space.md }}>
        <AppText variant="heading" accessibilityRole="header">
          {kind === 'pay'
            ? t('cafe.paymentTitle', { number: order.orderNo })
            : t('cafe.handBackTitle', { number: order.orderNo })}
        </AppText>
        <AppText color="textSecondary">
          {kind === 'pay'
            ? t('cafe.stillDue', { amount: rupees(due) })
            : t('cafe.owed', { amount: rupees(owed) })}
        </AppText>
        <ChoiceChips
          choices={MODES}
          value={mode}
          onChange={setMode}
          label={t('pay.how')}
          testID="money-mode"
        />
        <FormField
          label={t('cafe.amount')}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          error={
            problem === 'amount' || problem === 'cashOverDue' ? t(PROBLEM[problem]) : undefined
          }
          testID="money-amount"
        />
        {kind === 'pay' && mode === 'CASH' ? (
          <FormField
            label={t('cafe.handedOver')}
            value={handed}
            onChangeText={setHanded}
            keyboardType="decimal-pad"
            helper={t('cafe.handedHelper')}
            error={problem === 'handedShort' ? t(PROBLEM.handedShort) : undefined}
            testID="money-handed"
          />
        ) : null}
        {failureText ? (
          <Notice tone="danger" title={failureText.title} testID="money-error" />
        ) : null}
        <PrimaryButton
          label={kind === 'pay' ? t('cafe.savePayment') : t('cafe.handBack')}
          onPress={() => void save()}
          loading={saving}
          testID="money-save"
        />
        <TextButton label={t('common.cancel')} onPress={onClose} testID="money-cancel" />
      </View>
    </BottomSheet>
  );
}
