/**
 * Take the payment for the open bill: Cash, UPI or Credit, the whole total on that one method
 * (split payments stay on the computer). Credit puts the total on the customer's credit account,
 * so it needs a saved customer on the bill. On success the Done screen replaces this one.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { PaymentMethod } from '../../api/contracts';
import { useBill } from '../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  Notice,
  PrimaryButton,
  Screen,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused } from '../../theme/haptics';
import { billAmountToCollect } from './billController';

const METHODS: readonly Choice<PaymentMethod>[] = [
  { value: 'CASH', label: t('pay.cash'), icon: 'payment' },
  { value: 'ONLINE', label: t('pay.upi'), icon: 'phone' },
  { value: 'CREDIT', label: t('pay.credit'), icon: 'credit' },
];

/** The confirm button's text for a method and amount. */
export function confirmLabel(
  method: PaymentMethod,
  amount: string,
  customer: string | null,
): string {
  switch (method) {
    case 'CASH':
      return t('pay.confirmCash', { amount });
    case 'ONLINE':
      return t('pay.confirmUpi', { amount });
    case 'CREDIT':
      return t('pay.confirmCredit', { amount, name: customer ?? '' });
  }
}

/** wave 7: a cafe table's Pay goes on to its own Done and Customer screens. */
export interface PayScreenProps {
  onPaid?: () => void;
  onCustomer?: () => void;
}

export function PayScreen({ onPaid, onCustomer }: PayScreenProps = {}) {
  const { bill, state } = useBill();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [paying, setPaying] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const current = state.bill;
  const total = rupees(billAmountToCollect(current));
  const customer = current?.customerName ?? null;
  const creditBlocked = method === 'CREDIT' && !current?.customerId;

  async function pay() {
    setPaying(true);
    setFailure(null);
    try {
      await bill.pay(method);
      if (onPaid) onPaid();
      else navigation.replace('Done');
    } catch (error) {
      void actionRefused();
      setFailure(error);
      setPaying(false);
    }
  }

  function chooseCustomer() {
    if (onCustomer) onCustomer();
    else navigation.navigate('Customer');
  }

  const failureText = failure ? errorText(failure) : null;

  return (
    <Screen
      title={t('pay.title')}
      onBack={() => navigation.goBack()}
      backTestID="pay-back"
      scroll
      testID="pay"
      footer={
        creditBlocked ? (
          // Never a dead button: credit without a customer goes to choosing the customer.
          <PrimaryButton
            label={t('pay.chooseCustomer')}
            icon="person"
            onPress={chooseCustomer}
            testID="pay-confirm"
          />
        ) : (
          <PrimaryButton
            label={confirmLabel(method, total, customer)}
            onPress={() => void pay()}
            loading={paying}
            disabled={!current || state.busy}
            testID="pay-confirm"
          />
        )
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <Card testID="pay-total">
          <AppText variant="secondary" color="textSecondary">
            {t('pay.toPay')}
          </AppText>
          <AppText variant="display" testID="pay-amount">
            {total}
          </AppText>
          <AppText variant="secondary" color="textSecondary">
            {t('pay.items', { count: current?.items.length ?? 0 })}
          </AppText>
        </Card>
        <AppText variant="heading" accessibilityRole="header">
          {t('pay.how')}
        </AppText>
        <ChoiceChips
          choices={METHODS}
          value={method}
          onChange={setMethod}
          label={t('pay.how')}
          layout="fill"
          testID="pay-method"
        />
        {creditBlocked ? (
          <Notice
            tone="warning"
            title={t('pay.creditNeedsCustomer')}
            action={{
              label: t('sell.addCustomer'),
              icon: 'person',
              onPress: chooseCustomer,
            }}
            testID="pay-credit-customer"
          />
        ) : null}
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="pay-error"
          />
        ) : null}
      </View>
    </Screen>
  );
}
