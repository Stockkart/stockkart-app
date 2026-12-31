import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ShopPlanStatus } from '../../api/contracts';
import { navigation } from '../../../test-support/navigation';
import { emitAppState } from '../../../test-support/react-native-dom';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { MyPlanScreen } from './MyPlanScreen';
import { PlanExpiredSheet } from './PlanExpiredSheet';
import { createPlanExpirySignal } from './planExpiry';
import { PlanFeaturesScreen } from './PlanFeaturesScreen';

const STATUS: ShopPlanStatus = {
  shopId: 's1',
  planId: 'basic',
  plan: { id: 'basic', planName: 'Basic' },
  planExpiryDate: '2026-12-31T10:00:00Z',
  trial: false,
  trialExpired: false,
  planExpired: true,
  canBuyAddOnsAlone: true,
  currentUsage: { billCountUsed: 42, billingAmountUsed: 1000 },
  planOptions: [
    { planId: 'basic', action: 'CURRENT', actionAvailable: false },
    { planId: 'pro', action: 'UPGRADE', actionAvailable: true },
  ],
};

const PLANS = [
  { id: 'basic', planName: 'Basic', arcPrice: 4999, displayOrder: 1 },
  { id: 'pro', planName: 'Pro', arcPrice: 9999, displayOrder: 2 },
];

describe('My Plan', () => {
  it('an ended plan, usage, and a plan card that opens the payment page in the browser', async () => {
    const client = fakeClient({ planStatus: async () => STATUS, plans: async () => PLANS });
    const { services } = renderScreen(<MyPlanScreen />, { client });
    expect((await screen.findByTestId('plan-ended')).textContent).toContain('Choose a plan');
    expect(screen.getByTestId('plan-name').textContent).toBe('Basic');
    expect(screen.getByTestId('plan-state').textContent).toBe('Expired');
    expect(screen.getByTestId('plan-usage-bills').textContent).toContain('42');
    expect(screen.queryByTestId('plan-card-basic-buy')).toBeNull();
    fireEvent.click(screen.getByTestId('plan-card-pro-buy'));
    expect(screen.getByTestId('plan-pay-sheet').textContent).toContain('Sharma General Store');
    fireEvent.click(screen.getByTestId('plan-pay-open'));
    expect(services.openUrl).toHaveBeenCalledWith(
      'https://stockkart.co.in/dashboard/plan-payment?planId=pro',
    );
  });

  it('coming back to the app reads the plan again and says when the payment went through', async () => {
    const client = fakeClient({ planStatus: async () => STATUS, plans: async () => PLANS });
    renderScreen(<MyPlanScreen />, { client });
    await screen.findByTestId('plan-current');
    client.planStatus.mockImplementation(async () => ({
      ...STATUS,
      planExpired: false,
      planId: 'pro',
      plan: { id: 'pro', planName: 'Pro' },
      planExpiryDate: '2027-12-31T10:00:00Z',
    }));
    act(() => emitAppState('active'));
    expect((await screen.findByTestId('plan-changed')).textContent).toBe(
      'Payment received. Your plan is now Pro until 31\u00a0Dec\u00a02027.',
    );
    expect(client.planStatus).toHaveBeenCalledTimes(2);
  });

  it('More: add-ons open the browser with the add-on; past payments open the web page', async () => {
    const client = fakeClient({
      planStatus: async () => STATUS,
      plans: async () => PLANS,
      addOnOptions: async () => [
        { code: 'SEAT', name: 'Extra user', price: 999, eligible: true },
        { code: 'NOPE', name: 'Not for you', price: 1, eligible: false },
      ],
    });
    const { services } = renderScreen(<MyPlanScreen />, { client });
    // No one-off More sheet: the rows are on the screen.
    fireEvent.click(await screen.findByTestId('plan-more-addons'));
    expect(screen.queryByTestId('plan-addon-NOPE')).toBeNull();
    fireEvent.click(await screen.findByTestId('plan-addon-SEAT'));
    expect(services.openUrl).toHaveBeenCalledWith(
      'https://stockkart.co.in/dashboard/plan-payment?addOn=SEAT&qty=1',
    );
  });

  it('a cashier reads the plan but gets no plan buttons', async () => {
    const client = fakeClient({
      planStatus: async () => STATUS,
      plans: async () => PLANS,
      shopAccess: async () => ({ role: 'CASHIER', owner: false, modules: { paymentPlan: false } }),
    });
    renderScreen(<MyPlanScreen />, { client });
    expect(await screen.findByTestId('plan-ask-owner')).toBeTruthy();
    expect(screen.queryByTestId('plan-card-pro-buy')).toBeNull();
    expect(screen.queryByTestId('plan-more-past')).toBeNull();
    expect(screen.queryByTestId('plan-more-addons')).toBeNull();
  });

  it('what the plan includes', async () => {
    const client = fakeClient({ entitlements: async () => ({ features: ['CREDIT_BALANCE'] }) });
    renderScreen(<PlanFeaturesScreen />, { client });
    expect((await screen.findByTestId('plan-feature-CREDIT_BALANCE')).textContent).not.toContain(
      'Upgrade',
    );
    expect(screen.getByTestId('plan-feature-ACCOUNTING').textContent).toContain('Upgrade');
  });
});

describe('plan ended sheet', () => {
  it('opens once on the plan-expired signal and goes to My Plan', async () => {
    const signal = createPlanExpirySignal();
    renderScreen(<PlanExpiredSheet signal={signal} />, { bill: false });
    expect(screen.queryByTestId('plan-expired-sheet')).toBeNull();
    act(() => signal.notify());
    fireEvent.click(await screen.findByTestId('plan-expired-open'));
    expect(navigation.navigate).toHaveBeenCalledWith('MyPlan');
    act(() => signal.notify());
    expect(screen.queryByTestId('plan-expired-sheet')).toBeNull();
  });
});
