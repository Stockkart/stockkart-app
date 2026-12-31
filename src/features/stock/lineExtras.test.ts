import { describe, expect, it } from 'vitest';

import {
  emptyExtras,
  extrasEmpty,
  extrasFromItem,
  extrasToItem,
  NO_OFFER,
  offerProblems,
  rateProblems,
  type LineExtras,
} from './lineExtras';
import { labelCodes, labelListText } from './labelShare';
import { emptyLine, itemToLine, lineToItem } from './stockDraft';

const extras = (over: Partial<LineExtras>): LineExtras => ({ ...emptyExtras(), ...over });
const OPTIONS = { pricing: 'retail' as const, reminders: false };

describe('offers', () => {
  it('free pieces need whole numbers and at least one free piece', () => {
    expect(offerProblems({ ...NO_OFFER, kind: 'free', payFor: '10', free: '2' }, 'buy')).toEqual(
      {},
    );
    expect(offerProblems({ ...NO_OFFER, kind: 'free', payFor: '1.5', free: '0' }, 'buy')).toEqual({
      payFor: 'offer.payForWhole',
      free: 'offer.freeNeeded',
    });
  });

  it('a vendor percentage is 0 to 100; a customer one may be negative', () => {
    const offer = { ...NO_OFFER, kind: 'percent' as const, percent: '-5' };
    expect(offerProblems(offer, 'buy')).toEqual({ percent: 'offer.percentRange' });
    expect(offerProblems(offer, 'sell')).toEqual({});
    expect(offerProblems({ ...offer, percent: '101' }, 'sell')).toEqual({
      percent: 'offer.percentRange',
    });
    expect(offerProblems({ ...NO_OFFER, extraDiscount: '120' }, 'buy')).toEqual({
      extraDiscount: 'offer.discountRange',
    });
  });

  it("sends the server's scheme fields for each side", () => {
    expect(
      extrasToItem(
        extras({
          buy: { kind: 'free', payFor: '10', free: '2', percent: '', extraDiscount: '1.5' },
          sell: { ...NO_OFFER, kind: 'percent', percent: '5' },
        }),
        OPTIONS,
      ),
    ).toEqual({
      purchaseSchemeType: 'FIXED_UNITS',
      purchaseSchemePayFor: 10,
      purchaseSchemeFree: 2,
      purchaseAdditionalDiscount: 1.5,
      schemeType: 'PERCENTAGE',
      schemePercentage: 5,
    });
  });

  it('a half-typed offer is not sent at all', () => {
    expect(
      extrasToItem(extras({ buy: { ...NO_OFFER, kind: 'free', payFor: '10', free: '' } }), OPTIONS),
    ).toEqual({});
  });
});

describe('other rates', () => {
  it('each rate needs a name once and a price', () => {
    expect(
      rateProblems([
        { name: 'Wholesale', price: '90' },
        { name: '', price: '80' },
        { name: 'Hospital', price: '' },
        { name: 'wholesale', price: '70' },
      ]),
    ).toEqual([undefined, 'rate.nameNeeded', 'rate.priceNeeded', 'rate.nameTwice']);
  });

  it('go only for shops that price with PTR and MRP, with a default that names one of them', () => {
    const typed = extras({
      rates: [{ name: 'Wholesale', price: '90' }],
      defaultRate: 'Wholesale',
    });
    expect(extrasToItem(typed, OPTIONS)).toEqual({});
    expect(extrasToItem(typed, { pricing: 'full', reminders: false })).toEqual({
      rates: [{ name: 'Wholesale', price: 90 }],
      defaultRate: 'Wholesale',
    });
    expect(
      extrasToItem({ ...typed, defaultRate: 'Gone' }, { pricing: 'full', reminders: false }),
    ).toEqual({ rates: [{ name: 'Wholesale', price: 90 }] });
  });
});

describe('reminders', () => {
  const typed = extras({ reminders: [{ day: '2027-03-01', note: ' Check stock ' }] });

  it('go with the stock save only; the end is the expiry when the batch has one', () => {
    expect(extrasToItem(typed, OPTIONS)).toEqual({});
    expect(extrasToItem(typed, { pricing: 'retail', reminders: true })).toEqual({
      customReminders: [
        {
          reminderAt: '2027-03-01T00:00:00Z',
          endDate: '2027-03-01T00:00:00Z',
          notes: 'Check stock',
        },
      ],
    });
    expect(
      extrasToItem(typed, { pricing: 'retail', reminders: true, expiryDay: '2027-06-30' })
        .customReminders?.[0].endDate,
    ).toBe('2027-06-30T00:00:00Z');
  });
});

describe('round trip through a line', () => {
  const ctx = { pricing: 'full' as const, fields: [], businessType: 'MEDICAL' };

  it('an estimate line made on the computer keeps its offer, rates and carried fields', () => {
    const item = {
      name: 'Dolo 650',
      count: 12,
      costPrice: 20,
      priceToRetail: 25,
      maximumRetailPrice: 30,
      purchaseSchemeType: 'FIXED_UNITS' as const,
      purchaseSchemePayFor: 10,
      purchaseSchemeFree: 2,
      saleAdditionalDiscount: 3,
      rates: [{ name: 'Hospital', price: 22 }],
      defaultRate: 'Hospital',
      description: 'Strip of 15',
      itemType: 'COSTLY',
      thresholdCount: 5,
    };
    const line = itemToLine(item, ctx);
    expect(line.extras?.buy).toMatchObject({ kind: 'free', payFor: '10', free: '2' });
    expect(line.extras?.sell.extraDiscount).toBe('3');
    expect(line.carry).toEqual({
      description: 'Strip of 15',
      itemType: 'COSTLY',
      thresholdCount: 5,
    });
    expect(lineToItem(line, ctx)).toMatchObject({
      purchaseSchemeType: 'FIXED_UNITS',
      purchaseSchemePayFor: 10,
      purchaseSchemeFree: 2,
      saleAdditionalDiscount: 3,
      rates: [{ name: 'Hospital', price: 22 }],
      defaultRate: 'Hospital',
      description: 'Strip of 15',
      itemType: 'COSTLY',
      thresholdCount: 5,
    });
  });

  it('a plain line has no extras and sends none', () => {
    expect(extrasFromItem({})).toBeUndefined();
    expect(extrasEmpty(undefined)).toBe(true);
    const item = lineToItem({ ...emptyLine(), name: 'Maggi', count: '2', cost: '10' }, ctx);
    expect('purchaseSchemeType' in item).toBe(false);
    expect('customReminders' in item).toBe(false);
  });
});

describe('barcode list', () => {
  it('lists each code once with what the server knows about it', () => {
    expect(labelCodes(['A1', ' ', null, 'A1', 'B2'])).toEqual(['A1', 'B2']);
    expect(
      labelListText('Sharma Store', ['A1', 'B2'], [{ code: 'A1', name: 'Maggi', price: 14 }]),
    ).toBe('Barcodes · Sharma Store\n\nMaggi · ₹\u00a014.00\nA1\n\nB2');
  });
});
