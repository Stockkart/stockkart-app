/**
 * My Plan (the web's My Plan page, `core/plan/src/pages/PlanStatusPage.tsx`) as text: the current
 * plan and its state, this month's usage, what the plan includes, and the plan cards. Every flag,
 * limit and plan action is the server's (`/plans/shop/status`, `/plans/shop/entitlements`); this
 * module only picks words and sorts plans by `displayOrder`. Payment happens on the web page in
 * the phone's browser (decision D19): the app never calls checkout.
 *
 * Pure: no Expo or React Native import.
 */
import type {
  PlanCard,
  PlanFeature,
  PlanOption,
  ShopAccess,
  ShopEntitlements,
  ShopPlanStatus,
} from '../../api/contracts';
import { t, type StringId } from '../../i18n';
import { instantLabel } from '../../lib/instant';
import { count, rupees } from '../../lib/money';

export type PlanState = 'trial' | 'trialEnded' | 'expired' | 'active';

export interface CurrentPlan {
  name: string;
  state: PlanState;
  stateLabel: string;
  /** "Renews 31 Dec 2026" / "Expires …"; empty with no date. */
  dateLine: string;
  ended: boolean;
}

const STATE_LABEL: Record<PlanState, StringId> = {
  trial: 'plan.stateTrial',
  trialEnded: 'plan.stateTrialEnded',
  expired: 'plan.stateExpired',
  active: 'plan.stateActive',
};

/** The web's wording: trial / trial ended / expired / active, "Renews" or "Expires". */
export function currentPlan(status: ShopPlanStatus): CurrentPlan {
  const state: PlanState = status.trial
    ? status.trialExpired
      ? 'trialEnded'
      : 'trial'
    : status.planExpired
    ? 'expired'
    : 'active';
  const name = status.trial
    ? status.trialDays && status.trialDays > 0
      ? t('plan.trialDays', { days: status.trialDays })
      : t('plan.freeTrial')
    : status.plan?.planName || t('plan.noPlan');
  const day = instantLabel(status.planExpiryDate);
  const dateLine = day
    ? status.trial || status.planExpired
      ? t('plan.expires', { day })
      : t('plan.renews', { day })
    : '';
  return {
    name,
    state,
    stateLabel: t(STATE_LABEL[state]),
    dateLine,
    ended: status.trialExpired || status.planExpired,
  };
}

export interface UsageRow {
  key: string;
  label: string;
  value: string;
  /** The server says the limit is reached. */
  reached: boolean;
}

/** Bills, billing amount, users, invoice scans. SMS and WhatsApp are not sent yet: not shown. */
export function usageRows(
  status: ShopPlanStatus,
  entitlements: ShopEntitlements | null,
): UsageRow[] {
  const usage = status.currentUsage;
  const rows: UsageRow[] = [
    {
      key: 'bills',
      label: t('plan.bills'),
      value: count(usage?.billCountUsed ?? 0),
      reached: status.billCountLimitReached === true,
    },
    {
      key: 'billing',
      label: t('plan.billingAmount'),
      value: rupees(usage?.billingAmountUsed ?? 0),
      reached: status.billingLimitReached === true,
    },
  ];
  if (entitlements) {
    rows.push({
      key: 'users',
      label: t('plan.users'),
      value: ofLimit(entitlements.userCount ?? 0, entitlements.userLimit ?? null),
      reached: entitlements.seatLimitReached === true,
    });
    const scans = ofLimit(entitlements.ocrUsed ?? 0, entitlements.ocrLimit ?? null);
    const bought = entitlements.ocrTopUpRemaining ?? 0;
    rows.push({
      key: 'scans',
      label: t('plan.scans'),
      value: bought > 0 ? `${scans} · ${t('plan.boughtLeft', { count: count(bought) })}` : scans,
      reached: entitlements.ocrLimitReached === true,
    });
  }
  return rows;
}

/** "3 of 5", or "3 (no limit)" when the limit is null. */
export function ofLimit(used: number, limit: number | null): string {
  return limit == null
    ? t('plan.noLimit', { used: count(used) })
    : t('plan.ofLimit', { used: count(used), limit: count(limit) });
}

/** The web's feature names (`planPricing.ts`, 2026 brochure). */
export const FEATURE_LABEL: Record<PlanFeature, StringId> = {
  CREDIT_BALANCE: 'feature.creditBalance',
  ACCOUNTING: 'feature.accounting',
  BARCODE_GENERATOR: 'feature.barcodes',
  LOW_STOCK_NOTIFICATION: 'feature.lowStock',
  MARKETING: 'feature.marketing',
  SALARY: 'feature.salary',
  BIOMETRIC_ATTENDANCE: 'feature.biometric',
  ADVANCED_ACCESS_CONTROL: 'feature.accessControl',
  SHOP_BRANDING: 'feature.branding',
  PRIORITY_SUPPORT: 'feature.support',
  CAFE_QR_ORDERING: 'feature.cafeQr',
  CRM_LOYALTY: 'feature.crm',
};

