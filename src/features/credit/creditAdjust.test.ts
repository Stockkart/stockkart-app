import { describe, expect, it } from 'vitest';

import type { CreditAccount } from '../../api/contracts';
import {
  adjustErrors,
  adjustWords,
  canAdjustCredit,
  chargeRequest,
  entryDayOk,
  methodTakesReference,
  paymentExtras,
  writeOffRequest,
} from './creditAdjust';

const ACCOUNT: CreditAccount = {
  id: 'a1',
  partyType: 'CUSTOMER',
  partyId: 'c1',
  partyDisplayName: 'Meena Iyer',
  partyPhone: '9876543210',
  currentBalance: 500,
};

describe('creditAdjust', () => {
  it('charges and write-offs are for the owner, admins and managers on the phone', () => {
    expect(['OWNER', 'ADMIN', 'MANAGER'].map(canAdjustCredit)).toEqual([true, true, true]);
    expect(canAdjustCredit('CASHIER')).toBe(false);
    expect(canAdjustCredit(null)).toBe(false);
  });

  it('a charge needs an amount; a write-off also a reason and no more than is owed', () => {
    expect(adjustErrors('charge', { amount: '', day: '2026-12-31', note: '' }, 0).amount).toBe(
      'Enter an amount above zero, like 250 or 250.50.',
    );
    expect(adjustErrors('charge', { amount: '50', day: '2026-12-31', note: '' }, 0)).toEqual({});
    const off = adjustErrors('writeOff', { amount: '600', day: '2026-12-31', note: '' }, 500);
    expect(off.amount).toBe('This is more than what is owed.');
    expect(off.note).toBe('Write why this is written off.');
    expect(
      adjustErrors('writeOff', { amount: '500', day: '2026-12-31', note: 'Shop closed' }, 500),
    ).toEqual({});
  });

  it('sends the day only when it is not today, and one key per attempt', () => {
    expect(
      chargeRequest(
        ACCOUNT,
        { amount: '120.50', day: '2026-12-31', note: ' Old balance ' },
        '2026-12-31',
        'k1',
      ),
    ).toEqual({
      partyType: 'CUSTOMER',
      partyId: 'c1',
      partyDisplayName: 'Meena Iyer',
      partyPhone: '9876543210',
      amount: 120.5,
      note: 'Old balance',
      sourceKey: 'k1',
    });
    expect(
      writeOffRequest(
        ACCOUNT,
        { amount: '500', day: '2026-12-20', note: 'Left town' },
        '2026-12-31',
        'k2',
      ),
    ).toMatchObject({ paymentMethod: 'ADJUSTMENT', txnDate: '2026-12-20', amount: 500 });
  });

  it('a payment adds a date or a reference only when there is one to add', () => {
    expect(paymentExtras('CASH', '2026-12-31', 'UTR1', '2026-12-31')).toEqual({});
    expect(paymentExtras('UPI', '2026-12-30', ' UTR1 ', '2026-12-31')).toEqual({
      txnDate: '2026-12-30',
      bankRef: 'UTR1',
    });
    expect(methodTakesReference('CASH')).toBe(false);
    expect(entryDayOk('2027-01-01', '2026-12-31')).toBe(false);
    expect(entryDayOk('2026-12-01', '2026-12-31')).toBe(true);
  });

  it('the confirm names the person and the amount, in the words of each side', () => {
    const who = { name: 'Meena Iyer', amount: '₹ 50.00' };
    expect(adjustWords('charge', false, who).question).toBe('Add ₹ 50.00 to what Meena Iyer owes?');
    expect(adjustWords('writeOff', true, who).question).toBe(
      'Write off ₹ 50.00 that you owe Meena Iyer?',
    );
  });
});
