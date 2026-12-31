import { describe, expect, it } from 'vitest';

import type { CreditAccount, CreditEntry, CustomerFull, VendorFull } from '../../api/contracts';
import {
  accountsByParty,
  addressLine,
  customerCreateBody,
  customerFormErrors,
  customerFormOf,
  customerUpdateBody,
  gstinState,
  owedVendors,
  pincodeInput,
  vendorBalanceView,
  vendorCreateBody,
  vendorEntryView,
  vendorFormErrors,
  vendorFormOf,
  vendorPayAccount,
  vendorUpdateBody,
} from './contactsView';

const GSTIN = '29ABCDE1234F1ZW';

const customer: CustomerFull = {
  customerId: 'c1',
  name: 'Meena Iyer',
  phone: '9812345678',
  email: null,
  gstin: null,
  postalAddress: { line1: '12 MG Road', city: 'Bengaluru', stateCode: '29', district: 'Urban' },
  pan: null,
  panNo: 'ABCDE1234F',
  partyType: 'CONSUMER',
};

describe('customer form', () => {
  it('runs the web checks: a name with letters, and one of phone, email, GSTIN, PAN or DL', () => {
    const empty = customerFormOf(null);
    expect(customerFormErrors(empty)).toEqual({
      name: 'Enter the name.',
      phone: 'Add a phone, or an email, GSTIN, PAN or DL in More details.',
    });
    expect(customerFormErrors({ ...empty, name: '12345', dlNo: 'KA-1' }).name).toBe(
      'The name needs letters, not only numbers.',
    );
    expect(customerFormErrors({ ...empty, name: 'Ravi', dlNo: 'KA-1' })).toEqual({});
    expect(customerFormErrors({ ...empty, name: 'Ravi', phone: '12' }).phone).toBe(
      'Enter a 10-digit mobile number.',
    );
    expect(
      customerFormErrors({ ...empty, name: 'Ravi', gstin: 'BAD', pincode: '56' }),
    ).toMatchObject({ gstin: expect.any(String), pincode: 'A pincode has 6 digits.' });
  });

  it('a new customer sends only what is filled; a valid GSTIN gives the state', () => {
    const form = {
      ...customerFormOf(null),
      name: ' Ravi ',
      phone: '+91 98123 45678',
      gstin: GSTIN,
    };
    expect(customerCreateBody(form)).toEqual({
      name: 'Ravi',
      partyType: 'CONSUMER',
      phone: '9812345678',
      gstin: GSTIN,
      postalAddress: { stateCode: '29' },
    });
    expect(gstinState('bad')).toBeNull();
    expect(pincodeInput('56a00123')).toBe('560012');
  });

  it('an edit sends only what changed, clears with a blank, keeps hidden address parts', () => {
    const form = customerFormOf(customer);
    expect(form.pan).toBe('ABCDE1234F');
    expect(customerUpdateBody(customer, form)).toEqual({});
    expect(customerUpdateBody(customer, { ...form, phone: '', email: 'm@x.in' })).toEqual({
      phone: '',
      email: 'm@x.in',
    });
    expect(customerUpdateBody(customer, { ...form, city: 'Mysuru' })).toEqual({
      postalAddress: { line1: '12 MG Road', city: 'Mysuru', stateCode: '29', district: 'Urban' },
    });
    // A blank name is never sent: the server would clear it.
    expect(customerUpdateBody(customer, { ...form, name: ' ' })).toEqual({});
  });

  it('writes an address the way the web lists it', () => {
    expect(
      addressLine({ line1: '12 MG Road', city: 'Pune', stateCode: '27', pincode: '411001' }),
    ).toBe('12 MG Road, Pune, Maharashtra - 411001');
    expect(addressLine(null, 'Old market')).toBe('Old market');
    expect(addressLine(null, null)).toBeNull();
  });
});

const vendor: VendorFull = {
  vendorId: 'v1',
  name: 'Karnataka Traders',
  contactPhone: '9844001122',
  gstinUin: null,
  postalAddress: { stateCode: '29', city: 'Mysuru' },
};

describe('vendor form', () => {
  it('needs a name, a phone or an email, and a GSTIN or a state', () => {
    expect(vendorFormErrors(vendorFormOf(null))).toEqual({
      name: 'Enter the vendor name.',
      phone: 'Add a phone, or an email in More details.',
      stateCode: 'Choose the state, so GST can be worked out.',
    });
    expect(
      vendorFormErrors({ ...vendorFormOf(null), name: 'Ravi', email: 'r@x.in', gstin: GSTIN }),
    ).toEqual({});
  });

  it('create sends the filled fields, edit only what changed', () => {
    const form = { ...vendorFormOf(null), name: 'Ravi', phone: '9812345678', stateCode: '27' };
    expect(vendorCreateBody(form)).toEqual({
      name: 'Ravi',
      contactPhone: '9812345678',
      postalAddress: { stateCode: '27' },
    });
    const editing = vendorFormOf(vendor);
    expect(vendorUpdateBody(vendor, editing)).toEqual({});
    expect(vendorUpdateBody(vendor, { ...editing, companyName: 'KT Pvt Ltd' })).toEqual({
      companyName: 'KT Pvt Ltd',
    });
  });
});

const account = (partyId: string, balance: number, partyType: 'CUSTOMER' | 'VENDOR' = 'VENDOR') =>
  ({
    id: `a-${partyId}`,
    partyType,
    partyId,
    partyDisplayName: partyId,
    currentBalance: balance,
  } as CreditAccount);

describe('vendor money', () => {
  it('a vendor balance above zero is what you owe; below zero you paid ahead', () => {
    expect(vendorBalanceView(12400)).toEqual({
      tone: 'owes',
      headline: 'You owe',
      amount: '₹\u00a012,400.00',
    });
    expect(vendorBalanceView(-300).headline).toBe('You paid ahead');
    expect(vendorBalanceView(0).headline).toBe('Settled');
  });

  it('"You owe" lists owed vendors, biggest first, no customers', () => {
    const list = owedVendors([
      account('small', 10),
      account('none', 0),
      account('ahead', -5),
      account('big', 900),
      account('cust', 500, 'CUSTOMER'),
    ]);
    expect(list.map((a) => a.partyId)).toEqual(['big', 'small']);
    expect(accountsByParty([account('v', 1), account('c', 2, 'CUSTOMER')], 'VENDOR').has('c')).toBe(
      false,
    );
  });

  it('entries read in vendor words', () => {
    const base = { id: 'e', balanceAfter: 0, createdAt: '2026-12-12T10:00:00Z' };
    expect(
      vendorEntryView({
        ...base,
        entryType: 'SETTLEMENT',
        direction: 'DECREASE_DUE',
        amount: 3000,
        paymentMethod: 'UPI',
      } as CreditEntry),
    ).toEqual({
      title: 'You paid them',
      line: '12\u00a0Dec\u00a02026\u00a0· UPI',
      amount: '₹\u00a03,000.00',
      tone: 'paid',
    });
    expect(
      vendorEntryView({
        ...base,
        entryType: 'CHARGE',
        direction: 'INCREASE_DUE',
        amount: 5,
      } as CreditEntry).title,
    ).toBe('You owe more');
  });

  it('paying a vendor with no account yet starts one at zero', () => {
    expect(vendorPayAccount(vendor, null)).toEqual({
      id: '',
      partyType: 'VENDOR',
      partyId: 'v1',
      partyDisplayName: 'Karnataka Traders',
      partyPhone: '9844001122',
      currentBalance: 0,
    });
    const own = account('v1', 40);
    expect(vendorPayAccount(vendor, own)).toBe(own);
  });
});
