/**
 * One sell estimate: its state, customer, lines and the server's totals, with the actions its state
 * allows (`estimateActions`):
 *
 * - Open or Locked: the main button is "Turn into a GST bill". It checks the estimate first
 *   (`estimateBill.ts`); with nothing in the way the bill is made at once and Payment opens, so an
 *   estimate becomes a paid GST bill in two taps. When something stands in the way (estimate-only
 *   stock, not enough stock) the checklist screen opens with a fix for each item. There is no
 *   separate lock step: the server converts an open estimate as it is.
 * - Rows under the totals: Share estimate (an open one is locked first, since the server only
 *   prints a locked estimate), Change items, Throw away.
 * - Converted: "Share estimate".
 *
 * The top bar says "Estimate"; the card is headed by the estimate's number with its state as a
 * badge, then the customer, and one line saying what an estimate is next to a GST bill.
 *
 * The bill that was on the Sell tab is not lost: it stays open as a held bill.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  Chip,
  ConfirmSheet,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
  type ChipTone,
  type IconName,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { TotalRow } from '../sell/SellScreen';
import { loadBillCheck, makeBill } from './estimateBill';
import {
  estimateActions,
  estimateStateLabel,
  itemCountOf,
  type EstimateAction,
} from './estimateView';
import { useOpenForPayment } from './useOpenForPayment';
import { SaleLineRow } from './SaleDetailScreen';
import { useSharePdf } from './useSharePdf';

const ACTION: Record<EstimateAction, { label: StringId; icon: IconName }> = {
  edit: { label: 'sellEstimates.edit', icon: 'edit' },
  // Sharing an open estimate locks it first.
  lock: { label: 'sellEstimates.share', icon: 'share' },
  share: { label: 'sellEstimates.share', icon: 'share' },
  convert: { label: 'estimateBill.button', icon: 'sell' },
  discard: { label: 'sellEstimates.discard', icon: 'trash' },
};

type Asking = 'lock' | 'discard' | null;

const STATE_TONE: Record<string, ChipTone> = {
  OPEN: 'accent',
  LOCKED: 'warning',
  CONVERTED: 'success',
};

export function EstimateDetailScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { id } = useRoute<RouteProp<RootParams, 'EstimateDetail'>>().params;
  const { client } = useServices();
  const shop = useShop();
  const openForPayment = useOpenForPayment();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(() => client.sellEstimate(id), [client, id]);
  useFocusReload(reload);
  const pdf = useSharePdf();
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const inFlight = useRef(false);

  const estimate = state.data;
  const actions = estimate
    ? estimateActions({
        estimateState: estimate.estimateState,
        itemCount: itemCountOf(estimate),
      })
    : { primary: null, more: [] };
  const number = estimate?.estimateNo ?? t('sellEstimates.noNumber');

  async function run(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await work();
    } catch (error) {
      setFailure(error);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function start(action: EstimateAction) {
    switch (action) {
      case 'edit':
        navigation.navigate('EstimateEdit', { id });
        return;
      case 'share':
        void pdf.share((p) => client.invoicePdf(id, p), number, 'Estimate');
        return;
      case 'convert':
        // Check first: with nothing in the way the bill is made now and Payment opens; else the
        // checklist screen shows what needs a decision.
        void run(async () => {
          const { estimate: fresh, check } = await loadBillCheck(client, id);
          if (!check.clear) {
            navigation.navigate('EstimateBill', { id });
            return;
          }
          const saleId = await makeBill(client, fresh, check, {}, shop.verticalId);
          await openForPayment(saleId);
        });
        return;
      default:
        setAsking(action);
    }
  }

  function confirm() {
    const what = asking;
    setAsking(null);
    if (what === 'lock') {
      void run(async () => {
        await client.lockSellEstimate(id);
        reload();
        // Locked so it can be shared: go straight on to the PDF.
        void pdf.share((p) => client.invoicePdf(id, p), number, 'Estimate');
      });
    } else if (what === 'discard') {
      void run(async () => {
        await client.discardSellEstimate(id);
        navigation.goBack();
      });
    }
  }

  const failureText = failure
    ? errorText(failure)
    : pdf.failure
    ? errorText(pdf.failure)
    : state.status === 'failed'
    ? errorText(state.error)
    : null;
  const primary = actions.primary;

  return (
    <Screen
      title={t('sellEstimates.detailTitle')}
      onBack={() => navigation.goBack()}
      backTestID="estimate-back"
      scroll
      testID="estimate"
      footer={
        primary ? (
          <PrimaryButton
            label={primary === 'edit' ? t('estimateBill.addItems') : t(ACTION[primary].label)}
            icon={primary === 'edit' ? 'plus' : ACTION[primary].icon}
            loading={busy || pdf.sharing}
            onPress={() => start(primary)}
            testID="estimate-primary"
          />
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            action={
              state.status === 'failed' && !failure
                ? { label: t('common.retry'), icon: 'refresh', onPress: reload }
                : undefined
            }
            testID="estimate-error"
          />
        ) : null}
        {!estimate && state.status === 'loading' ? (
          <SkeletonList rows={3} testID="estimate-loading" />
        ) : estimate ? (
          <>
            <Card testID="estimate-head">
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: tokens.space.sm,
                }}
              >
                <AppText variant="heading" testID="estimate-number">
                  {number}
                </AppText>
                <Chip
                  label={estimateStateLabel(estimate.estimateState)}
                  tone={STATE_TONE[estimate.estimateState ?? ''] ?? 'neutral'}
                  testID="estimate-state"
                />
              </View>
              <AppText color="textSecondary" style={{ marginTop: tokens.space.xs }}>
                {dotJoin(
                  estimate.customerName || t('sellEstimates.noCustomer'),
                  estimate.customerPhone,
                  estimate.billingMode === 'BASIC' ? t('sellEstimates.basic') : null,
                )}
              </AppText>
              {estimate.estimateState === 'CONVERTED' ? (
                <AppText variant="secondary" color="textSecondary" testID="estimate-converted">
                  {t('sellEstimates.convertedLine')}
                </AppText>
              ) : estimate.estimateState === 'OPEN' || estimate.estimateState === 'LOCKED' ? (
                <AppText
                  variant="secondary"
                  color="textSecondary"
                  style={{ marginTop: tokens.space.sm }}
                  testID="estimate-what"
                >
                  {t('estimateBill.what')}
                </AppText>
              ) : null}
            </Card>
            {itemCountOf(estimate) === 0 ? (
              <AppText color="textSecondary">{t('sellEstimates.empty')}</AppText>
            ) : (
              <>
                <Card flush testID="estimate-lines">
                  {estimate.items.map((line, i) => (
                    <SaleLineRow
                      key={`${line.sellableRef ?? line.inventoryId ?? i}-${i}`}
                      line={line}
                      last={i === estimate.items.length - 1}
                    />
                  ))}
                </Card>
                <Card testID="estimate-totals">
                  <TotalRow label={t('sell.subTotal')} value={rupees(estimate.subTotal)} />
                  <TotalRow label={t('sell.gst')} value={rupees(estimate.taxTotal)} />
                  {estimate.discountTotal ? (
                    <TotalRow label={t('sell.discount')} value={rupees(estimate.discountTotal)} />
                  ) : null}
                  {estimate.deliveryCharge ? (
                    <TotalRow
                      label={t('sell.deliveryCharge')}
                      value={rupees(estimate.deliveryCharge)}
                    />
                  ) : null}
                  {estimate.otherCharges ? (
                    <TotalRow
                      label={t('sell.otherCharges')}
                      value={rupees(estimate.otherCharges)}
                    />
                  ) : null}
                  <TotalRow label={t('sell.total')} value={rupees(estimate.grandTotal)} strong />
                </Card>
              </>
            )}
            {actions.more.length > 0 ? (
              <ListCard testID="estimate-actions">
                {actions.more.map((a, i) => (
                  <ListRow
                    key={a}
                    icon={ACTION[a].icon}
                    label={t(ACTION[a].label)}
                    line={a === 'lock' ? t('estimateBill.shareOpenLine') : undefined}
                    onPress={() => start(a)}
                    disabled={busy}
                    last={i === actions.more.length - 1}
                    testID={`estimate-${a}`}
                  />
                ))}
              </ListCard>
            ) : null}
          </>
        ) : null}
      </View>
      <ConfirmSheet
        visible={asking !== null}
        question={
          asking === 'lock' ? t('sellEstimates.lockQuestion') : t('sellEstimates.discardQuestion')
        }
        explanation={
          asking === 'lock'
            ? t('sellEstimates.lockExplanation')
            : t('sellEstimates.discardExplanation')
        }
        confirmLabel={asking === 'lock' ? t('sellEstimates.lock') : t('sellEstimates.discard')}
        cancelLabel={t('common.cancel')}
        onConfirm={confirm}
        onCancel={() => setAsking(null)}
        testID="estimate-confirm"
      />
    </Screen>
  );
}
