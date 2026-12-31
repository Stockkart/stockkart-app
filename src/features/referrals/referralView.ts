/**
 * Referrals & Wallet (the web's `core/plan/src/pages/ReferralsPage.tsx`, labels from
 * `referrals/referrals.ts`): the shop's code and sign-up link, the reward list and the wallet
 * activity. Amounts are the server's; the sign-up link uses the web address.
 *
 * Pure: no Expo or React Native import.
 */
import type {
  ReferralReward,
  ReferralSummary,
  RewardStatus,
  WalletEntry,
  WalletSource,
} from '../../api/contracts';
import { t, type StringId } from '../../i18n';
import { instantLabel } from '../../lib/instant';
import { rupees } from '../../lib/money';

/** `<web>/signup?ref=CODE`. */
export function signupLink(webUrl: string, code: string): string {
  return `${webUrl.replace(/\/+$/, '')}/signup?ref=${encodeURIComponent(code)}`;
}

/** What the share sheet sends. */
export function shareMessage(webUrl: string, shopName: string, code: string): string {
  return t('referrals.shareText', { shop: shopName, code, link: signupLink(webUrl, code) });
}

/** A line about this shop's own referral, or null (`SUPERSEDED` and none say nothing). */
export function referredByLine(summary: ReferralSummary): string | null {
  switch (summary.referredByStatus) {
    case 'PENDING_REVIEW':
      return t('referrals.ownInReview');
    case 'SELF_REFERRAL':
    case 'DUPLICATE':
    case 'REJECTED':
      return t('referrals.ownNotAccepted');
    default:
      return null;
  }
}

const REWARD_LABEL: Record<RewardStatus, StringId> = {
  PENDING: 'referrals.rewardPending',
  APPROVED: 'referrals.rewardApproved',
  CREDITING: 'referrals.rewardCrediting',
  CREDITED: 'referrals.rewardCredited',
  VOID: 'referrals.rewardVoid',
  CLAWED_BACK: 'referrals.rewardClawedBack',
};

export interface RewardRow {
  id: string;
  shop: string;
  amount: string;
  status: string;
  tone: 'success' | 'neutral' | 'danger';
  line: string;
}

export function rewardRows(rewards: readonly ReferralReward[]): RewardRow[] {
  return rewards.map((r) => ({
    id: r.id,
    shop: r.refereeShopName?.trim() || t('referrals.aShop'),
    amount: rupees(r.rewardAmount),
    status: REWARD_LABEL[r.status] ? t(REWARD_LABEL[r.status]) : r.status,
    tone:
      r.status === 'CREDITED'
        ? 'success'
        : r.status === 'VOID' || r.status === 'CLAWED_BACK'
        ? 'danger'
        : 'neutral',
    line: [
      r.planCode ?? '',
      r.status === 'CREDITED' && r.creditedAt
        ? t('referrals.creditedOn', { day: instantLabel(r.creditedAt) })
        : r.status === 'PENDING' && r.holdUntil
        ? t('referrals.holdUntil', { day: instantLabel(r.holdUntil) })
        : instantLabel(r.createdAt),
    ]
      .filter(Boolean)
      .join(' · '),
  }));
}

const SOURCE_LABEL: Record<WalletSource, StringId> = {
  REFERRAL_REWARD: 'wallet.referralReward',
  ORDER_RESERVATION: 'wallet.held',
  RESERVATION_RELEASE: 'wallet.released',
  ORDER_REDEMPTION: 'wallet.used',
  MANUAL_ADJUSTMENT: 'wallet.adjustment',
  CLAWBACK: 'wallet.clawback',
  ORDER_REFUND: 'wallet.refund',
};

export interface WalletRow {
  key: string;
  label: string;
  /** Signed change to the available balance: "+ ₹ 500.00" / "− ₹ 300.00". */
  change: string;
  tone: 'success' | 'danger' | 'neutral';
  line: string;
}

export function walletRows(entries: readonly WalletEntry[]): WalletRow[] {
  return entries.map((e, i) => {
    const delta = Number(e.availableDelta) || 0;
    const known = SOURCE_LABEL[e.source as WalletSource];
    return {
      key: `${e.sourceId ?? ''}-${e.createdAt ?? ''}-${i}`,
      label: known ? t(known) : e.source,
      change: delta > 0 ? `+ ${rupees(delta)}` : delta < 0 ? `− ${rupees(-delta)}` : rupees(0),
      tone: delta > 0 ? 'success' : delta < 0 ? 'danger' : 'neutral',
      line: [
        instantLabel(e.createdAt),
        t('wallet.balanceAfter', { amount: rupees(e.availableAfter) }),
      ]
        .filter(Boolean)
        .join(' · '),
    };
  });
}
