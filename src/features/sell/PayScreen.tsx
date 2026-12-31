/**
 * Take the payment for the open bill: Cash, UPI or Credit. "Split the payment" puts part on one
 * way and the rest on another (the web's Cash + Online, Online + Credit, Credit + Cash): pick the
 * second way, type one amount, the rest fills in. With cash, "Cash given by the customer" shows
 * the change to give back (the server's answer). Credit puts its part on the customer's credit
 * account, so it needs a saved customer on the bill. On success the Done screen replaces this one.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { PaymentMethod, TenderMethod } from '../../api/contracts';
import { useBill, useServices } from '../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  TextButton,
  useFormErrors,
  type Choice,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused } from '../../theme/haptics';
import { billAmountToCollect } from './billController';
import { amountOn, payPlan, secondMethods, type PayPlan } from './payView';

const METHOD_LABEL: Record<PaymentMethod, StringId> = {
  CASH: 'pay.cash',
  ONLINE: 'pay.upi',
  CREDIT: 'pay.credit',
};

const METHODS: readonly Choice<PaymentMethod>[] = [
  { value: 'CASH', label: t('pay.cash'), icon: 'payment' },
  { value: 'ONLINE', label: t('pay.upi'), icon: 'phone' },
  { value: 'CREDIT', label: t('pay.credit'), icon: 'credit' },
];

const SPLIT_AMOUNT_LABEL: Record<PaymentMethod, StringId> = {
  CASH: 'pay.splitAmountCash',
  ONLINE: 'pay.splitAmountUpi',
  CREDIT: 'pay.splitAmountCredit',
};

const REST_LABEL: Record<PaymentMethod, StringId> = {
  CASH: 'pay.restCash',
  ONLINE: 'pay.restUpi',
  CREDIT: 'pay.restCredit',
};

const PART_LABEL: Record<PaymentMethod, StringId> = {
  CASH: 'pay.partCash',
  ONLINE: 'pay.partUpi',
  CREDIT: 'pay.partCredit',
};

const CHANGE_DEBOUNCE_MS = 350;

/** The confirm button's text for a method and amount. */
export function confirmLabel(
  method: TenderMethod,
  amount: string,
  customer: string | null,
): string {
  switch (method) {
    case 'ONLINE':
      return t('pay.confirmUpi', { amount });
    case 'CREDIT':
      return t('pay.confirmCredit', { amount, name: customer ?? '' });
    default:
      return t('pay.confirmCash', { amount });
  }
}

/** "₹ 500.00 cash" for one part of a split payment. */
export function partText(method: PaymentMethod, amount: number): string {
  return t(PART_LABEL[method], { amount: rupees(amount) });
}

/** wave 7: a cafe table's Pay goes on to its own Done and Customer screens. */
export interface PayScreenProps {
  onPaid?: () => void;
  onCustomer?: () => void;
}

