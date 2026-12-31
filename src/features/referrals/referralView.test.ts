import { describe, expect, it } from 'vitest';

import { referredByLine, rewardRows, shareMessage, signupLink, walletRows } from './referralView';

describe('referrals', () => {
  it('the sign-up link is on the web address', () => {
    expect(signupLink('https://stockkart.co.in/', 'SHARMA42')).toBe(
      'https://stockkart.co.in/signup?ref=SHARMA42',
    );
    expect(shareMessage('https://stockkart.co.in', 'Sharma Store', 'SHARMA42')).toContain(
      'https://stockkart.co.in/signup?ref=SHARMA42',
    );
  });

  it('own referral line: review and not accepted; superseded says nothing', () => {
    const base = { referralCode: 'X', resolvedReferrals: 0, pendingReviewReferrals: 0 };
    expect(referredByLine({ ...base, referredByStatus: 'PENDING_REVIEW' })).toContain('reviewed');
    expect(referredByLine({ ...base, referredByStatus: 'DUPLICATE' })).toContain('not accepted');
    expect(referredByLine({ ...base, referredByStatus: 'SUPERSEDED' })).toBeNull();
    expect(referredByLine(base)).toBeNull();
  });

  it('rewards: web labels and dates', () => {
    const rows = rewardRows([
      {
        id: '1',
        refereeShopName: 'Gupta Kirana',
        planCode: 'BASIC',
        rewardAmount: 500,
        status: 'CREDITED',
        creditedAt: '2026-12-03T05:00:00Z',
      },
      { id: '2', rewardAmount: 500, status: 'PENDING', holdUntil: '2027-01-10T05:00:00Z' },
    ]);
    expect(rows[0]).toMatchObject({
      shop: 'Gupta Kirana',
      amount: '₹\u00a0500.00',
      status: 'Credited',
      tone: 'success',
      line: 'BASIC · Credited 3\u00a0Dec\u00a02026',
    });
    expect(rows[1]).toMatchObject({
      shop: 'A shop',
      status: 'On hold',
      line: 'On hold until 10\u00a0Jan\u00a02027',
    });
  });

  it('wallet: the signed change and the balance after it', () => {
    const rows = walletRows([
      {
        source: 'REFERRAL_REWARD',
        availableDelta: 500,
        availableAfter: 1500,
        createdAt: '2026-12-03T05:00:00Z',
      },
      { source: 'ORDER_RESERVATION', availableDelta: -300, availableAfter: 1200, createdAt: null },
      { source: 'SOMETHING_NEW', availableDelta: 0, availableAfter: 1200, createdAt: null },
    ]);
    expect(rows.map((r) => [r.label, r.change, r.tone, r.line])).toEqual([
      [
        'Referral reward',
        '+ ₹\u00a0500.00',
        'success',
        '3\u00a0Dec\u00a02026 · Balance ₹\u00a01,500.00',
      ],
      ['Used at checkout', '− ₹\u00a0300.00', 'danger', 'Balance ₹\u00a01,200.00'],
      ['SOMETHING_NEW', '₹\u00a00.00', 'neutral', 'Balance ₹\u00a01,200.00'],
    ]);
  });
});
