import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { CreditAccount } from '../../api/contracts';
import { ServerRefusal } from '../../api/transport';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { CreditScreen } from './CreditScreen';
import { RecordPaymentScreen } from './RecordPaymentScreen';

const MEENA: CreditAccount = {
  id: 'acc-meena',
  partyType: 'CUSTOMER',
  partyId: 'c-meena',
  partyDisplayName: 'Meena Iyer',
  partyPhone: '9845012345',
  currentBalance: 407,
};
const ARJUN: CreditAccount = {
  ...MEENA,
  id: 'acc-arjun',
  partyId: 'c-arjun',
  partyDisplayName: 'Arjun Patel',
  currentBalance: 140,
};

describe('CreditScreen', () => {
  it('shows the total owed and the customers who owe, biggest first', async () => {
    const client = fakeClient({ creditAccounts: async () => [ARJUN, MEENA] });
    renderScreen(<CreditScreen />, { client, bill: false });
    await waitFor(() =>
      expect(screen.getByTestId('credit-total-value').textContent).toBe('₹\u00a0547.00'),
    );
    const rows = screen
      .getAllByTestId(/^credit-row-acc-[a-z]+$/)
      .map((r) => r.getAttribute('data-testid'));
    expect(rows).toEqual(['credit-row-acc-meena', 'credit-row-acc-arjun']);
    fireEvent.click(screen.getByTestId('credit-row-acc-meena'));
    expect(navigation.navigate).toHaveBeenCalledWith('CreditDetail', { account: MEENA });
  });

  it('a settled customer is folded under Settled, not listed under "owe you"', async () => {
    const settled = { ...MEENA, id: 'acc-zero', partyDisplayName: 'Farah Khan', currentBalance: 0 };
    const client = fakeClient({ creditAccounts: async () => [settled, ARJUN] });
    renderScreen(<CreditScreen />, { client, bill: false });
    expect(await screen.findByTestId('credit-row-acc-arjun')).toBeTruthy();
    expect(screen.getByTestId('credit-owing').textContent).not.toContain('Farah Khan');
    expect(screen.queryByTestId('credit-row-acc-zero')).toBeNull();
    expect(screen.getByTestId('credit-total-count').textContent).toBe('from 1 customer');
    fireEvent.click(screen.getByText('Settled'));
    expect(screen.getByTestId('credit-row-acc-zero').textContent).not.toContain('₹');
  });

  it('a customer who owes nothing gets no "owes you ₹ 0.00" prompt', () => {
    route.params = { account: { ...MEENA, currentBalance: 0 } };
    renderScreen(<RecordPaymentScreen />, { bill: false });
    const text = screen.getByTestId('payment').textContent ?? '';
    expect(text).toContain('Meena Iyer owes you nothing right now');
    expect(text).not.toContain('0.00');
  });

  it("a plan without credit shows the server's reason and where to renew", async () => {
    const client = fakeClient({
      creditAccounts: async () => {
        throw new ServerRefusal(402, 'Feature is not included in the current plan');
      },
    });
    renderScreen(<CreditScreen />, { client, bill: false });
    const notice = await screen.findByTestId('credit-error');
    expect(notice.textContent).toContain('Feature is not included in the current plan');
    expect(notice.textContent).toContain('My Plan');
  });
});

describe('RecordPaymentScreen', () => {
  it('fills the balance, posts the settlement with one retry-safe key, and goes back', async () => {
    route.params = { account: MEENA };
    const client = fakeClient({ recordSettlement: async () => ({}) });
    renderScreen(<RecordPaymentScreen />, { client, bill: false });
    expect((screen.getByTestId('payment-amount-input') as HTMLInputElement).value).toBe('407.00');
    fireEvent.click(screen.getByTestId('payment-method-UPI'));
    fireEvent.change(screen.getByTestId('payment-amount-input'), { target: { value: '200' } });
    fireEvent.click(screen.getByTestId('payment-save'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const sent = client.recordSettlement.mock.calls[0][0];
    expect(sent).toMatchObject({
      partyType: 'CUSTOMER',
      partyId: 'c-meena',
      partyDisplayName: 'Meena Iyer',
      partyPhone: '9845012345',
      amount: 200,
      paymentMethod: 'UPI',
    });
    expect(sent.sourceKey).toMatch(/^[0-9a-f]{32}$/);
  });

  it('refuses a bad amount and says when an amount is more than owed', () => {
    route.params = { account: MEENA };
    const { client } = renderScreen(<RecordPaymentScreen />, { bill: false });
    fireEvent.change(screen.getByTestId('payment-amount-input'), { target: { value: '500' } });
    expect(screen.getByTestId('payment-amount-helper').textContent).toContain(
      '₹\u00a093.00 more than they owe',
    );
    fireEvent.change(screen.getByTestId('payment-amount-input'), { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('payment-save'));
    expect(screen.getByTestId('payment-amount-error')).toBeTruthy();
    expect(client.recordSettlement).not.toHaveBeenCalled();
  });
});