/** Sold but not live yet (`COMING_SOON_FEATURES`). */
const COMING_SOON: ReadonlySet<PlanFeature> = new Set(['MARKETING', 'CRM_LOYALTY']);

export interface FeatureRow {
  feature: PlanFeature;
  label: string;
  included: boolean;
  comingSoon: boolean;
}

/** Every gated feature: the plan's first, then the ones an upgrade unlocks. */
export function featureRows(entitlements: ShopEntitlements): FeatureRow[] {
  const has = new Set(entitlements.features ?? []);
  const all = Object.keys(FEATURE_LABEL) as PlanFeature[];
  const row = (feature: PlanFeature): FeatureRow => ({
    feature,
    label: t(FEATURE_LABEL[feature]),
    included: has.has(feature),
    comingSoon: COMING_SOON.has(feature),
  });
  return [...all.filter((f) => has.has(f)), ...all.filter((f) => !has.has(f))].map(row);
}

export interface PlanCardView {
  planId: string;
  name: string;
  /** "₹ 9,999.00 a year"; empty when the plan has no price. */
  price: string;
  line: string;
  action: PlanOption['action'] | null;
  /** The button text, or null for no button (current plan, or not available now). */
  button: string | null;
  /** Why the plan cannot be taken now, word for word from the server. */
  reason: string | null;
}

const ACTION_LABEL: Record<PlanOption['action'], StringId> = {
  CURRENT: 'plan.current',
  UPGRADE: 'plan.upgrade',
  BUY: 'plan.buy',
};

/**
 * Plan cards: the plans a shop can pick (`selectable !== false`) in `displayOrder`, each with the
 * server's action for this shop. A plan the server did not list in `planOptions` gets no button.
 */
export function planCards(plans: readonly PlanCard[], status: ShopPlanStatus): PlanCardView[] {
  const options = new Map((status.planOptions ?? []).map((o) => [o.planId, o]));
  return plans
    .filter((p) => p.selectable !== false)
    .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
    .map((plan) => {
      const option = options.get(plan.id) ?? null;
      const current = option?.action === 'CURRENT' || status.planId === plan.id;
      const canAct = option !== null && option.action !== 'CURRENT' && option.actionAvailable;
      const reason =
        option && !option.actionAvailable && option.action !== 'CURRENT'
          ? option.unavailableReason?.trim() ||
            (option.availableFrom
              ? t('plan.availableFrom', { day: instantLabel(option.availableFrom) })
              : t('plan.notNow'))
          : null;
      return {
        planId: plan.id,
        name: plan.planName,
        // A plan with no price (the free base plan) shows none.
        price: plan.arcPrice != null ? t('plan.perYear', { price: rupees(plan.arcPrice) }) : '',
        line: [
          plan.bestFor?.trim() ?? '',
          plan.userLimit != null ? t('plan.userLimit', { count: count(plan.userLimit) }) : '',
          plan.billingLimitLabel?.trim() ?? '',
        ]
          .filter(Boolean)
          .join(' · '),
        action: current ? 'CURRENT' : option?.action ?? null,
        button: canAct && option ? t(ACTION_LABEL[option.action]) : null,
        reason,
      };
    });
}

/** The web page that sells a plan (it asks for sign-in if needed and returns to this path). */
export function planPaymentPath(planId: string): string {
  return `/dashboard/plan-payment?planId=${encodeURIComponent(planId)}`;
}

/** The web page that sells one add-on on its own. */
export function addOnPaymentPath(code: string): string {
  return `/dashboard/plan-payment?addOn=${encodeURIComponent(code)}&qty=1`;
}

/**
 * Plan pages need `modules.paymentPlan` (OWNER, ADMIN, MANAGER by default; the owner can change
 * it per member). Before the access answer is in (it is refused while the plan is expired), the
 * role decides the same way.
 */
export function canManagePlan(access: ShopAccess | null, role: string): boolean {
  const flag = access?.modules?.paymentPlan;
  if (typeof flag === 'boolean') return flag;
  if (access?.owner) return true;
  return ['OWNER', 'ADMIN', 'MANAGER'].includes(role.toUpperCase());
}

/** After the browser: "Payment received…" when the plan or its end date changed. */
export function planChangeText(
  before: ShopPlanStatus | null,
  after: ShopPlanStatus,
): string | null {
  if (!before) return null;
  const changed =
    before.planId !== after.planId ||
    (before.planExpiryDate ?? null) !== (after.planExpiryDate ?? null);
  if (!changed || after.planExpired || after.trial) return null;
  return t('plan.paymentReceived', {
    plan: after.plan?.planName || t('plan.noPlan'),
    day: instantLabel(after.planExpiryDate),
  });
}
