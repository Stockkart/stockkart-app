/**
 * Past payments and receipts (from My Plan): the add-ons the shop has, then every plan payment,
 * newest first, with what was bought, the day, how it was paid and the server's amount. A payment
 * with a receipt shares the receipt PDF through the share sheet. Paying itself stays in the
 * browser. Needs the plan module, like My Plan's buttons; a cashier is told to ask the owner.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';

import { useServices, useShop } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  RefreshScroll,
  Screen,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { addOnRows, paymentRows, type PaymentRow } from './paymentsView';
import { canManagePlan } from './planView';

export function PlanPaymentsScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client, invoices } = useServices();
  const shop = useShop();
  const shopData = useShopData();
  const access = shopData.state.status === 'ready' ? shopData.state.data.access : null;
  const manage = canManagePlan(access, shop.role);
  const payments = useLoad(
    () => (manage ? client.planPayments() : Promise.resolve([])),
    [client, manage, shop.shopId],
  );
  const addOns = useLoad(
    () => (manage ? client.shopAddOns().catch(() => []) : Promise.resolve([])),
    [client, manage, shop.shopId],
  );
  const [sharing, setSharing] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);

  async function shareReceipt(row: PaymentRow) {
    if (sharing || !row.receiptOrderId) return;
    setSharing(row.id);
    setFailure(null);
    try {
      await invoices.sharePdf(client.planReceiptPdf(row.receiptOrderId), row.receiptName);
    } catch (error) {
      setFailure(error);
    } finally {
      setSharing(null);
    }
  }

  const rows = payments.state.data ? paymentRows(payments.state.data) : null;
  const owned = addOnRows(addOns.state.data ?? []);
  const failureText = failure
    ? errorText(failure)
    : payments.state.status === 'failed'
    ? errorText(payments.state.error)
    : null;

  return (
    <Screen
      title={t('planPayments.title')}
      onBack={() => navigation.goBack()}
      backTestID="plan-payments-back"
      testID="plan-payments"
    >
      <RefreshScroll
        refreshing={payments.refreshing}
        onRefresh={() => {
          payments.reload();
          addOns.reload();
        }}
        testID="plan-payments-scroll"
      >
        {!manage ? (
          <Notice tone="info" title={t('plan.askOwner')} testID="plan-payments-ask-owner" />
        ) : (
          <>
            {failureText ? (
              <Notice
                tone="danger"
                title={failureText.title}
                line={failureText.line}
                action={
                  payments.state.status === 'failed'
                    ? { label: t('common.retry'), icon: 'refresh', onPress: payments.reload }
                    : undefined
                }
                testID="plan-payments-error"
              />
            ) : null}
            {owned.length > 0 ? (
              <>
                <AppText variant="heading" accessibilityRole="header">
                  {t('planPayments.addOns')}
                </AppText>
                <ListCard testID="plan-payments-addons">
                  {owned.map((row, i) => (
                    <ListRow
                      key={row.id}
                      icon="plus"
                      label={row.title}
                      line={row.line}
                      last={i === owned.length - 1}
                      testID={`plan-addon-${i}`}
                    />
                  ))}
                </ListCard>
              </>
            ) : null}
            <AppText variant="heading" accessibilityRole="header">
              {t('planPayments.payments')}
            </AppText>
            {!rows ? (
              payments.state.status === 'failed' ? null : (
                <SkeletonList rows={3} testID="plan-payments-loading" />
              )
            ) : rows.length === 0 ? (
              <EmptyState
                icon="receipt"
                sentence={t('planPayments.none')}
                testID="plan-payments-none"
              />
            ) : (
              <ListCard testID="plan-payments-list">
                {rows.map((row, i) => (
                  <ListRow
                    key={row.id}
                    label={row.title}
                    line={row.line}
                    amount={row.amount}
                    onPress={row.receiptOrderId ? () => void shareReceipt(row) : undefined}
                    loading={sharing === row.id}
                    last={i === rows.length - 1}
                    testID={`plan-payment-${i}`}
                  />
                ))}
              </ListCard>
            )}
            {rows && rows.some((r) => r.receiptOrderId) ? (
              <AppText variant="secondary" color="textSecondary">
                {t('planPayments.receiptHint')}
              </AppText>
            ) : null}
          </>
        )}
      </RefreshScroll>
    </Screen>
  );
}
