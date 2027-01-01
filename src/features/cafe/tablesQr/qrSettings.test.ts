import { describe, expect, it } from 'vitest';

import type { CafeQrSettings } from '../../../api/cafeTableContracts';
import {
  draftOf,
  guestsLine,
  hasUpi,
  inputOf,
  qrSummary,
  sameSettings,
  settingsProblems,
  timingLine,
  UPI_ID,
} from './qrSettings';

const SAVED: CafeQrSettings = {
  enabled: true,
  paymentTiming: 'PAY_LAST',
  showUpi: false,
  upiId: null,
  upiQrImageUrl: null,
  updatedAt: null,
};

describe('guest ordering settings', () => {
  it('reads a saved document; a missing "many guests" means allowed', () => {
    expect(draftOf(SAVED)).toEqual({
      enabled: true,
      paymentTiming: 'PAY_LAST',
      multipleCustomersPerTable: true,
      showUpi: false,
      upiId: '',
      upiQrImageUrl: null,
      upiQrPhotoKey: null,
    });
    expect(draftOf({ ...SAVED, multipleCustomersPerTable: false }).multipleCustomersPerTable).toBe(
      false,
    );
  });

  it('sends the whole document, the UPI id trimmed and empty as null', () => {
    const draft = { ...draftOf(SAVED), upiId: '  shop@okaxis ' };
    expect(inputOf(draft)).toEqual({
      enabled: true,
      paymentTiming: 'PAY_LAST',
      showUpi: false,
      upiId: 'shop@okaxis',
      upiQrImageUrl: null,
      upiQrPhotoKey: null,
      multipleCustomersPerTable: true,
    });
    expect(inputOf({ ...draft, upiId: '   ' }).upiId).toBeNull();
  });

  it('takes the UPI ids the server takes', () => {
    for (const ok of ['shop@okaxis', 'sharma.cafe-1@ybl', '98765_43210@upi']) {
      expect(UPI_ID.test(ok), ok).toBe(true);
    }
    for (const bad of ['shop', 's@okaxis', 'shop@1bank', 'shop@ok.axis', 'shop @okaxis', '@ybl']) {
      expect(UPI_ID.test(bad), bad).toBe(false);
    }
  });

  it('finds what the server would refuse', () => {
    const draft = draftOf(SAVED);
    expect(settingsProblems(draft)).toEqual({});
    expect(settingsProblems({ ...draft, upiId: 'shop' })).toEqual({
      upiId: 'UPI id looks wrong, expected something like shop@okaxis',
    });
    expect(settingsProblems({ ...draft, showUpi: true })).toEqual({
      upi: 'Add a UPI id or a scanner picture to show it.',
    });
    expect(settingsProblems({ ...draft, showUpi: true, upiId: 'shop@okaxis' })).toEqual({});
    expect(settingsProblems({ ...draft, showUpi: true, upiQrPhotoKey: 'k' })).toEqual({});
    expect(hasUpi({ ...draft, upiQrImageUrl: 'https://x.test/a.png' })).toBe(true);
  });

  it('knows an unchanged form, whatever the spaces', () => {
    const draft = draftOf({ ...SAVED, upiId: 'shop@okaxis' });
    expect(sameSettings(draft, { ...draft, upiId: ' shop@okaxis ' })).toBe(true);
    expect(sameSettings(draft, { ...draft, enabled: false })).toBe(false);
    expect(sameSettings(draft, { ...draft, upiQrPhotoKey: 'k' })).toBe(false);
  });

  it('says it in one line, in the desktop words', () => {
    expect(qrSummary({ ...SAVED, enabled: false })).toBe(
      'Off: guests cannot order from their phone',
    );
    expect(qrSummary(SAVED).replace(/\u00a0/g, ' ')).toBe(
      'On · Pay last · Many guests a table · UPI hidden',
    );
    expect(
      qrSummary({
        enabled: true,
        paymentTiming: 'PAY_FIRST',
        multipleCustomersPerTable: false,
        showUpi: true,
      }).replace(/\u00a0/g, ' '),
    ).toBe('On · Pay first · One guest a table · UPI shown');
  });

  it('explains each choice in one plain line', () => {
    expect(timingLine('PAY_FIRST')).toBe('The kitchen ticket waits until you confirm the payment.');
    expect(timingLine('PAY_LAST')).toBe('Guests pay at the counter after eating.');
    expect(guestsLine(true)).toBe('Each guest who scans gets their own bill.');
    expect(guestsLine(false)).toBe('Only the first guest can order until their bill is done.');
  });
});
