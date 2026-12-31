/**
 * Referrals & Wallet (the web's Referrals page): the shop's referral code with "Share invite
 * link" (the share sheet, so WhatsApp works; a long press on the code shares it too), how many
 * shops it brought, the wallet balance, and two lists on chips: rewards and wallet activity.
 * Each part loads on its own and shows its own Try again, never zeros (as the web does).
 *
 * All three calls need `modules.paymentPlan`; without it the screen says to ask the owner
 * instead of calling (the server would answer 403). Wallet credit is spent at checkout, in the
 * browser (My Plan).
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';

import { useServices, useShop } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  Chip,
  ChoiceChips,
  EmptyState,
  Notice,
  PrimaryButton,
  RefreshScroll,
  Screen,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { useLoad, type UseLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { canManagePlan } from '../plan/planView';
import { referredByLine, rewardRows, shareMessage, walletRows } from './referralView';

type Tab = 'rewards' | 'wallet';

const TABS: readonly Choice<Tab>[] = [
  { value: 'rewards', label: t('referrals.rewards') },
  { value: 'wallet', label: t('referrals.walletActivity') },
];

function PartError({ load, testID }: { load: UseLoad<unknown>; testID: string }) {
  if (load.state.status !== 'failed') return null;
  const text = errorText(load.state.error);
  return (
    <Notice
      tone="danger"
      title={text.title}
      line={text.line}
      action={{ label: t('common.retry'), icon: 'refresh', onPress: load.reload }}
      testID={testID}
    />
  );
}

export function ReferralsScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client, webUrl } = useServices();
  const shop = useShop();
  const shopData = useShopData();
  const { tokens } = useTheme();
  const access = shopData.state.status === 'ready' ? shopData.state.data.access : null;
  // Wait for the access answer (or its failure, e.g. an expired plan) before calling.
  const decided = shopData.state.status !== 'loading';
  const allowed = canManagePlan(access, shop.role);
  const go = decided && allowed;
  const [tab, setTab] = useState<Tab>('rewards');
  const none = () => Promise.resolve(null);
  const summary = useLoad(
    () => (go ? client.referralSummary() : none()),
    [client, shop.shopId, go],
  );
  const rewards = useLoad(
    () => (go ? client.referralRewards() : none()),
    [client, shop.shopId, go],
  );
  const wallet = useLoad(() => (go ? client.wallet() : none()), [client, shop.shopId, go]);
  const refreshing = summary.refreshing || rewards.refreshing || wallet.refreshing;
  const code = summary.state.data?.referralCode ?? null;
  const share = () => {
    if (code) void Share.share({ message: shareMessage(webUrl, shop.shopName, code) });
  };

  if (!decided || !allowed) {
    return (
      <Screen
        title={t('referrals.title')}
        onBack={() => navigation.goBack()}
        backTestID="referrals-back"
        testID="referrals"
      >
        {decided ? (
          <Notice tone="info" title={t('referrals.askOwner')} testID="referrals-not-allowed" />
        ) : (
          <SkeletonList rows={3} testID="referrals-loading" />
        )}
      </Screen>
    );
  }

  const s = summary.state.data;
  const ownLine = s ? referredByLine(s) : null;
  const w = wallet.state.data;
  const list =
    tab === 'rewards'
      ? rewards.state.data
        ? rewardRows(rewards.state.data.rewards)
        : null
      : w
      ? walletRows(w.entries)
      : null;

  return (
    <Screen
      title={t('referrals.title')}
      onBack={() => navigation.goBack()}
      backTestID="referrals-back"
      testID="referrals"
      footer={
        <PrimaryButton
          label={t('referrals.share')}
          icon="share"
          disabled={!code}
          onPress={share}
          testID="referrals-share"
        />
      }
    >
      <RefreshScroll
        refreshing={refreshing}
        onRefresh={() => {
          summary.reload();
          rewards.reload();
          wallet.reload();
        }}
        testID="referrals-list"
      >
        <PartError load={summary} testID="referrals-summary-error" />
        {s ? (
          <Card testID="referrals-code-card">
            <AppText variant="secondary" color="textSecondary">
              {t('referrals.yourCode')}
            </AppText>
            {s.referralCode ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('referrals.shareCode', { code: s.referralCode })}
                onLongPress={share}
                testID="referrals-code"
              >
                <AppText variant="display">{s.referralCode}</AppText>
              </Pressable>
            ) : (
              <AppText color="textSecondary" testID="referrals-no-code">
                {t('referrals.codeComing')}
              </AppText>
            )}
            <AppText variant="secondary" color="textSecondary" testID="referrals-counts">
              {t('referrals.counts', {
                referred: count(s.resolvedReferrals),
                review: count(s.pendingReviewReferrals),
              })}
            </AppText>
            {rewards.state.data ? (
              <AppText variant="secondary" color="textSecondary">
                {t('referrals.credited', { amount: rupees(rewards.state.data.creditedAmount) })}
              </AppText>
            ) : null}
          </Card>
        ) : summary.state.status === 'loading' ? (
          <SkeletonList rows={1} testID="referrals-loading" />
        ) : null}
        {ownLine ? <Notice tone="info" title={ownLine} testID="referrals-own" /> : null}

        <PartError load={wallet} testID="referrals-wallet-error" />
        {w ? (
          <Card testID="referrals-wallet">
            <AppText variant="secondary" color="textSecondary">
              {t('wallet.title')}
            </AppText>
            <AppText variant="heading">
              {t('wallet.available', { amount: rupees(w.availableBalance) })}
            </AppText>
            {w.reservedBalance > 0 ? (
              <AppText variant="secondary" color="textSecondary">
                {t('wallet.reserved', { amount: rupees(w.reservedBalance) })}
              </AppText>
            ) : null}
            {w.outstandingClawback > 0 ? (
              <AppText variant="secondary" color="danger">
                {t('wallet.owed', { amount: rupees(w.outstandingClawback) })}
              </AppText>
            ) : null}
            <AppText variant="secondary" color="textSecondary">
              {t('wallet.spendLine')}
            </AppText>
          </Card>
        ) : null}

        <ChoiceChips
          choices={TABS}
          value={tab}
          onChange={setTab}
          label={t('referrals.title')}
          testID="referrals-tabs"
        />
        {tab === 'rewards' ? <PartError load={rewards} testID="referrals-rewards-error" /> : null}
        {list === null ? (
          (tab === 'rewards' ? rewards : wallet).state.status === 'loading' ? (
            <SkeletonList rows={3} testID="referrals-rows-loading" />
          ) : null
        ) : list.length === 0 ? (
          <EmptyState
            sentence={tab === 'rewards' ? t('referrals.noRewards') : t('wallet.none')}
            testID="referrals-empty"
          />
        ) : (
          list.map((row) => (
            <Card
              key={'id' in row ? row.id : row.key}
              testID={`referrals-row-${'id' in row ? row.id : row.key}`}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
                <AppText style={{ flex: 1 }}>{'shop' in row ? row.shop : row.label}</AppText>
                {'shop' in row ? (
                  <AppText>{row.amount}</AppText>
                ) : (
                  <AppText color={row.tone === 'neutral' ? 'textPrimary' : row.tone}>
                    {row.change}
                  </AppText>
                )}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
                <AppText variant="secondary" color="textSecondary" style={{ flex: 1 }}>
                  {row.line}
                </AppText>
                {'shop' in row ? <Chip label={row.status} tone={row.tone} /> : null}
              </View>
            </Card>
          ))
        )}
      </RefreshScroll>
    </Screen>
  );
}
