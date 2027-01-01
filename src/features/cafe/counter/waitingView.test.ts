import { describe, expect, it } from 'vitest';

import { waitingLine, waitingName } from './waitingView';

const plain = (text: string) => text.replace(/\u00a0/g, ' ');

describe('the counter waiting row', () => {
  it('is named by its token, else the customer, else "Paid bill"', () => {
    expect(waitingName({ tokenNo: ' 14 ', customerName: 'Meena' })).toBe('Token 14');
    expect(waitingName({ tokenNo: null, customerName: ' Meena ' })).toBe('Meena');
    expect(waitingName({ tokenNo: '', customerName: null })).toBe('Paid bill');
  });

  it('reads amount, how it was paid, when, and the dishes', () => {
    expect(
      plain(
        waitingLine({
          grandTotal: 45,
          paymentMethod: 'CASH',
          paidAt: '2026-12-31T05:35:00Z',
          itemCount: 3,
        }),
      ),
    ).toBe('₹ 45 · Cash · 11:05 am · 3 items');
  });

  it('one item, an amount with paise, a split payment, no time', () => {
    expect(
      plain(
        waitingLine({ grandTotal: 45.5, paymentMethod: 'CASH_ONLINE', paidAt: null, itemCount: 1 }),
      ),
    ).toBe('₹ 45.50 · Split · 1 item');
    expect(
      plain(waitingLine({ grandTotal: 120, paymentMethod: 'ONLINE', paidAt: null, itemCount: 2 })),
    ).toBe('₹ 120 · Online · 2 items');
    expect(
      plain(waitingLine({ grandTotal: 120, paymentMethod: null, paidAt: null, itemCount: 2 })),
    ).toBe('₹ 120 · 2 items');
  });
});
