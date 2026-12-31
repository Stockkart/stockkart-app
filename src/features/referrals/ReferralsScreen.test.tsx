import { fireEvent, screen } from '@testing-library/react';
import { Share } from 'react-native';
import { describe, expect, it } from 'vitest';

import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { ReferralsScreen } from './ReferralsScreen';

describe('Referrals & Wallet', () => {
  it('shows the code, the wallet and rewards, and shares the sign-up link', async () => {
    const client = fakeClient({
      referralSummary: async () => ({
        referralCode: 'SHARMA42',
        resolvedReferrals: 3,
        pendingReviewReferrals: 1,
      }),
      referralRewards: async () => ({
        pendingAmount: 500,
        creditedAmount: 500,
        rewards: [
          {
            id: 'w1',
            refereeShopName: 'Gupta Kirana',
            rewardAmount: 500,
            status: 'CREDITED' as const,
          },
        ],
      }),
      wallet: async () => ({
        availableBalance: 1500,
        reservedBalance: 300,
        outstandingClawback: 0,
        entries: [
          { source: 'REFERRAL_REWARD', availableDelta: 500, availableAfter: 1500, createdAt: null },
        ],
      }),
    });
    renderScreen(<ReferralsScreen />, { client });
    expect((await screen.findByTestId('referrals-code')).textContent).toBe('SHARMA42');
    expect(screen.getByTestId('referrals-counts').textContent).toContain('3');
    expect((await screen.findByTestId('referrals-wallet')).textContent).toContain(
      '₹\u00a01,500.00 available',
    );
    expect((await screen.findByTestId('referrals-row-w1')).textContent).toContain('Credited');
    fireEvent.click(screen.getByTestId('referrals-tabs-wallet'));
    expect(screen.getByTestId('referrals-list').textContent).toContain('+ ₹\u00a0500.00');
    fireEvent.click(screen.getByTestId('referrals-share'));
    const shared = (Share as unknown as { shared: Array<{ message: string }> }).shared;
    expect(shared[shared.length - 1].message).toContain(
      'https://stockkart.co.in/signup?ref=SHARMA42',
    );
  });

  it('without the plan module: no calls, a line to ask the owner', async () => {
    const client = fakeClient({
      shopAccess: async () => ({ role: 'CASHIER', owner: false, modules: { paymentPlan: false } }),
    });
    renderScreen(<ReferralsScreen />, { client });
    expect(await screen.findByTestId('referrals-not-allowed')).toBeTruthy();
    expect(client.referralSummary).not.toHaveBeenCalled();
  });
});
