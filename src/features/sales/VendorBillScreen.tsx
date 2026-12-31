/**
 * One purchase bill (vendor bill): vendor, number, date, total, payment and its lines (name,
 * count, cost). "Return to vendor" (when the shop allows supplier returns and the bill names its
 * batches) opens the return; More → Count this bill opens Stock corrections with the bill's
 * batches on the count list (the web's "by invoice" source).
 *
 * The batches come from `client.lotsByIds`, tagged with the batch id each was asked by (the
 * by-ids answer has no batch id of its own and skips ids it cannot find).
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import { AppText, Card, Notice, PrimaryButton, Screen, SkeletonList } from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { shortDate } from '../products/productView';
import { TotalRow } from '../sell/SellScreen';
import { ActionSheet, type SheetAction } from './ActionSheet';
import { countBillOf } from './countBill';
import { useReturnFlags } from './HistoryScreen';
import { billLotIds, vendorReturnRows } from './returnsView';
import { methodLabel } from './salesView';

export function VendorBillScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { id, summary } = useRoute<RouteProp<RootParams, 'VendorBill'>>().params;
  const { client } = useServices();
  const shopData = useShopData();
  const { tokens } = useTheme();
  const flags = useReturnFlags();
  const [more, setMore] = useState(false);
  const { state, reload } = useLoad(async () => {
    const bill = await client.vendorBill(id);
    const lots = await client.lotsByIds(billLotIds(bill));
    return { bill, lots };
  }, [client, id]);

  const bill = state.data?.bill ?? null;
  const lots = state.data?.lots ?? [];
  const head = bill ?? summary ?? null;
  const returnable = bill ? vendorReturnRows(bill, lots).filter((r) => r.max > 0) : [];
  const countable = bill ? countBillOf(bill, lots) : null;
  const canCount =
    shopData.state.status === 'ready' &&
    shopData.state.data.access.stockCorrection?.canCreate !== false;
  const actions: SheetAction[] =
    countable && countable.items.length > 0 && canCount
      ? [
          {
            key: 'count',
            icon: 'count',
            label: t('vendorBill.count'),
            line: t('vendorBill.countLine'),
            onPress: () => navigation.navigate('StockCorrections', { bill: countable }),
          },
        ]
      : [];
  const failure = state.status === 'failed' ? errorText(state.error) : null;

  return (
    <Screen
      title={head?.vendorName || t('history.noVendor')}
      onBack={() => navigation.goBack()}
      backTestID="vendor-bill-back"
      action={
        actions.length > 0
          ? {
              icon: 'moreActions',
              label: t('common.moreActions'),
              onPress: () => setMore(true),
              testID: 'vendor-bill-more',
            }
          : undefined
      }
      scroll
      testID="vendor-bill"
      footer={
        flags.vendor && bill && returnable.length > 0 ? (
          <PrimaryButton
            label={t('vendorBill.return')}
            icon="returns"
            onPress={() => navigation.navigate('VendorReturn', { bill, lots })}
            testID="vendor-bill-return"
          />
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failure ? (
          <Notice
            tone="danger"
            title={failure.title}
            line={failure.line}
            action={{ label: t('common.retry'), icon: 'refresh', onPress: reload }}
            testID="vendor-bill-error"
          />
        ) : null}
        {head ? (
          <Card testID="vendor-bill-head">
            <AppText variant="heading">
              {head.synthetic ? t('history.autoBill') : head.invoiceNo ?? ''}
            </AppText>
            <AppText variant="secondary" color="textSecondary">
              {[
                shortDate(head.invoiceDate ?? head.createdAt ?? ''),
                methodLabel(head.paymentMethod),
                head.paidAmount != null
                  ? t('vendorBill.paid', { amount: rupees(head.paidAmount) })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
          </Card>
        ) : null}
        {state.status === 'loading' && !bill ? (
          <SkeletonList rows={3} testID="vendor-bill-loading" />
        ) : bill ? (
          <>
            {billLotIds(bill).length === 0 ? (
              <Notice tone="info" title={t('vendorBill.noLots')} testID="vendor-bill-no-lots" />
            ) : null}
            <Card flush testID="vendor-bill-lines">
              {bill.lines.map((line, i) => (
                <View
                  key={`${line.lineIndex}-${i}`}
                  style={{
                    padding: tokens.space.md,
                    borderBottomWidth: i === bill.lines.length - 1 ? 0 : 1,
                    borderBottomColor: tokens.color.borderDefault,
                  }}
                >
                  <AppText>{line.name ?? t('common.unnamed')}</AppText>
                  <AppText variant="secondary" color="textSecondary">
                    {[
                      t('vendorBill.lineCount', { count: count(line.count) }),
                      line.costPrice != null
                        ? t('vendorBill.lineCost', { price: rupees(line.costPrice) })
                        : null,
                      line.barcode,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </AppText>
                </View>
              ))}
            </Card>
            <Card testID="vendor-bill-totals">
              <TotalRow label={t('sell.subTotal')} value={rupees(bill.lineSubTotal)} />
              <TotalRow label={t('sell.gst')} value={rupees(bill.taxTotal)} />
              <TotalRow label={t('sell.total')} value={rupees(bill.invoiceTotal)} strong />
            </Card>
          </>
        ) : null}
      </View>
      <ActionSheet
        visible={more}
        title={t('common.moreActions')}
        actions={actions}
        onClose={() => setMore(false)}
        testID="vendor-bill-sheet"
      />
    </Screen>
  );
}
