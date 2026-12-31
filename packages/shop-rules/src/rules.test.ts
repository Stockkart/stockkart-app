import { describe, expect, it } from 'vitest';

import {
  daysBetween,
  findUnit,
  hsnShapeOk,
  isRegistrationField,
  packagingProblem,
  purchaseDateOk,
  roundMoney,
  sanitizeHsn,
  stockItemProblems,
  vendorPaymentFields,
  type PackagingUnit,
  type SchemaField,
  type StockItemContext,
  type StockItemRequest,
} from './index';

const PCS: PackagingUnit = {
  uqc: 'PCS',
  label: 'PIECES',
  sellUnitRule: 'FRACTIONAL_BASE',
  defaultPackUqc: 'BOX',
  allowsUnitsPerPack: true,
};
const BOX: PackagingUnit = {
  uqc: 'BOX',
  label: 'BOX',
  sellUnitRule: 'FRACTIONAL_BASE',
  defaultPackUqc: 'BOX',
  allowsUnitsPerPack: true,
};
const MLT: PackagingUnit = {
  uqc: 'MLT',
  label: 'MILLILITRE',
  sellUnitRule: 'PACK_ONLY',
  defaultPackUqc: 'BTL',
  allowsUnitsPerPack: true,
};
const BAG: PackagingUnit = {
  uqc: 'BAG',
  label: 'BAGS',
  sellUnitRule: 'FRACTIONAL_BASE',
  defaultPackUqc: null,
  allowsUnitsPerPack: false,
};
const UNITS = [PCS, BOX, MLT, BAG];

const BATCH: SchemaField = {
  key: 'batchNo',
  type: 'string',
  storage: 'extension',
  showIn: ['registration'],
  validation: { maxLength: 4 },
};
const EXPIRY: SchemaField = {
  key: 'expiryDate',
  type: 'date',
  storage: 'extension',
  showIn: ['registration'],
  validation: { notPastOnCreate: true },
};
const COMPANY: SchemaField = {
  key: 'companyName',
  type: 'string',
  storage: 'core',
  required: true,
  showIn: ['registration'],
};

const ctx = (over: Partial<StockItemContext> = {}): StockItemContext => ({
  pricing: 'retail',
  units: UNITS,
  fields: [],
  today: '2026-12-31',
  ...over,
});

const GOOD: StockItemRequest = {
  name: 'Maggi',
  count: 10,
  baseUnit: 'PCS',
  costPrice: 11,
  sellingPrice: 14,
  priceToRetail: 0,
  maximumRetailPrice: 0,
  hsn: '1902',
  sgst: '2.5',
  cgst: '2.5',
};

const codes = (item: StockItemRequest, c = ctx()) => stockItemProblems(item, c).map((p) => p.code);

