/**
 * Return to customer: choose how many of each line come back (whole units, at most what was sold
 * minus earlier returns of this bill), how the customer is paid back (Cash, UPI, or Credit for a
 * named customer), an optional reason, then "Return N items" (`POST /refund`). The server values
 * the return; its amount and credit note number show on the next screen.
 *
 * `POST /refund` has no idempotency key, so the button sends once and is never retried for the
 * user: a second tap while it runs does nothing.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import type { ReturnMethod } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  FormField,
  Notice,
  PrimaryButton,
  QuantityStepper,
  Screen,
  SkeletonList,
  type Choice,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  canRefundOnCredit,
  customerReturnRequest,
  returnableLines,
  returnMethods,
  stepQuantity,
  totalChosen,
} from './returnsView';

export const METHOD_LABEL: Record<ReturnMethod, StringId> = {
  CASH: 'returns.cash',
  ONLINE: 'returns.upi',
  CREDIT: 'returns.credit',
};

export function CustomerReturnScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { sale } = useRoute<RouteProp<RootParams, 'CustomerReturn'>>().params;
  const { client } = useServices();
  const { tokens } = useTheme();
  // Earlier returns of this bill; without them the server still refuses too many.
  const { state } = useLoad(
    () =>
      sale.invoiceNo
        ? client
            .customerReturns({ invoiceNo: sale.invoiceNo })
            .then((p) => p.refunds ?? [])
            .catch(() => [])
        : Promise.resolve([]),
    [client, sale.invoiceNo],
  );
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<ReturnMethod>('CASH');
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const inFlight = useRef(false);

  const lines = state.data ? returnableLines(sale, state.data) : [];
  const methods: Choice<ReturnMethod>[] = returnMethods(canRefundOnCredit(sale)).map((m) => ({
    value: m,
    label: t(METHOD_LABEL[m]),
  }));
  const chosen = totalChosen(quantities);

  async function send() {
    const request = customerReturnRequest(sale, lines, quantities, method, reason);
    if (!request || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setFailure(null);
    try {
      const done = await client.returnToCustomer(request);
      navigation.replace('ReturnDone', {
        kind: 'customer',
        id: done.refundId,
        number: done.creditNoteNo,
        amount: done.refundAmount,
      });
    } catch (error) {
      setFailure(error);
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  return (
    <Screen
      title={t('returns.customerTitle', { number: sale.invoiceNo ?? '' })}
      onBack={() => navigation.goBack()}
      backTestID="customer-return-back"
      scroll
      testID="customer-return"
      footer={
        <PrimaryButton
          label={t('returns.send', { count: count(chosen) })}
          onPress={() => void send()}
          loading={sending}
          disabled={chosen <= 0 || state.status === 'loading'}
          testID="customer-return-send"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="customer-return-error"
          />
        ) : null}
        <AppText color="textSecondary">
          {[sale.customerName || t('history.walkIn'), rupees(sale.grandTotal)].join(' · ')}
        </AppText>
        {state.status === 'loading' && !state.data ? (
          <SkeletonList rows={3} testID="customer-return-loading" />
        ) : (
          <Card flush testID="customer-return-lines">
            {lines.map((row, i) => (
              <View
                key={row.key}
                style={{
                  padding: tokens.space.md,
                  gap: tokens.space.sm,
                  borderBottomWidth: i === lines.length - 1 ? 0 : 1,
                  borderBottomColor: tokens.color.borderDefault,
                }}
                testID={`customer-return-line-${i}`}
              >
                <AppText>{row.line.name}</AppText>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: tokens.space.sm,
                  }}
                >
                  <AppText variant="secondary" color="textSecondary" style={{ flex: 1 }}>
                    {row.max <= 0
                      ? t('returns.nothingLeft')
                      : row.returned > 0
                      ? t('returns.soldReturned', {
                          sold: count(row.sold),
                          returned: count(row.returned),
                        })
                      : t('returns.sold', { sold: count(row.sold) })}
                  </AppText>
                  {row.max > 0 ? (
                    <QuantityStepper
                      quantity={quantities[row.key] ?? 0}
                      onMinus={() =>
                        setQuantities((q) => ({
                          ...q,
                          [row.key]: stepQuantity(q[row.key] ?? 0, -1, row.max),
                        }))
                      }
                      onPlus={() =>
                        setQuantities((q) => ({
                          ...q,
                          [row.key]: stepQuantity(q[row.key] ?? 0, 1, row.max),
                        }))
                      }
                      minusLabel={t('returns.oneLess', { name: row.line.name })}
                      plusLabel={t('returns.oneMore', { name: row.line.name })}
                      testID={`customer-return-line-${i}-qty`}
                    />
                  ) : null}
                </View>
              </View>
            ))}
          </Card>
        )}
        <AppText variant="heading" accessibilityRole="header">
          {t('returns.payBack')}
        </AppText>
        <ChoiceChips
          choices={methods}
          value={method}
          onChange={setMethod}
          label={t('returns.payBack')}
          testID="customer-return-method"
        />
        <FormField
          label={t('returns.reason')}
          value={reason}
          onChangeText={setReason}
          maxLength={200}
          testID="customer-return-reason"
        />
        <AppText variant="secondary" color="textSecondary">
          {t('returns.amountAfter')}
        </AppText>
      </View>
    </Screen>
  );
}
