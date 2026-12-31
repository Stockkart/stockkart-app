/**
 * A return is recorded: the server's amount and its credit note (customer) or debit note
 * (supplier) number, "Share credit note / debit note" through the share sheet, and Done.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { View } from 'react-native';

import { useServices } from '../../app/services';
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
import { rupees } from '../../lib/money';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { useSharePdf } from './useSharePdf';

const DONE_ICON = 56;

export function ReturnDoneScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { kind, id, number, amount } = useRoute<RouteProp<RootParams, 'ReturnDone'>>().params;
  const { client } = useServices();
  const { tokens } = useTheme();
  const pdf = useSharePdf();
  const customer = kind === 'customer';
  const failure = pdf.failure ? errorText(pdf.failure) : null;

  return (
    <Screen
      title={t('returns.doneTitle')}
      onBack={() => navigation.goBack()}
      backTestID="return-done-back"
      testID="return-done"
      footer={
        <View style={{ gap: tokens.space.sm }}>
          <PrimaryButton
            label={customer ? t('history.shareCreditNote') : t('history.shareDebitNote')}
            icon="share"
            loading={pdf.sharing}
            onPress={() =>
              void pdf.share(
                (p) => (customer ? client.creditNotePdf(id, p) : client.debitNotePdf(id, p)),
                number ?? id,
                customer ? 'CreditNote' : 'DebitNote',
              )
            }
            testID="return-done-share"
          />
          <SecondaryButton
            label={t('common.done')}
            icon="check"
            onPress={() => navigation.goBack()}
            testID="return-done-close"
          />
        </View>
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <Card testID="return-done-card">
          <View style={{ alignItems: 'center', gap: tokens.space.sm }}>
            <Icon name="check" size={DONE_ICON} color="success" />
            <AppText variant="title" align="center" testID="return-done-amount">
              {rupees(amount)}
            </AppText>
            <AppText color="textSecondary" align="center">
              {customer ? t('returns.paidBackCustomer') : t('returns.paidBackSupplier')}
            </AppText>
            {number ? (
              <AppText color="textSecondary" align="center" testID="return-done-number">
                {customer
                  ? t('returns.creditNoteNo', { number })
                  : t('returns.debitNoteNo', { number })}
              </AppText>
            ) : null}
          </View>
        </Card>
        {failure ? <Notice tone="danger" title={failure.title} testID="return-done-error" /> : null}
      </View>
    </Screen>
  );
}
