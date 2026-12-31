/**
 * One past sale: who, when, how it was paid, its lines and the server's totals. "Share invoice"
 * (paid bills only) sends the invoice PDF through the share sheet in the phone's layout. "Return
 * items", a row under the totals, opens the customer return for this bill (when the shop allows
 * returns).
 *
 * Sale and purchase detail read the same way: the top bar says what it is ("Sale bill"), the
 * card on top says who and the bill number.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { View } from 'react-native';

import type { SaleLine } from '../../api/contracts';
import { useServices } from '../../app/services';
import { AppText, Card, ListCard, ListRow, Notice, PrimaryButton, Screen } from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { typeScale, useTheme } from '../../theme';
import { TotalRow } from '../sell/SellScreen';
import { useReturnFlags } from './HistoryScreen';
import { canShareInvoice, dateTimeIst, methodLabel, saleStatusLabel } from './salesView';
import { useSharePdf } from './useSharePdf';

export function SaleDetailScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { sale } = useRoute<RouteProp<RootParams, 'SaleDetail'>>().params;
  const { client } = useServices();
  const { tokens } = useTheme();
  const flags = useReturnFlags();
  const pdf = useSharePdf();
  const paid = canShareInvoice(sale);
  const canReturn = flags.customer && sale.status === 'COMPLETED';
  const failure = pdf.failure ? errorText(pdf.failure) : null;

  return (
    <Screen
      title={t('sale.title')}
      onBack={() => navigation.goBack()}
      backTestID="sale-back"
      scroll
      testID="sale"
      footer={
        paid ? (
          <PrimaryButton
            label={t('sale.share')}
            icon="share"
            loading={pdf.sharing}
            onPress={() =>
              void pdf.share(
                (p) => client.invoicePdf(sale.purchaseId, p),
                sale.invoiceNo ?? sale.purchaseId,
                'Invoice',
              )
            }
            testID="sale-share"
          />
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failure ? <Notice tone="danger" title={failure.title} testID="sale-error" /> : null}
        <Card testID="sale-head">
          <AppText variant="heading">{sale.customerName || t('history.walkIn')}</AppText>
          <AppText testID="sale-number">
            {t('history.fromBill', { number: sale.invoiceNo ?? t('history.noInvoiceNo') })}
          </AppText>
          <AppText variant="secondary" color="textSecondary" style={{ marginTop: tokens.space.xs }}>
            {dotJoin(
              dateTimeIst(sale.soldAt),
              methodLabel(sale.paymentMethod),
              saleStatusLabel(sale.status),
              sale.customerPhone,
            )}
          </AppText>
        </Card>
        <Card flush testID="sale-lines">
          {(sale.items ?? []).map((line, i, all) => (
            <SaleLineRow
              key={`${line.lineRef ?? line.sellableRef ?? i}-${i}`}
              line={line}
              last={i === all.length - 1}
            />
          ))}
        </Card>
        <Card testID="sale-totals">
          <TotalRow label={t('sell.subTotal')} value={rupees(sale.subTotal)} />
          <TotalRow label={t('sell.gst')} value={rupees(sale.taxTotal)} />
          {sale.discountTotal ? (
            <TotalRow label={t('sell.discount')} value={rupees(sale.discountTotal)} />
          ) : null}
          <TotalRow label={t('sell.total')} value={rupees(sale.grandTotal)} strong />
        </Card>
        {canReturn ? (
          <ListCard>
            <ListRow
              icon="returns"
              label={t('sale.returnItems')}
              line={t('sale.returnItemsLine')}
              onPress={() => navigation.navigate('CustomerReturn', { sale })}
              last
              testID="sale-return"
            />
          </ListCard>
        ) : null}
      </View>
    </Screen>
  );
}

export function SaleLineRow({ line, last }: { line: SaleLine; last: boolean }) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: tokens.space.md,
        paddingVertical: tokens.space.sm + tokens.space.xs,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: tokens.color.borderDefault,
      }}
    >
      <View style={{ flexDirection: 'row', gap: tokens.space.md }}>
        <AppText style={{ flex: 1 }}>{line.name}</AppText>
        <AppText align="right" style={{ fontFamily: typeScale.buttonPrimary.fontFamily }}>
          {rupees(line.totalAmount)}
        </AppText>
      </View>
      <AppText variant="secondary" color="textSecondary">
        {t('sale.lineQty', { count: count(line.quantity), price: rupees(line.priceToRetail) })}
      </AppText>
    </View>
  );
}
