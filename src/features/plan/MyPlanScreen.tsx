/**
 * My Plan (the web's My Plan and Plan payment pages): the current plan and its state, this
 * month's usage, what the plan includes (pushed screen), and the plan cards with the server's
 * action for each (`/plans/shop/status`, `/plans`, `/plans/shop/entitlements`, all allowed while
 * the plan is expired).
 *
 * Paying opens the web's payment page in the phone's browser (decision D19): the web does the
 * quote, vouchers, terms, Razorpay and receipt. The app never calls checkout (an order opened
 * here could only be paid by Razorpay's page script). When the app comes back to the front, the
 * plan is read again; the server grants a paid order through Razorpay's webhook, so it is right
 * even when the browser was closed early.
 *
 * Plan buttons and the More sheet need `modules.paymentPlan` (the web hides the plan pages
 * without it); anyone else reads the plan and is told to ask the owner.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';

import type { AddOnOption, PlanCard, ShopEntitlements, ShopPlanStatus } from '../../api/contracts';
import { useServices, useSession, useShop } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  BottomSheet,
  Card,
  Chip,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  RefreshScroll,
  Screen,
  SecondaryButton,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { webLink } from '../featureMap';
import {
  addOnPaymentPath,
  canManagePlan,
  currentPlan,
  planCards,
  planChangeText,
  planPaymentPath,
  usageRows,
  type PlanCardView,
} from './planView';

interface PlanData {
  status: ShopPlanStatus;
  plans: PlanCard[];
  entitlements: ShopEntitlements | null;
}

export function MyPlanScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client, openUrl, webUrl } = useServices();
  const session = useSession();
  const shop = useShop();
  const shopData = useShopData();
  const { tokens } = useTheme();
  const access = shopData.state.status === 'ready' ? shopData.state.data.access : null;
  const manage = canManagePlan(access, shop.role);

  const { state, refreshing, reload } = useLoad<PlanData>(async () => {
    const [status, plans, entitlements] = await Promise.all([
      client.planStatus(),
      client.plans(),
      client.entitlements().catch(() => null),
    ]);
    return { status, plans, entitlements };
  }, [client, shop.shopId]);

  // Back from the browser: read the plan again and say so when it changed.
  const before = useRef<ShopPlanStatus | null>(null);
  const [changed, setChanged] = useState<string | null>(null);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') reload();
    });
    return () => subscription.remove();
  }, [reload]);
  useFocusReload(reload);
  useEffect(() => {
    if (state.status !== 'ready') return;
    const text = planChangeText(before.current, state.data.status);
    if (text) setChanged(text);
    before.current = state.data.status;
  }, [state]);

  const [paying, setPaying] = useState<PlanCardView | null>(null);
  const [more, setMore] = useState(false);
  const [addOns, setAddOns] = useState(false);

  const data = state.data;
  const plan = data ? currentPlan(data.status) : null;
  const usage = data ? usageRows(data.status, data.entitlements) : [];
  const cards = data ? planCards(data.plans, data.status) : [];
  const failure = state.status === 'failed' ? errorText(state.error) : null;
  const email = (session.phase === 'ready' ? session.user.email : '') ?? '';

  return (
    <Screen
      title={t('plan.title')}
      onBack={() => navigation.goBack()}
      backTestID="plan-back"
      testID="plan"
      action={
        manage && data
          ? {
              icon: 'more',
              label: t('plan.more'),
              onPress: () => setMore(true),
              testID: 'plan-more',
            }
          : undefined
      }
    >
      <RefreshScroll refreshing={refreshing} onRefresh={reload} testID="plan-list">
        {changed ? <Notice tone="success" title={changed} testID="plan-changed" /> : null}
        {failure ? (
          <Notice
            tone="danger"
            title={failure.title}
            action={
              failure.retry
                ? { label: t('common.retry'), icon: 'refresh', onPress: reload }
                : undefined
            }
            testID="plan-error"
          />
        ) : null}
        {!data || !plan ? (
          failure ? null : (
            <SkeletonList rows={4} testID="plan-loading" />
          )
        ) : (
          <>
            {plan.ended ? (
              <Notice
                tone="danger"
                title={manage ? t('plan.endedChoose') : t('plan.endedAskOwner')}
                testID="plan-ended"
              />
            ) : null}
            <Card testID="plan-current">
              <AppText variant="secondary" color="textSecondary">
                {t('plan.currentPlan')}
              </AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
                <AppText variant="heading" style={{ flex: 1 }} testID="plan-name">
                  {plan.name}
                </AppText>
                <Chip
                  label={plan.stateLabel}
                  tone={plan.ended ? 'danger' : plan.state === 'trial' ? 'warning' : 'success'}
                  testID="plan-state"
                />
              </View>
              {plan.dateLine ? (
                <AppText variant="secondary" color="textSecondary" testID="plan-date">
                  {plan.dateLine}
                </AppText>
              ) : null}
            </Card>

            <AppText variant="heading" accessibilityRole="header">
              {t('plan.thisMonth')}
            </AppText>
            <ListCard>
              {usage.map((row, i) => (
                <ListRow
                  key={row.key}
                  label={row.label}
                  line={row.reached ? t('plan.limitReached') : undefined}
                  lineTone={row.reached ? 'danger' : 'secondary'}
                  trailing={<AppText>{row.value}</AppText>}
                  last={i === usage.length - 1}
                  testID={`plan-usage-${row.key}`}
                />
              ))}
            </ListCard>

            {data.entitlements ? (
              <ListCard>
                <ListRow
                  icon="approved"
                  label={t('plan.whatYouGet')}
                  onPress={() => navigation.navigate('PlanFeatures')}
                  last
                  testID="plan-features"
                />
              </ListCard>
            ) : null}

            <AppText variant="heading" accessibilityRole="header">
              {t('plan.plans')}
            </AppText>
            {!manage ? (
              <Notice tone="info" title={t('plan.askOwner')} testID="plan-ask-owner" />
            ) : null}
            {cards.map((card) => (
              <Card key={card.planId} testID={`plan-card-${card.planId}`}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
                  <AppText variant="heading" style={{ flex: 1 }}>
                    {card.name}
                  </AppText>
                  {card.action === 'CURRENT' ? (
                    <Chip label={t('plan.current')} tone="success" />
                  ) : null}
                </View>
                {card.price ? <AppText>{card.price}</AppText> : null}
                {card.line ? (
                  <AppText variant="secondary" color="textSecondary">
                    {card.line}
                  </AppText>
                ) : null}
                {card.reason ? (
                  <AppText variant="secondary" color="textSecondary">
                    {card.reason}
                  </AppText>
                ) : null}
                {manage && card.button ? (
                  <View style={{ marginTop: tokens.space.sm }}>
                    <SecondaryButton
                      label={card.button}
                      icon="external"
                      onPress={() => setPaying(card)}
                      testID={`plan-card-${card.planId}-buy`}
                    />
                  </View>
                ) : null}
              </Card>
            ))}
          </>
        )}
      </RefreshScroll>

      {/* Paying happens in the browser. */}
      <BottomSheet
        visible={paying !== null}
        closeLabel={t('common.cancel')}
        onClose={() => setPaying(null)}
        testID="plan-pay-sheet"
      >
        <AppText variant="heading" accessibilityRole="header">
          {t('plan.payTitle', { plan: paying?.name ?? '' })}
        </AppText>
        <AppText color="textSecondary" style={{ marginTop: tokens.space.sm }}>
          {t('plan.payLine', { email, shop: shop.shopName })}
        </AppText>
        <View style={{ marginTop: tokens.space.lg, gap: tokens.space.sm }}>
          <PrimaryButton
            label={t('plan.openPayment')}
            onPress={() => {
              if (paying) openUrl(webLink(webUrl, { path: planPaymentPath(paying.planId) }));
              setPaying(null);
            }}
            testID="plan-pay-open"
          />
          <SecondaryButton
            label={t('common.cancel')}
            onPress={() => setPaying(null)}
            testID="plan-pay-cancel"
          />
        </View>
      </BottomSheet>

      <BottomSheet
        visible={more}
        closeLabel={t('common.cancel')}
        onClose={() => setMore(false)}
        testID="plan-more-sheet"
      >
        <ListCard>
          {data?.status.canBuyAddOnsAlone ? (
            <ListRow
              icon="plus"
              label={t('plan.buyAddOns')}
              onPress={() => {
                setMore(false);
                setAddOns(true);
              }}
              testID="plan-more-addons"
            />
          ) : null}
          <ListRow
            icon="receipt"
            label={t('plan.pastPayments')}
            line={t('more.opensWebsite')}
            onPress={() => {
              setMore(false);
              openUrl(webLink(webUrl, { path: '/dashboard/plan-payment' }));
            }}
            last
            testID="plan-more-past"
          />
        </ListCard>
      </BottomSheet>

      <AddOnSheet
        visible={addOns}
        onClose={() => setAddOns(false)}
        onPick={(code) => {
          setAddOns(false);
          openUrl(webLink(webUrl, { path: addOnPaymentPath(code) }));
        }}
      />
    </Screen>
  );
}

