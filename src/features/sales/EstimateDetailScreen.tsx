/**
 * One sell estimate: its state, customer, lines and the server's totals, with the actions its state
 * allows (`estimateActions`):
 *
 * - Open: "Lock and share" (no more changes after it; the PDF opens once it is locked), and as
 *   rows under the totals: Change items, Turn into a bill, Throw away. An empty one goes to adding
 *   items first.
 * - Locked: "Share estimate" (the PDF the web prints); rows: Turn into a bill, Throw away.
 * - Converted: "Share estimate".
 *
 * The top bar says "Estimate"; the card is headed by the estimate's number with its state as a
 * badge, then the customer. Nothing hides behind a "More" button.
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

const STATE_TONE: Record<string, ChipTone> = {
  OPEN: 'accent',
  LOCKED: 'warning',
  CONVERTED: 'success',
};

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
        // Locked so it can be shared: go straight on to the PDF.
        void pdf.share((p) => client.invoicePdf(id, p), number, 'Estimate');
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
      title={t('sellEstimates.detailTitle')}
      onBack={() => navigation.goBack()}
      backTestID="estimate-back"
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
            {actions.more.length > 0 ? (
              <ListCard testID="estimate-actions">
                {actions.more.map((a, i) => (
                  <ListRow
                    key={a}
                    icon={ACTION[a].icon}
                    label={t(ACTION[a].label)}
                    line={a === 'convert' ? t('sellEstimates.convertLine') : undefined}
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
