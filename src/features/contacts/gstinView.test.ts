import { describe, expect, it } from 'vitest';

import type { GstinLookup } from '../../api/setupContracts';
import { canLookUpGstin, gstinFill, gstinLine, gstinRecordName } from './gstinView';

const record = (over: Partial<GstinLookup> = {}): GstinLookup => ({
  gstin: '29AAACK1234A1Z5',
  valid: true,
  verified: true,
  verificationAvailable: true,
  status: 'Active',
  legalName: 'Karnataka Traders Pvt Ltd',
  tradeName: 'Karnataka Traders',
  stateCode: '29',
  stateName: 'Karnataka',
  address: '12 MG Road',
  city: 'Bengaluru',
  pincode: '560001',
  ...over,
});

describe('gstinView', () => {
  it('the lookup needs the Taxes module, as the server does', () => {
    expect(canLookUpGstin({ taxes: true })).toBe(true);
    expect(canLookUpGstin({ taxes: false })).toBe(false);
    expect(canLookUpGstin(null)).toBe(false);
  });

  it('a verified record reads as the name and the state', () => {
    expect(gstinRecordName(record())).toBe(
      'Karnataka Traders Pvt Ltd (Karnataka Traders)\u00a0· Karnataka',
    );
    expect(gstinLine(record(), 'vendor')).toEqual({
      text: 'Karnataka Traders Pvt Ltd (Karnataka Traders)\u00a0· Karnataka',
      tone: 'success',
      usable: true,
    });
  });

  it("shows the server's reason for a GSTIN that is not valid", () => {
    expect(
      gstinLine(
        record({ valid: false, verified: false, problem: 'Check digit is wrong' }),
        'vendor',
      ),
    ).toEqual({ text: 'Check digit is wrong', tone: 'danger', usable: false });
  });

  it('says when the network is not set up or could not confirm', () => {
    expect(
      gstinLine(record({ verified: false, verificationAvailable: false }), 'vendor')?.usable,
    ).toBe(false);
    expect(gstinLine(record({ verified: false }), 'customer')?.text).toContain('could not confirm');
    expect(gstinLine(null, 'vendor')).toBeNull();
  });

  it('warns about a cancelled registration and a composition dealer, per side of the bill', () => {
    expect(gstinLine(record({ status: 'Cancelled' }), 'vendor')).toMatchObject({
      tone: 'warning',
      usable: true,
    });
    expect(gstinLine(record({ status: 'Cancelled' }), 'vendor')?.text).toContain(
      'GST credit on new bills from this vendor cannot be claimed',
    );
    expect(gstinLine(record({ taxpayerType: 'Composition' }), 'customer')?.text).toContain(
      'they cannot claim it back',
    );
  });

  it('"Use these details" fills the trade name and the address parts the record has', () => {
    expect(gstinFill(record())).toEqual({
      name: 'Karnataka Traders',
      line1: '12 MG Road',
      city: 'Bengaluru',
      pincode: '560001',
    });
    expect(gstinFill(record({ tradeName: null, address: null, city: ' ', pincode: '56' }))).toEqual(
      { name: 'Karnataka Traders Pvt Ltd' },
    );
  });
});
