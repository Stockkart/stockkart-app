/**
 * One past sale: who, when, how it was paid, its lines and the server's totals. "Share invoice"
 * (paid bills only) sends the invoice PDF through the share sheet in the phone's layout. More →
 * Return items opens the customer return for this bill (when the shop allows returns).
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { SaleLine } from '../../api/contracts';
import { useServices } from '../../app/services';
import { AppText, Card, Notice, PrimaryButton, Screen } from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { TotalRow } from '../sell/SellScreen';
import { ActionSheet, type SheetAction } from './ActionSheet';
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
  const [more, setMore] = useState(false);
  const paid = canShareInvoice(sale);
  const actions: SheetAction[] =
    flags.customer && sale.status === 'COMPLETED'
      ? [
          {
            key: 'return',
            icon: 'returns',
            label: t('sale.returnItems'),
            line: t('sale.returnItemsLine'),
            onPress: () => navigation.navigate('CustomerReturn', { sale }),
          },
        ]
      : [];
  const failure = pdf.failure ? errorText(pdf.failure) : null;

  return (
    <Screen
      title={sale.invoiceNo ?? t('history.noInvoiceNo')}
      onBack={() => navigation.goBack()}
      backTestID="sale-back"
      action={
        actions.length > 0
          ? {
              icon: 'moreActions',
              label: t('common.moreActions'),
              onPress: () => setMore(true),
              testID: 'sale-more',
            }
          : undefined
      }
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
          <AppText variant="secondary" color="textSecondary">
            {[
              sale.customerPhone,
              dateTimeIst(sale.soldAt),
              methodLabel(sale.paymentMethod),
              saleStatusLabel(sale.status),
            ]
              .filter(Boolean)
              .join(' · ')}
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
      </View>
      <ActionSheet
        visible={more}
        title={t('common.moreActions')}
        actions={actions}
        onClose={() => setMore(false)}
        testID="sale-sheet"
      />
    </Screen>
  );
}

export function SaleLineRow({ line, last }: { line: SaleLine; last: boolean }) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        padding: tokens.space.md,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: tokens.color.borderDefault,
      }}
    >
      <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
        <AppText style={{ flex: 1 }}>{line.name}</AppText>
        <AppText>{rupees(line.totalAmount)}</AppText>
      </View>
      <AppText variant="secondary" color="textSecondary">
        {t('sale.lineQty', { count: count(line.quantity), price: rupees(line.priceToRetail) })}
      </AppText>
    </View>
  );
}
