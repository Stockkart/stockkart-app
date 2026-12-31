import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { navigation } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { CustomerScreen, newCustomerStart } from './CustomerScreen';

const EMPTY = {
  purchaseId: 'p1',
  items: [],
  subTotal: 0,
  taxTotal: 0,
  grandTotal: 0,
  status: 'CREATED',
};

describe('CustomerScreen', () => {
  it('starts the new-customer form from what was searched', () => {
    expect(newCustomerStart('  ')).toEqual({ name: '', phone: '' });
    expect(newCustomerStart('98450 12345')).toEqual({ name: '', phone: '98450 12345' });
    expect(newCustomerStart('Meena')).toEqual({ name: 'Meena', phone: '' });
  });

  it('pins New customer, then Use this customer; a message goes when its field changes', async () => {
    const client = fakeClient({
      customers: async () => ({ data: [] }),
      createBill: async () => EMPTY,
      changeBill: async () => ({
        ...EMPTY,
        customerName: 'Farah Khan',
        customerPhone: '9886655443',
      }),
    });
    renderScreen(<CustomerScreen />, { client });
    expect(await screen.findByTestId('customer-none')).toBeTruthy();
    expect(screen.queryByTestId('customer-save')).toBeNull();
    fireEvent.click(screen.getByTestId('customer-new'));
    fireEvent.click(screen.getByTestId('customer-save'));
    expect(screen.getByTestId('customer-name-error').textContent).toBe('Enter the name.');
    expect(screen.getByTestId('customer-phone-error')).toBeTruthy();
    fireEvent.change(screen.getByTestId('customer-name-input'), {
      target: { value: 'Farah Khan' },
    });
    expect(screen.queryByTestId('customer-name-error')).toBeNull();
    expect(screen.getByTestId('customer-phone-error')).toBeTruthy();
    fireEvent.change(screen.getByTestId('customer-phone-input'), {
      target: { value: '9886655443' },
    });
    expect(screen.queryByTestId('customer-phone-error')).toBeNull();
    fireEvent.click(screen.getByTestId('customer-save'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });
});
