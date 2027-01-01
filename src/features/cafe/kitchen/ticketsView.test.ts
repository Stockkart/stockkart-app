import { describe, expect, it } from 'vitest';

import { stationName, ticketFileNo, ticketItems, ticketLine, ticketTitle } from './ticketsView';

const plain = (text: string) => text.replace(/\u00a0/g, ' ');

describe('a kitchen ticket row', () => {
  it('names the ticket and its station in plain words', () => {
    expect(plain(ticketTitle({ kotNo: 14, department: 'KITCHEN' }))).toBe('KOT 14 · Kitchen');
    expect(plain(ticketTitle({ kotNo: 4, department: 'COLD_BAR', orderType: 'TAKE_AWAY' }))).toBe(
      'KOT 4 · Cold bar · Take away',
    );
    expect(stationName('Tandoor')).toBe('Tandoor');
    expect(stationName('')).toBe('Kitchen');
  });

  it('says when it was written and how often it was printed again', () => {
    expect(plain(ticketLine({ createdAt: '2026-12-31T13:51:00Z', reprintCount: 2 }))).toBe(
      '7:21 pm · printed again ×2',
    );
    expect(plain(ticketLine({ createdAt: '2026-12-31T13:51:00Z' }))).toBe('7:21 pm');
    expect(ticketLine({ createdAt: null, reprintCount: 0 })).toBe('');
  });

  it('lists what it carried and names its files like the other tickets', () => {
    expect(
      ticketItems({
        lines: [
          { lineId: 'a', name: 'Masala Chai', quantity: 2 },
          { lineId: 'b', name: 'Paneer Tikka', quantity: 1 },
        ],
      }),
    ).toBe('2 × Masala Chai, 1 × Paneer Tikka');
    expect(ticketFileNo({ kotNo: 14, department: 'KITCHEN' })).toBe('14-KITCHEN');
    expect(ticketFileNo({ kotNo: 14, department: 'KITCHEN' }, true)).toBe('14-KITCHEN-reprint');
  });
});
