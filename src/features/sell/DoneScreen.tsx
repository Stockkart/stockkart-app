/**
 * The bill is paid: its invoice number and total, "Share invoice" (the invoice PDF through the
 * share sheet: WhatsApp, e-mail, a printer app) and "New bill". Back also starts a new bill.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';

import { useBill, useServices } from '../../app/services';
import {
  AppText,
  Card,
  Icon,
  Notice,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { isUnauthorizedDownload } from '../../lib/invoiceFiles';
import { rupees } from '../../lib/money';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';

const DONE_ICON = 56;

/** How the bill was paid, in words. */
export function paidWith(method: string | null | undefined): string {
  switch (method) {
    case 'ONLINE':
      return t('done.paidUpi');
    case 'CREDIT':
      return t('done.paidCredit');
    default:
      return t('done.paidCash');
  }
}

export function DoneScreen() {
  const { client, invoices, session } = useServices();
  const { bill, state } = useBill();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [sharing, setSharing] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const paid = state.paid;

  function finish() {
    bill.startNew();
    navigation.popTo('Main', { screen: 'Sell' });
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      finish();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function share() {
    if (!paid) return;
    setSharing(true);
    setFailure(null);
    try {
      await invoices.share(client.invoicePdf(paid.purchaseId), paid.invoiceNo ?? paid.purchaseId);
    } catch (error) {
      if (isUnauthorizedDownload(error)) session.sessionEnded();
      else setFailure(error);
    } finally {
      setSharing(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;

  return (
    <Screen
      title={t('done.title')}
      onBack={finish}
      backTestID="done-back"
      testID="done"
      footer={
        <View style={{ gap: tokens.space.sm }}>
          <PrimaryButton
            label={t('done.share')}
            icon="share"
            onPress={() => void share()}
            loading={sharing}
            disabled={!paid}
            testID="done-share"
          />
          <SecondaryButton
            label={t('done.newBill')}
            icon="plus"
            onPress={finish}
            testID="done-new"
          />
        </View>
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <Card testID="done-card">
          <View style={{ alignItems: 'center', gap: tokens.space.sm }}>
            <Icon name="check" size={DONE_ICON} color="success" />
            <AppText variant="title" align="center">
              {rupees(paid?.grandTotal)}
            </AppText>
            <AppText color="textSecondary" align="center" testID="done-method">
              {paidWith(paid?.paymentMethod)}
            </AppText>
            {paid?.invoiceNo ? (
              <AppText color="textSecondary" align="center" testID="done-invoice">
                {t('done.invoice', { number: paid.invoiceNo })}
              </AppText>
            ) : null}
            {paid?.customerName ? (
              <AppText color="textSecondary" align="center">
                {paid.customerName}
              </AppText>
            ) : null}
          </View>
        </Card>
        {failureText ? (
          <Notice tone="danger" title={failureText.title} testID="done-error" />
        ) : null}
      </View>
    </Screen>
  );
}
