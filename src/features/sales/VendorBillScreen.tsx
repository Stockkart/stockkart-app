/**
 * One purchase bill (vendor bill): vendor, number, date, total, payment and its lines (name,
 * count, cost). "Return to vendor" (when the shop allows supplier returns and the bill names its
 * batches) opens the return; "Count this bill", a row under the totals, opens Stock corrections
 * with the bill's batches on the count list (the web's "by invoice" source). The top bar says
 * "Purchase bill"; the card on top says the vendor and the bill number, as a sale does.
 *
 * The batches come from `client.lotsByIds`, tagged with the batch id each was asked by (the
 * by-ids answer has no batch id of its own and skips ids it cannot find).
 *
 * Parity: the totals show the bill's charges, discount and round off; "Correct this bill" opens
 * the header correction (the web's Amend); "Pay this vendor" opens the vendor, where a payment is
 * recorded (the server keeps what is owed per vendor, not per bill, as the web does).
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { View } from 'react-native';

import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { shortDate } from '../products/productView';
import { TotalRow } from '../sell/SellScreen';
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
  const { state, reload } = useLoad(async () => {
    const bill = await client.vendorBill(id);
    const lots = await client.lotsByIds(billLotIds(bill));
    return { bill, lots };
  }, [client, id]);
  // Back from a correction: the bill is read again.
  useFocusReload(reload);

  const bill = state.data?.bill ?? null;
  const lots = state.data?.lots ?? [];
  const head = bill ?? summary ?? null;
  const returnable = bill ? vendorReturnRows(bill, lots).filter((r) => r.max > 0) : [];
  const countable = bill ? countBillOf(bill, lots) : null;
  const canCount =
    shopData.state.status === 'ready' &&
    shopData.state.data.access.stockCorrection?.canCreate !== false;
  const showCount = countable !== null && countable.items.length > 0 && canCount;
  const failure = state.status === 'failed' ? errorText(state.error) : null;

  return (
    <Screen
      title={t('vendorBill.title')}
      onBack={() => navigation.goBack()}
      backTestID="vendor-bill-back"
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
            <AppText variant="heading">{head.vendorName || t('history.noVendor')}</AppText>
            <AppText testID="vendor-bill-number">
              {head.synthetic || !head.invoiceNo
                ? t('history.autoBill')
                : t('history.fromBill', { number: head.invoiceNo })}
            </AppText>
            <AppText
              variant="secondary"
              color="textSecondary"
              style={{ marginTop: tokens.space.xs }}
            >
              {dotJoin(
                shortDate(head.invoiceDate ?? head.createdAt ?? ''),
                methodLabel(head.paymentMethod),
                head.paidAmount != null
                  ? t('vendorBill.paid', { amount: rupees(head.paidAmount) })
                  : null,
              )}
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
                <ListRow
                  key={`${line.lineIndex}-${i}`}
                  label={line.name ?? t('common.unnamed')}
                  line={
                    line.costPrice != null
                      ? t('sale.lineQty', {
                          count: count(line.count),
                          price: rupees(line.costPrice),
                        })
                      : t('vendorBill.lineCount', { count: count(line.count) })
                  }
                  last={i === bill.lines.length - 1}
                  testID={`vendor-bill-line-${i}`}
                />
              ))}
            </Card>
            <Card testID="vendor-bill-totals">
              <TotalRow label={t('sell.subTotal')} value={rupees(bill.lineSubTotal)} />
              <TotalRow label={t('sell.gst')} value={rupees(bill.taxTotal)} />
              {(Number(bill.shippingCharge) || 0) + (Number(bill.otherCharges) || 0) > 0 ? (
                <TotalRow
                  label={t('vendorBill.charges')}
                  value={rupees(
                    (Number(bill.shippingCharge) || 0) + (Number(bill.otherCharges) || 0),
                  )}
                />
              ) : null}
              {bill.overallDiscount ? (
                <TotalRow label={t('vendorBill.discount')} value={rupees(bill.overallDiscount)} />
              ) : null}
              {bill.roundOff ? (
                <TotalRow label={t('vendorBill.roundOff')} value={rupees(bill.roundOff)} />
              ) : null}
              <TotalRow label={t('sell.total')} value={rupees(bill.invoiceTotal)} strong />
              {bill.amendedAt && bill.amendmentReason ? (
                <AppText variant="secondary" color="textSecondary" testID="vendor-bill-amended">
                  {t('amend.lastChange', {
                    date: shortDate(bill.amendedAt),
                    reason: bill.amendmentReason,
                  })}
                </AppText>
              ) : null}
            </Card>
            <ListCard testID="vendor-bill-actions">
              <ListRow
                icon="edit"
                label={t('amend.row')}
                line={t('amend.rowLine')}
                onPress={() => navigation.navigate('VendorBillAmend', { bill })}
                last={!bill.vendorId}
                testID="vendor-bill-amend"
              />
              {bill.vendorId ? (
                <ListRow
                  icon="payment"
                  label={t('vendorBill.payVendor')}
                  line={t('vendorBill.payVendorLine')}
                  onPress={() =>
                    navigation.navigate('VendorDetail', {
                      vendorId: bill.vendorId ?? '',
                      ...(bill.vendorName ? { name: bill.vendorName } : {}),
                    })
                  }
                  last
                  testID="vendor-bill-pay"
                />
              ) : null}
            </ListCard>
            {showCount && countable ? (
              <ListCard>
                <ListRow
                  icon="count"
                  label={t('vendorBill.count')}
                  line={t('vendorBill.countLine')}
                  onPress={() => navigation.navigate('StockCorrections', { bill: countable })}
                  last
                  testID="vendor-bill-count"
                />
              </ListCard>
            ) : null}
          </>
        ) : null}
      </View>
    </Screen>
  );
}
