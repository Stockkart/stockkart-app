import { describe, expect, it } from 'vitest';

import type { PlanCard, ShopPlanStatus } from '../../api/contracts';
import {
  addOnPaymentPath,
  canManagePlan,
  currentPlan,
  featureRows,
  ofLimit,
  planCards,
  planChangeText,
  planPaymentPath,
  usageRows,
} from './planView';

const STATUS: ShopPlanStatus = {
  shopId: 's1',
  planId: 'basic',
  plan: { id: 'basic', planName: 'Basic' },
  planExpiryDate: '2026-12-31T10:00:00Z',
  trial: false,
  trialExpired: false,
  planExpired: false,
  currentUsage: { billCountUsed: 420, billingAmountUsed: 120000 },
  billCountLimitReached: true,
  planOptions: [
    { planId: 'basic', action: 'CURRENT', actionAvailable: false },
    { planId: 'pro', action: 'UPGRADE', actionAvailable: true },
    {
      planId: 'starter',
      action: 'BUY',
      actionAvailable: false,
      unavailableReason: 'Available when your current plan ends',
    },
  ],
};

const PLANS: PlanCard[] = [
  { id: 'pro', planName: 'Pro', arcPrice: 9999, displayOrder: 3, userLimit: 10 },
  { id: 'extra', planName: 'Extra User Plan', selectable: false, displayOrder: 0 },
  { id: 'basic', planName: 'Basic', arcPrice: 4999, displayOrder: 2 },
  { id: 'starter', planName: 'Starter', arcPrice: 1999, displayOrder: 1 },
];

describe('current plan', () => {
  it('active: renews; trial: its length and expires; ended plans say so', () => {
    expect(currentPlan(STATUS)).toEqual({
      name: 'Basic',
      state: 'active',
      stateLabel: 'Active',
      dateLine: 'Renews 31\u00a0Dec\u00a02026',
      ended: false,
    });
    expect(currentPlan({ ...STATUS, trial: true, trialDays: 14 })).toMatchObject({
      name: '14-day trial',
      stateLabel: 'Trial',
      dateLine: 'Expires 31\u00a0Dec\u00a02026',
    });
    expect(currentPlan({ ...STATUS, trial: true, trialExpired: true })).toMatchObject({
      name: 'Free trial',
      state: 'trialEnded',
      ended: true,
    });
    expect(currentPlan({ ...STATUS, planExpired: true, plan: null })).toMatchObject({
      name: 'No active plan',
      stateLabel: 'Expired',
      dateLine: 'Expires 31\u00a0Dec\u00a02026',
    });
  });
});

describe('usage', () => {
  it('bills and billing from status, users and scans from entitlements, limits from the server', () => {
    const rows = usageRows(STATUS, {
      userCount: 3,
      userLimit: 5,
      ocrUsed: 12,
      ocrLimit: null,
      ocrTopUpRemaining: 40,
      seatLimitReached: false,
    });
    expect(rows.map((r) => [r.key, r.value, r.reached])).toEqual([
      ['bills', '420', true],
      ['billing', '₹\u00a01,20,000.00', false],
      ['users', '3 of 5', false],
      ['scans', '12 (no limit) · 40 bought left', false],
    ]);
    expect(usageRows(STATUS, null)).toHaveLength(2);
    expect(ofLimit(1, 1)).toBe('1 of 1');
  });

  it('features: the plan has first, then locked', () => {
    const rows = featureRows({ features: ['SALARY', 'CREDIT_BALANCE'] });
    expect(rows.slice(0, 2).map((r) => [r.feature, r.included])).toEqual([
      ['CREDIT_BALANCE', true],
      ['SALARY', true],
    ]);
    expect(rows).toHaveLength(12);
    expect(rows.find((r) => r.feature === 'MARKETING')).toMatchObject({
      included: false,
      comingSoon: true,
    });
  });
});

describe('plan cards', () => {
  it('selectable plans by display order, with the server action; no button when not available', () => {
    const cards = planCards(PLANS, STATUS);
    expect(cards.map((c) => [c.planId, c.action, c.button, c.reason])).toEqual([
      ['starter', 'BUY', null, 'Available when your current plan ends'],
      ['basic', 'CURRENT', null, null],
      ['pro', 'UPGRADE', 'Upgrade', null],
    ]);
    expect(cards[2]).toMatchObject({ price: '₹\u00a09,999.00 a year', line: '10 users' });
    expect(planCards([{ id: 'base', planName: 'Base', arcPrice: null }], STATUS)[0].price).toBe('');
  });

  it('payment opens the web page with the plan or add-on', () => {
    expect(planPaymentPath('a b')).toBe('/dashboard/plan-payment?planId=a%20b');
    expect(addOnPaymentPath('SEAT')).toBe('/dashboard/plan-payment?addOn=SEAT&qty=1');
  });

  it('only plan managers get the buttons (module, or the role while access is unknown)', () => {
    expect(
      canManagePlan({ role: 'CASHIER', owner: false, modules: { paymentPlan: false } }, 'CASHIER'),
    ).toBe(false);
    expect(
      canManagePlan({ role: 'CASHIER', owner: false, modules: { paymentPlan: true } }, 'CASHIER'),
    ).toBe(true);
    expect(canManagePlan(null, 'OWNER')).toBe(true);
    expect(canManagePlan(null, 'cashier')).toBe(false);
  });

  it('back from the browser: says so when the plan changed', () => {
    expect(planChangeText(null, STATUS)).toBeNull();
    expect(planChangeText(STATUS, STATUS)).toBeNull();
    expect(
      planChangeText(
        { ...STATUS, planExpired: true },
        {
          ...STATUS,
          planId: 'pro',
          plan: { id: 'pro', planName: 'Pro' },
          planExpiryDate: '2027-12-31T10:00:00Z',
        },
      ),
    ).toBe('Payment received. Your plan is now Pro until 31\u00a0Dec\u00a02027.');
  });
});
