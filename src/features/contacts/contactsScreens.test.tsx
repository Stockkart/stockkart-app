import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ServerRefusal } from '../../api/transport';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import type { CreditAccount, CustomerFull, VendorFull } from '../../api/contracts';
import { RecordPaymentScreen } from '../credit/RecordPaymentScreen';
import { CustomerDetailScreen } from './CustomerDetailScreen';
import { CustomerFormScreen } from './CustomerFormScreen';
import { CustomersScreen } from './CustomersScreen';
import { VendorDetailScreen } from './VendorDetailScreen';
import { VendorFormScreen } from './VendorFormScreen';
import { VendorsScreen } from './VendorsScreen';

const MEENA: CustomerFull = {
  customerId: 'c1',
  name: 'Meena Iyer',
  phone: '9812345678',
  partyType: 'RETAILER',
  gstin: '29ABCDE1234F1ZW',
};

const VENDOR: VendorFull = {
  vendorId: 'v1',
  name: 'Karnataka Traders',
  contactPhone: '9844001122',
  postalAddress: { stateCode: '29' },
};

const account = (over: Partial<CreditAccount>): CreditAccount => ({
  id: 'a1',
  partyType: 'CUSTOMER',
  partyId: 'c1',
  partyDisplayName: 'Meena Iyer',
  currentBalance: 450,
  ...over,
});

const planRefusal = () =>
  new ServerRefusal(402, 'Your plan does not include CREDIT_BALANCE. Upgrade to unlock it.');

describe('customers', () => {
  it('lists customers (no general one) with what they owe, and searches', async () => {
    const client = fakeClient({
      customerList: async () => ({
        data: [MEENA, { customerId: 'g', name: 'Walk-in', phone: null, isGeneral: true }],
        page: 0,
        limit: 30,
        total: 2,
        totalPages: 1,
      }),
      creditAccounts: async () => [account({})],
    });
    renderScreen(<CustomersScreen />, { client });
    expect(await screen.findByTestId('customers-row-c1')).toBeTruthy();
    expect(screen.queryByTestId('customers-row-g')).toBeNull();
    expect((await screen.findByTestId('customers-row-c1-amount')).textContent).toContain('450.00');
    expect(screen.getByTestId('customers-row-c1-amount-line').textContent).toBe('Owes you');
    expect(screen.getByTestId('customers-row-c1').textContent).toContain('Retailer');
    fireEvent.change(screen.getByTestId('customers-search'), { target: { value: 'mee(' } });
    await waitFor(() => expect(client.customerList).toHaveBeenCalledWith('mee(', 0, 30));
    fireEvent.click(screen.getByTestId('customers-row-c1'));
    expect(navigation.navigate).toHaveBeenCalledWith('CustomerDetail', { customer: MEENA });
  });

  it('hides the money when the plan has no credit', async () => {
    const client = fakeClient({
      customerList: async () => ({ data: [MEENA], page: 0, limit: 30, total: 1, totalPages: 1 }),
      creditAccounts: async () => {
        throw planRefusal();
      },
    });
    renderScreen(<CustomersScreen />, { client });
    expect(await screen.findByTestId('customers-row-c1')).toBeTruthy();
    expect(screen.queryByTestId('customers-row-c1-amount')).toBeNull();
  });

  it('detail: balance, and Sell to this customer puts them on the bill and opens Sell', async () => {
    route.params = { customer: MEENA };
    const bill = {
      purchaseId: 'p1',
      items: [],
      subTotal: 0,
      taxTotal: 0,
      grandTotal: 0,
      status: 'CREATED',
    };
    const client = fakeClient({
      creditAccounts: async () => [account({})],
      createBill: async () => bill,
      changeBill: async () => ({ ...bill, customerId: 'c1' }),
    });
    renderScreen(<CustomerDetailScreen />, { client });
    expect((await screen.findByTestId('customer-detail-balance-amount')).textContent).toContain(
      '450.00',
    );
    expect(screen.getByTestId('customer-detail-info').textContent).toContain('29ABCDE1234F1ZW');
    fireEvent.click(screen.getByTestId('customer-detail-sell'));
    await waitFor(() =>
      expect(navigation.navigate).toHaveBeenCalledWith('Main', { screen: 'Sell' }),
    );
    expect(client.changeBill).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: 'c1', customerName: 'Meena Iyer', items: [] }),
    );
    fireEvent.click(screen.getByTestId('customer-detail-credit'));
    expect(navigation.navigate).toHaveBeenCalledWith('CreditDetail', { account: account({}) });
  });

  it('form: checks first, then creates and opens the new customer', async () => {
    const client = fakeClient({ createCustomer: async () => ({ ...MEENA, customerId: 'c9' }) });
    renderScreen(<CustomerFormScreen />, { client });
    fireEvent.click(screen.getByTestId('customer-form-save'));
    expect(screen.getByTestId('customer-form').textContent).toContain('Enter the name.');
    expect(client.createCustomer).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('customer-form-name-input'), {
      target: { value: 'Ravi' },
    });
    fireEvent.change(screen.getByTestId('customer-form-phone-input'), {
      target: { value: '9812345670' },
    });
    fireEvent.click(screen.getByTestId('customer-form-save'));
    await waitFor(() =>
      expect(client.createCustomer).toHaveBeenCalledWith({
        name: 'Ravi',
        phone: '9812345670',
        partyType: 'CONSUMER',
      }),
    );
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('CustomerDetail', {
        customer: { ...MEENA, customerId: 'c9' },
      }),
    );
  });

  it('form: an edit sends what changed and shows a refusal word for word', async () => {
    route.params = { customer: MEENA };
    const client = fakeClient({
      updateCustomer: async () => {
        throw new ServerRefusal(400, 'GSTIN: check character does not match');
      },
    });
    renderScreen(<CustomerFormScreen />, { client });
    fireEvent.change(screen.getByTestId('customer-form-phone-input'), {
      target: { value: '9812345671' },
    });
    fireEvent.click(screen.getByTestId('customer-form-save'));
    await waitFor(() =>
      expect(client.updateCustomer).toHaveBeenCalledWith('c1', { phone: '9812345671' }),
    );
    expect((await screen.findByTestId('customer-form-error')).textContent).toContain(
      'GSTIN: check character does not match',
    );
  });
});

