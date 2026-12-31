import { describe, expect, it } from 'vitest';

import type { ShopDetail } from '../../api/contracts';
import {
  addressLine,
  detailRows,
  formOf,
  pinInput,
  profileErrors,
  shopKindLine,
  stateOptions,
  updateRequest,
} from './profileView';

const SHOP: ShopDetail = {
  shopId: 's1',
  name: 'Sharma General Store',
  contactPhone: '9876543210',
  contactEmail: null,
  gstinNo: '29ABCDE1234F1ZW',
  tagline: 'Fresh every day',
  location: {
    primaryAddress: '12 MG Road',
    state: 'Karnataka',
    city: 'Bengaluru',
    pin: '560001',
    country: 'India',
  },
  verticalId: 'grocery',
  shopType: 'RETAILER',
  status: 'ACTIVE',
  createdAt: '2025-03-04T05:00:00Z',
};

describe('shop profile', () => {
  it('rows with a value, in the web order', () => {
    expect(shopKindLine(SHOP)).toBe('Retailer · Grocery · Active');
    expect(addressLine(SHOP.location)).toBe('12 MG Road, Bengaluru, Karnataka 560001');
    expect(detailRows(SHOP).map((r) => [r.key, r.value])).toEqual([
      ['opened', '4\u00a0Mar\u00a02025'],
      ['phone', '9876543210'],
      ['gstin', '29ABCDE1234F1ZW'],
      ['address', '12 MG Road, Bengaluru, Karnataka 560001'],
    ]);
  });

  it('the form checks what the server checks; PIN is 6 digits', () => {
    expect(profileErrors({ ...formOf(SHOP), city: ' ', pin: '5600' })).toEqual({
      city: 'Enter the city.',
      pin: 'Enter the 6-digit PIN code.',
    });
    expect(profileErrors(formOf(SHOP))).toEqual({});
    expect(pinInput('560 001 9')).toBe('560001');
  });

  it('sends the tagline ("" clears it) and the whole address with the stored country', () => {
    expect(updateRequest({ ...formOf(SHOP), tagline: '  ' }, SHOP)).toEqual({
      tagline: '',
      location: {
        primaryAddress: '12 MG Road',
        secondaryAddress: null,
        city: 'Bengaluru',
        state: 'Karnataka',
        pin: '560001',
        country: 'India',
      },
    });
    expect(
      updateRequest(formOf({ ...SHOP, location: null }), { ...SHOP, location: null }).location
        ?.country,
    ).toBe('IND');
  });
});

describe('state picker', () => {
  it('lists the states by name and keeps a state saved in other words', () => {
    const plain = stateOptions('Karnataka');
    expect(plain.some((o) => o.value === 'Karnataka')).toBe(true);
    expect(plain[0].value).not.toBe('Karnataka');
    expect(stateOptions('KA')[0]).toEqual({ value: 'KA', label: 'KA' });
    expect(stateOptions('').length).toBe(stateOptions('karnataka').length);
  });
});
