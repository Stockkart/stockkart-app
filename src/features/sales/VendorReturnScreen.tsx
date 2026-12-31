/**
 * Return to vendor: for each batch on the bill, how many go back (in the unit it is sold in, at
 * most what is on hand, the web's and the server's cap), how the vendor pays back (Cash, UPI or
 * Credit: less owed to the vendor), an optional reason, then "Return N"
 * (`POST /vendor-purchase-returns`, base units). The server values it; the amount and debit note
 * number show on the next screen. Sent once per tap: the call has no idempotency key.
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
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count } from '../../lib/money';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { METHOD_LABEL } from './CustomerReturnScreen';
import {
  returnMethods,
  stepQuantity,
  totalChosen,
  vendorReturnRequest,
  vendorReturnRows,
} from './returnsView';

export function VendorReturnScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { bill, lots } = useRoute<RouteProp<RootParams, 'VendorReturn'>>().params;
  const { client } = useServices();
  const { tokens } = useTheme();
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<ReturnMethod>('CASH');
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const inFlight = useRef(false);
  const rows = vendorReturnRows(bill, lots);
  const methods: Choice<ReturnMethod>[] = returnMethods(true).map((m) => ({
    value: m,
    label: t(METHOD_LABEL[m]),
  }));
  const chosen = totalChosen(quantities);

  async function send() {
    const request = vendorReturnRequest(bill, rows, quantities, method, reason);
    if (!request || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setFailure(null);
    try {
      const done = await client.returnToVendor(request);
      navigation.replace('ReturnDone', {
        kind: 'vendor',
        id: done.returnId,
        number: done.supplierCreditNoteNo,
        amount: done.returnAmount,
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
      title={t('returns.vendorTitle', { vendor: bill.vendorName ?? '' })}
      onBack={() => navigation.goBack()}
      backTestID="vendor-return-back"
      scroll
      testID="vendor-return"
      footer={
        <PrimaryButton
          label={t('returns.send', { count: count(chosen) })}
          onPress={() => void send()}
          loading={sending}
          disabled={chosen <= 0}
          testID="vendor-return-send"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="vendor-return-error"
          />
        ) : null}
        <Card flush testID="vendor-return-lines">
          {rows.map((row, i) => (
            <View
              key={row.key}
              style={{
                padding: tokens.space.md,
                gap: tokens.space.sm,
                borderBottomWidth: i === rows.length - 1 ? 0 : 1,
                borderBottomColor: tokens.color.borderDefault,
              }}
              testID={`vendor-return-line-${i}`}
            >
              <AppText>{row.lot?.name ?? row.line.name ?? t('common.unnamed')}</AppText>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: tokens.space.sm,
                }}
              >
                <AppText variant="secondary" color="textSecondary" style={{ flex: 1 }}>
                  {row.max > 0
                    ? t('returns.onHand', { count: count(row.max) })
                    : t('returns.noneOnHand')}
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
                    minusLabel={t('returns.oneLess', { name: row.line.name ?? '' })}
                    plusLabel={t('returns.oneMore', { name: row.line.name ?? '' })}
                    testID={`vendor-return-line-${i}-qty`}
                  />
                ) : null}
              </View>
            </View>
          ))}
        </Card>
        <AppText variant="heading" accessibilityRole="header">
          {t('returns.vendorPaysBack')}
        </AppText>
        <ChoiceChips
          choices={methods}
          value={method}
          onChange={setMethod}
          label={t('returns.vendorPaysBack')}
          testID="vendor-return-method"
        />
        <FormField
          label={t('returns.reason')}
          value={reason}
          onChangeText={setReason}
          maxLength={200}
          testID="vendor-return-reason"
        />
        <AppText variant="secondary" color="textSecondary">
          {t('returns.amountAfter')}
        </AppText>
      </View>
    </Screen>
  );
}
