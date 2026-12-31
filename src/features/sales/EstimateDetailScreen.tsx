/**
 * One sell estimate: its state, customer, lines and the server's totals, with the actions its state
 * allows (`estimateActions`):
 *
 * - Open: "Lock to share" (no more changes after it), More → Change items, Turn into a bill, Throw
 *   away. An empty one goes to adding items first.
 * - Locked: "Share estimate" (the PDF the web prints), More → Turn into a bill, Throw away.
 * - Converted: "Share estimate".
 *
 * Turn into a bill (`POST /estimates/{id}/convert`) makes a new open bill owned by this user and
 * opens it on the Sell tab, where it is paid like any other. It waits while Sell already has items
 * on its own bill, so that bill is never lost.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { useBill, useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  ConfirmSheet,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
  type IconName,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { TotalRow } from '../sell/SellScreen';
import { ActionSheet } from './ActionSheet';
import {
  estimateActions,
  estimateStateLabel,
  itemCountOf,
  sellTabBusy,
  type EstimateAction,
} from './estimateView';
import { SaleLineRow } from './SaleDetailScreen';
import { useSharePdf } from './useSharePdf';

const ACTION: Record<EstimateAction, { label: StringId; icon: IconName }> = {
  edit: { label: 'sellEstimates.edit', icon: 'edit' },
  lock: { label: 'sellEstimates.lock', icon: 'lock' },
  share: { label: 'sellEstimates.share', icon: 'share' },
  convert: { label: 'sellEstimates.convert', icon: 'sell' },
  discard: { label: 'sellEstimates.discard', icon: 'trash' },
};

type Asking = 'lock' | 'convert' | 'discard' | null;

export function EstimateDetailScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { id } = useRoute<RouteProp<RootParams, 'EstimateDetail'>>().params;
  const { client, store } = useServices();
  const shop = useShop();
  const { bill: sellBill, state: sellState } = useBill();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(() => client.sellEstimate(id), [client, id]);
  useFocusReload(reload);
  const pdf = useSharePdf();
  const [more, setMore] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inFlight = useRef(false);

  const estimate = state.data;
  const actions = estimate
    ? estimateActions({
        estimateState: estimate.estimateState,
        billingMode: estimate.billingMode,
        itemCount: itemCountOf(estimate),
      })
    : { primary: null, more: [] };
  const number = estimate?.estimateNo ?? t('sellEstimates.noNumber');

  async function run(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    setNotice(null);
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
        if (sellTabBusy(sellState.bill)) {
          setNotice(t('sellEstimates.sellBusy'));
          return;
        }
        setAsking('convert');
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
      });
    } else if (what === 'discard') {
      void run(async () => {
        await client.discardSellEstimate(id);
        navigation.goBack();
      });
    } else if (what === 'convert') {
      void run(async () => {
        const converted = await client.convertSellEstimate(id);
        // Sell's own bill is empty (checked above): drop it and open the converted bill there.
        if (sellState.bill) await sellBill.discard().catch(() => undefined);
        await store.saveOpenBill(shop.shopId, converted.salePurchaseId);
        await sellBill.restore();
        navigation.popTo('Main', { screen: 'Sell' });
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
      title={number}
      onBack={() => navigation.goBack()}
      backTestID="estimate-back"
      action={
        actions.more.length > 0
          ? {
              icon: 'moreActions',
              label: t('common.moreActions'),
              onPress: () => setMore(true),
              testID: 'estimate-more',
            }
          : undefined
      }
      scroll
      testID="estimate"
      footer={
        primary ? (
          <PrimaryButton
            label={t(ACTION[primary].label)}
            icon={ACTION[primary].icon}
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
        {notice ? <Notice tone="info" title={notice} testID="estimate-notice" /> : null}
        {!estimate && state.status === 'loading' ? (
          <SkeletonList rows={3} testID="estimate-loading" />
        ) : estimate ? (
          <>
            <Card testID="estimate-head">
              <AppText variant="heading">{estimateStateLabel(estimate.estimateState)}</AppText>
              <AppText variant="secondary" color="textSecondary">
                {[
                  estimate.customerName || t('sellEstimates.noCustomer'),
                  estimate.customerPhone,
                  estimate.billingMode === 'BASIC' ? t('sellEstimates.basic') : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </AppText>
              {estimate.estimateState === 'CONVERTED' ? (
                <AppText variant="secondary" color="textSecondary" testID="estimate-converted">
                  {t('sellEstimates.convertedLine')}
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
                  <TotalRow label={t('sell.total')} value={rupees(estimate.grandTotal)} strong />
                </Card>
              </>
            )}
          </>
        ) : null}
      </View>
      <ActionSheet
        visible={more}
        title={t('common.moreActions')}
        actions={actions.more.map((a) => ({
          key: a,
          label: t(ACTION[a].label),
          icon: ACTION[a].icon,
          onPress: () => start(a),
        }))}
        onClose={() => setMore(false)}
        testID="estimate-sheet"
      />
      <ConfirmSheet
        visible={asking !== null}
        question={
          asking === 'lock'
            ? t('sellEstimates.lockQuestion')
            : asking === 'convert'
            ? t('sellEstimates.convertQuestion')
            : t('sellEstimates.discardQuestion')
        }
        explanation={
          asking === 'lock'
            ? t('sellEstimates.lockExplanation')
            : asking === 'convert'
            ? t('sellEstimates.convertExplanation')
            : t('sellEstimates.discardExplanation')
        }
        confirmLabel={
          asking === 'lock'
            ? t('sellEstimates.lock')
            : asking === 'convert'
            ? t('sellEstimates.convert')
            : t('sellEstimates.discard')
        }
        cancelLabel={t('common.cancel')}
        onConfirm={confirm}
        onCancel={() => setAsking(null)}
        testID="estimate-confirm"
      />
    </Screen>
  );
}
