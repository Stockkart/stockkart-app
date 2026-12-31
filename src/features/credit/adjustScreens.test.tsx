import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { CreditAccount } from '../../api/contracts';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen, SHOP, USER } from '../../../test-support/screen-harness';
import { CreditAdjustScreen } from './CreditAdjustScreen';
import { CreditDetailScreen } from './CreditDetailScreen';
import { RecordPaymentScreen } from './RecordPaymentScreen';

const MEENA: CreditAccount = {
  id: 'acc-meena',
  partyType: 'CUSTOMER',
  partyId: 'c-meena',
  partyDisplayName: 'Meena Iyer',
  currentBalance: 407,
};

describe('CreditAdjustScreen', () => {
  it('a charge asks first, naming the person and the amount, then posts once', async () => {
    route.params = { account: MEENA, kind: 'charge' };
    const client = fakeClient({ recordCharge: async () => ({ id: 'e1' }) });
    renderScreen(<CreditAdjustScreen />, { client });
    fireEvent.click(screen.getByTestId('adjust-save'));
    expect(screen.getByTestId('adjust-amount-error')).toBeTruthy();
    fireEvent.change(screen.getByTestId('adjust-amount-input'), { target: { value: '50' } });
    fireEvent.click(screen.getByTestId('adjust-save'));
    expect(client.recordCharge).not.toHaveBeenCalled();
    expect(screen.getByTestId('adjust-confirm').textContent).toContain(
      'Add ₹\u00a050.00 to what Meena Iyer owes?',
    );
    fireEvent.click(screen.getByTestId('adjust-confirm-confirm'));
    await waitFor(() => expect(client.recordCharge).toHaveBeenCalledTimes(1));
    expect(client.recordCharge.mock.calls[0][0]).toMatchObject({
      partyType: 'CUSTOMER',
      partyId: 'c-meena',
      amount: 50,
      sourceKey: expect.any(String) as string,
    });
    expect('txnDate' in (client.recordCharge.mock.calls[0][0] as object)).toBe(false);
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('a write-off starts with what is owed, needs a reason, and goes as an adjustment', async () => {
    route.params = { account: MEENA, kind: 'writeOff' };
    const client = fakeClient({ recordDetailedSettlement: async () => ({ id: 'e2' }) });
    renderScreen(<CreditAdjustScreen />, { client });
    expect((screen.getByTestId('adjust-amount-input') as HTMLInputElement).value).toBe('407.00');
    fireEvent.click(screen.getByTestId('adjust-save'));
    expect(screen.getByTestId('adjust-note-error').textContent).toBe(
      'Write why this is written off.',
    );
    fireEvent.change(screen.getByTestId('adjust-note-input'), { target: { value: 'Left town' } });
    fireEvent.click(screen.getByTestId('adjust-save'));
    fireEvent.click(screen.getByTestId('adjust-confirm-confirm'));
    await waitFor(() =>
      expect(client.recordDetailedSettlement.mock.calls[0][0]).toMatchObject({
        paymentMethod: 'ADJUSTMENT',
        amount: 407,
        note: 'Left town',
      }),
    );
  });
});

describe('credit detail and payment extras', () => {
  it('the owner gets Add a charge and Write off; a cashier does not', async () => {
    route.params = { account: MEENA };
    const client = fakeClient({ creditAccounts: async () => [MEENA] });
    const first = renderScreen(<CreditDetailScreen />, { client });
    fireEvent.click(await screen.findByTestId('credit-detail-write-off'));
    expect(navigation.navigate).toHaveBeenCalledWith('CreditAdjust', {
      account: MEENA,
      kind: 'writeOff',
    });
    first.unmount();
    renderScreen(<CreditDetailScreen />, {
      client,
      state: { phase: 'ready', user: USER, shop: { ...SHOP, role: 'CASHIER' } },
    });
    await screen.findByTestId('credit-detail-record');
    expect(screen.queryByTestId('credit-detail-adjust')).toBeNull();
  });

  it('a plain payment goes as before; a reference goes with the fuller request', async () => {
    route.params = { account: MEENA };
    const client = fakeClient({
      recordSettlement: async () => ({ id: 'e1' }),
      recordDetailedSettlement: async () => ({ id: 'e2' }),
    });
    renderScreen(<RecordPaymentScreen />, { client });
    fireEvent.click(screen.getByTestId('payment-method-UPI'));
    fireEvent.click(screen.getByTestId('payment-more-toggle'));
    fireEvent.change(screen.getByTestId('payment-reference-input'), {
      target: { value: 'UTR123' },
    });
    fireEvent.click(screen.getByTestId('payment-save'));
    await waitFor(() => expect(client.recordDetailedSettlement).toHaveBeenCalledTimes(1));
    expect(client.recordDetailedSettlement.mock.calls[0][0]).toMatchObject({
      paymentMethod: 'UPI',
      bankRef: 'UTR123',
      amount: 407,
    });
    expect(client.recordSettlement).not.toHaveBeenCalled();
  });
});