export function PayScreen({ onPaid, onCustomer }: PayScreenProps = {}) {
  const { bill, state } = useBill();
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [second, setSecond] = useState<PaymentMethod | null>(null);
  const [firstText, setFirstText] = useState('');
  const [receivedText, setReceivedText] = useState('');
  const [change, setChange] = useState<number | null>(null);
  const [paying, setPaying] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const form = useFormErrors<'split' | 'received'>();
  const changeRun = useRef(0);
  const current = state.bill;
  const due = billAmountToCollect(current);
  const total = rupees(due);
  const customer = current?.customerName ?? null;
  const plan: PayPlan = payPlan({ first: method, second, total: due, firstText, receivedText });
  const creditBlocked = plan.usesCredit && !current?.customerId;
  const cashDue = plan.problems.splitAmount ? 0 : plan.amounts.cashAmount;

  // The change to give back is the server's answer; a newer keystroke drops an older answer.
  useEffect(() => {
    const id = ++changeRun.current;
    setChange(null);
    const received = plan.cashReceived;
    if (received === undefined || cashDue <= 0) return;
    const timer = setTimeout(() => {
      client.cashChange(cashDue, received).then(
        (answer) => {
          if (id === changeRun.current) setChange(answer);
        },
        () => undefined,
      );
    }, CHANGE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [client, cashDue, plan.cashReceived]);

  function chooseMethod(next: PaymentMethod) {
    setMethod(next);
    if (second === next) setSecond(secondMethods(next)[0] ?? null);
    form.clearAll();
  }

  function startSplit() {
    setSecond(secondMethods(method)[0] ?? null);
    setFirstText('');
    form.clearAll();
  }

  function endSplit() {
    setSecond(null);
    setFirstText('');
    form.clearAll();
  }

  async function pay() {
    const ok = form.show({
      split: plan.problems.splitAmount ? t('pay.splitAmountProblem', { total }) : undefined,
      received: plan.problems.cashReceived
        ? t('pay.cashGivenProblem', { amount: rupees(plan.amounts.cashAmount) })
        : undefined,
    });
    if (!ok) return;
    setPaying(true);
    setFailure(null);
    try {
      // One way and exact cash: the same request as before (the whole amount on that way).
      if (second || plan.cashReceived !== undefined) {
        await bill.pay(plan.method, {
          ...(second ? { amounts: plan.amounts } : {}),
          ...(plan.cashReceived !== undefined ? { cashReceived: plan.cashReceived } : {}),
        });
      } else {
        await bill.pay(method);
      }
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
  const splitReady = second !== null && !plan.problems.splitAmount;
  const label =
    second && splitReady
      ? t('pay.confirmSplit', {
          first: partText(method, amountOn(plan.amounts, method)),
          second: partText(second, amountOn(plan.amounts, second)),
        })
      : second
      ? t('pay.confirmSplit', { first: t(METHOD_LABEL[method]), second: t(METHOD_LABEL[second]) })
      : confirmLabel(method, total, customer);

  return (
    <Screen
      title={t('pay.title')}
      onBack={() => navigation.goBack()}
      backTestID="pay-back"
      scroll
      scrollRef={form.scrollRef}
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
            label={label}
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
          onChange={chooseMethod}
          label={t('pay.how')}
          layout="fill"
          testID="pay-method"
        />
        {second === null ? (
          due > 0 ? (
            <ListCard>
              <ListRow
                icon="plus"
                label={t('pay.split')}
                line={t('pay.splitLine')}
                onPress={startSplit}
                last
                testID="pay-split"
              />
            </ListCard>
          ) : null
        ) : (
          <Card testID="pay-split-card">
            <View style={{ gap: tokens.space.md }}>
              <FormField
                label={t(SPLIT_AMOUNT_LABEL[method])}
                value={firstText}
                onChangeText={form.changing('split', (v: string) =>
                  setFirstText(v.replace(/[^0-9.]/g, '')),
                )}
                numeric="decimal"
                prefix={t('payment.rupeeSign')}
                autoFocus
                {...form.field('split')}
                testID="pay-split-amount"
              />
              <View style={{ gap: tokens.space.sm }}>
                <AppText variant="secondary" color="textSecondary">
                  {t('pay.restBy')}
                </AppText>
                <ChoiceChips
                  choices={secondMethods(method).map((m) => ({
                    value: m,
                    label: t(METHOD_LABEL[m]),
                  }))}
                  value={second}
                  onChange={(next: PaymentMethod) => setSecond(next)}
                  label={t('pay.restBy')}
                  layout="fill"
                  testID="pay-split-second"
                />
              </View>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  gap: tokens.space.md,
                }}
              >
                <AppText style={{ flex: 1 }}>{t(REST_LABEL[second])}</AppText>
                <AppText variant="heading" testID="pay-split-rest">
                  {splitReady ? rupees(amountOn(plan.amounts, second)) : t('pay.restBlank')}
                </AppText>
              </View>
              <TextButton label={t('pay.splitOff')} onPress={endSplit} testID="pay-split-off" />
            </View>
          </Card>
        )}
        {cashDue > 0 ? (
          <FormField
            label={t('pay.cashGiven')}
            value={receivedText}
            onChangeText={form.changing('received', (v: string) =>
              setReceivedText(v.replace(/[^0-9.]/g, '')),
            )}
            numeric="decimal"
            prefix={t('payment.rupeeSign')}
            helper={change != null ? t('pay.change', { amount: rupees(change) }) : undefined}
            {...form.field('received')}
            testID="pay-cash-given"
          />
        ) : null}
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