/** Add-ons a shop can buy on their own (`/plans/shop/addon-options`, eligible only). */
function AddOnSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose(): void;
  onPick(code: string): void;
}) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [list, setList] = useState<{ items: AddOnOption[] | null; error: unknown }>({
    items: null,
    error: null,
  });
  useEffect(() => {
    if (!visible) return;
    let live = true;
    setList({ items: null, error: null });
    client.addOnOptions().then(
      (items) => live && setList({ items, error: null }),
      (error: unknown) => live && setList({ items: null, error }),
    );
    return () => {
      live = false;
    };
  }, [client, visible]);
  const eligible = (list.items ?? []).filter((a) => a.eligible !== false && a.grantType !== 'SMS');
  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onClose}
      testID="plan-addons-sheet"
    >
      <View style={{ gap: tokens.space.sm }}>
        <AppText variant="heading" accessibilityRole="header">
          {t('plan.buyAddOns')}
        </AppText>
        {list.error ? (
          <Notice tone="danger" title={errorText(list.error).title} testID="plan-addons-error" />
        ) : list.items === null ? (
          <SkeletonList rows={2} testID="plan-addons-loading" />
        ) : eligible.length === 0 ? (
          <AppText color="textSecondary">{t('plan.noAddOns')}</AppText>
        ) : (
          <ListCard>
            {eligible.map((a, i) => (
              <ListRow
                key={a.code}
                label={a.name}
                line={[rupees(a.price ?? 0), a.description ?? ''].filter(Boolean).join(' · ')}
                onPress={() => onPick(a.code)}
                last={i === eligible.length - 1}
                testID={`plan-addon-${a.code}`}
              />
            ))}
          </ListCard>
        )}
      </View>
    </BottomSheet>
  );
}