describe('stockItemProblems', () => {
  it('a complete retail line has no problems', () => {
    expect(codes(GOOD)).toEqual([]);
  });

  it('name and a whole positive count are required', () => {
    expect(codes({ ...GOOD, name: ' ', count: 0 })).toEqual([
      'item.nameRequired',
      'item.countPositive',
    ]);
    expect(codes({ ...GOOD, count: 1.5 })).toEqual(['item.countWhole']);
  });

  it('prices depend on how the shop enters them', () => {
    expect(codes({ ...GOOD, sellingPrice: 0 })).toEqual(['item.sellingPositive']);
    expect(codes({ ...GOOD, sellingPrice: undefined }, ctx({ pricing: 'simple' }))).toEqual([]);
    expect(codes(GOOD, ctx({ pricing: 'full' }))).toEqual(['item.ptrPositive', 'item.mrpPositive']);
    expect(codes({ ...GOOD, maximumRetailPrice: -1 })).toContain('item.priceNegative');
  });

  it('a GST line needs GST and an HSN of 4, 6 or 8 digits; an estimate-only line carries none', () => {
    expect(codes({ ...GOOD, sgst: '', cgst: '' })).toEqual(['item.gstRequired']);
    expect(codes({ ...GOOD, sgst: '0', cgst: '0' })).toEqual([]);
    expect(codes({ ...GOOD, hsn: '' })).toEqual(['item.hsnRequired']);
    expect(codes({ ...GOOD, hsn: '19021' })).toEqual(['item.hsnShape']);
    expect(codes({ ...GOOD, billingMode: 'BASIC' })).toEqual(['item.basicNoGst']);
    expect(
      codes({ ...GOOD, billingMode: 'BASIC', sgst: undefined, cgst: undefined, hsn: null }),
    ).toEqual([]);
  });

  it('checks the pack against the unit', () => {
    expect(codes({ ...GOOD, baseUnit: 'BOX', unitsPerPack: 10 })).toEqual(['packaging.selfPack']);
    expect(codes({ ...GOOD, baseUnit: 'MLT' })).toEqual(['packaging.needsPack']);
    expect(codes({ ...GOOD, baseUnit: 'MLT', unitsPerPack: 100 })).toEqual([]);
    expect(codes({ ...GOOD, baseUnit: 'BAG', unitsPerPack: 5 })).toEqual(['packaging.noPack']);
    expect(codes({ ...GOOD, baseUnit: undefined })).toEqual(['packaging.unitMissing']);
    expect(codes({ ...GOOD, baseUnit: 'XYZ', unitsPerPack: 4 })).toEqual([]);
  });

  it('checks vertical fields where they live', () => {
    const c = ctx({ fields: [BATCH, EXPIRY, COMPANY] });
    expect(codes(GOOD, c)).toEqual(['item.fieldRequired']);
    expect(
      codes(
        {
          ...GOOD,
          companyName: 'Nestle',
          verticalFields: { batchNo: 'B12345', expiryDate: '2026-12-01T00:00:00Z' },
        },
        c,
      ),
    ).toEqual(['item.fieldTooLong', 'item.datePast']);
    expect(
      codes(
        {
          ...GOOD,
          companyName: 'Nestle',
          verticalFields: { batchNo: 'B1', expiryDate: '2027-03-31T00:00:00Z' },
        },
        c,
      ),
    ).toEqual([]);
  });
});

describe('packaging, HSN, dates, money', () => {
  it('finds units case-insensitively', () => {
    expect(findUnit(UNITS, ' pcs ')).toBe(PCS);
    expect(findUnit(UNITS, '')).toBeNull();
    expect(packagingProblem(PCS, 12)).toBeNull();
  });

  it('HSN input keeps 8 digits', () => {
    expect(sanitizeHsn('19-02 ab 345678')).toBe('19023456');
    expect(hsnShapeOk('190230')).toBe(true);
    expect(hsnShapeOk('190')).toBe(false);
  });

  it('a purchase date is within 30 days of today', () => {
    expect(daysBetween('2026-12-01', '2026-12-31')).toBe(30);
    expect(purchaseDateOk('2026-12-01', '2026-12-31')).toBe(true);
    expect(purchaseDateOk('2026-11-30', '2026-12-31')).toBe(false);
    expect(purchaseDateOk('2027-01-30', '2026-12-31')).toBe(true);
  });

  it('rounds money to paise', () => {
    expect(roundMoney(10.005)).toBe(10.01);
    expect(roundMoney(-2.345)).toBe(-2.35);
    expect(roundMoney(Number.NaN)).toBe(0);
  });

  it('registration fields are extension fields plus company and item type', () => {
    expect(isRegistrationField(BATCH)).toBe(true);
    expect(isRegistrationField(COMPANY)).toBe(true);
    expect(isRegistrationField({ key: 'name', type: 'string', storage: 'core' })).toBe(false);
    expect(isRegistrationField({ ...BATCH, showIn: ['scan-sell'] })).toBe(false);
  });
});

describe('vendorPaymentFields', () => {
  it('always sends what is paid now', () => {
    expect(vendorPaymentFields('CASH', 1180.5)).toEqual({
      paymentMethod: 'CASH',
      paidAmount: 1180.5,
    });
    expect(vendorPaymentFields('ONLINE', 100)).toEqual({
      paymentMethod: 'ONLINE',
      paidAmount: 100,
    });
    expect(vendorPaymentFields('CREDIT', 100)).toEqual({ paymentMethod: 'CREDIT', paidAmount: 0 });
    expect(vendorPaymentFields('PART_CASH', 100, 40)).toEqual({
      paymentMethod: 'CREDIT_CASH',
      paidAmount: 40,
    });
  });

  it('a part payment must be above zero and below the total', () => {
    expect(vendorPaymentFields('PART_CASH', 100, 0)).toBe('payment.partAmount');
    expect(vendorPaymentFields('PART_CASH', 100, null)).toBe('payment.partAmount');
    expect(vendorPaymentFields('PART_CASH', 100, 100)).toBe('payment.partTooMuch');
  });
});