describe('vendors', () => {
  it('All lists vendors with what you owe; You owe lists owed vendors only', async () => {
    const client = fakeClient({
      vendorList: async () => ({
        data: [VENDOR, { vendorId: 'v2', name: 'Mumbai Wholesale' }],
        page: 0,
        limit: 30,
        total: 2,
        totalPages: 1,
      }),
      creditAccounts: async () => [
        account({ id: 'a2', partyType: 'VENDOR', partyId: 'v1', currentBalance: 12400 }),
        account({}),
      ],
    });
    renderScreen(<VendorsScreen />, { client });
    expect((await screen.findByTestId('vendors-row-v1-amount')).textContent).toContain('12,400.00');
    expect(screen.queryByTestId('vendors-row-v2-amount')).toBeNull();
    expect(screen.getByTestId('vendors-row-v2')).toBeTruthy();
    fireEvent.click(screen.getByTestId('vendors-view-owe'));
    expect(screen.queryByTestId('vendors-row-v2')).toBeNull();
    expect(screen.getByTestId('vendors-row-v1')).toBeTruthy();
    fireEvent.click(screen.getByTestId('vendors-row-v1'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorDetail', {
      vendorId: 'v1',
      name: 'Meena Iyer',
    });
  });

  it('detail: what you owe, entries in vendor words, Pay vendor opens record payment', async () => {
    route.params = { vendorId: 'v1', name: 'Karnataka Traders' };
    const owed = account({ id: 'a2', partyType: 'VENDOR', partyId: 'v1', currentBalance: 12400 });
    const client = fakeClient({
      vendorFull: async () => VENDOR,
      creditAccounts: async () => [owed],
      creditEntries: async () => ({
        entries: [
          {
            id: 'e1',
            entryType: 'SETTLEMENT',
            direction: 'DECREASE_DUE',
            amount: 3000,
            balanceAfter: 12400,
            createdAt: '2026-12-02T10:00:00Z',
          },
        ],
        page: 0,
        size: 10,
        totalItems: 1,
        totalPages: 1,
      }),
    });
    renderScreen(<VendorDetailScreen />, { client });
    expect((await screen.findByTestId('vendor-detail-balance-amount')).textContent).toContain(
      '12,400.00',
    );
    expect((await screen.findByTestId('vendor-detail-entries')).textContent).toContain(
      'You paid them',
    );
    fireEvent.click(screen.getByTestId('vendor-detail-pay'));
    expect(navigation.navigate).toHaveBeenCalledWith('RecordPayment', { account: owed });
    fireEvent.click(screen.getByTestId('vendor-detail-money'));
    expect(navigation.navigate).toHaveBeenCalledWith('VendorMoney');
  });

  it('detail without credit in the plan: contact parts only, no Pay vendor', async () => {
    route.params = { vendorId: 'v1' };
    const client = fakeClient({
      vendorFull: async () => VENDOR,
      creditAccounts: async () => {
        throw planRefusal();
      },
    });
    renderScreen(<VendorDetailScreen />, { client });
    expect(await screen.findByTestId('vendor-detail-info')).toBeTruthy();
    expect(screen.getByTestId('vendor-detail-name').textContent).toBe(VENDOR.name);
    expect(screen.queryByTestId('vendor-detail-balance-amount')).toBeNull();
    // The phone has these screens now: no "on the computer" rows.
    fireEvent.click(screen.getByTestId('vendor-detail-return'));
    expect(navigation.navigate).toHaveBeenCalledWith('ReturnToVendor');
    expect(screen.queryByTestId('vendor-detail-pay')).toBeNull();
  });

  it('Pay vendor reads in vendor words and posts a VENDOR settlement once', async () => {
    route.params = {
      account: account({ id: '', partyType: 'VENDOR', partyId: 'v1', currentBalance: 100 }),
    };
    let calls = 0;
    const client = fakeClient({
      recordSettlement: async () => {
        calls += 1;
        return new Promise(() => undefined);
      },
    });
    renderScreen(<RecordPaymentScreen />, { client });
    expect(screen.getByTestId('payment').textContent).toContain('You owe Meena Iyer');
    fireEvent.change(screen.getByTestId('payment-amount-input'), { target: { value: '150' } });
    expect(screen.getByTestId('payment').textContent).toContain('stays with the vendor');
    fireEvent.click(screen.getByTestId('payment-save'));
    fireEvent.click(screen.getByTestId('payment-save'));
    await waitFor(() => expect(calls).toBe(1));
    expect(client.recordSettlement).toHaveBeenCalledWith(
      expect.objectContaining({ partyType: 'VENDOR', partyId: 'v1', amount: 150 }),
    );
  });

  it('form: a new vendor needs a state without a GSTIN, then saves and opens', async () => {
    const client = fakeClient({ createVendor: async () => ({ vendorId: 'v9', name: 'Ravi' }) });
    renderScreen(<VendorFormScreen />, { client });
    fireEvent.change(screen.getByTestId('vendor-form-name-input'), { target: { value: 'Ravi' } });
    fireEvent.change(screen.getByTestId('vendor-form-phone-input'), {
      target: { value: '9812345678' },
    });
    fireEvent.click(screen.getByTestId('vendor-form-save'));
    expect(screen.getByTestId('vendor-form').textContent).toContain('Choose the state');
    fireEvent.change(screen.getByTestId('vendor-form-gstin-input'), {
      target: { value: '29ABCDE1234F1ZW' },
    });
    fireEvent.click(screen.getByTestId('vendor-form-save'));
    await waitFor(() =>
      expect(client.createVendor).toHaveBeenCalledWith({
        name: 'Ravi',
        contactPhone: '9812345678',
        gstinUin: '29ABCDE1234F1ZW',
        postalAddress: { stateCode: '29' },
      }),
    );
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('VendorDetail', {
        vendorId: 'v9',
        name: 'Ravi',
      }),
    );
  });
});
