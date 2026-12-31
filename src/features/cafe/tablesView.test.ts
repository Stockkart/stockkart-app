import { describe, expect, it } from 'vitest';

import type { CafeBoardSession, CafeBoardTable } from '../../api/cafeContracts';
import { featureOn, filterCounts, matchesFilter, sessionLines } from './tablesView';

const session = (over: Partial<CafeBoardSession>): CafeBoardSession => ({
  groupId: 'g',
  purchaseId: null,
  billStatus: null,
  customerName: null,
  openedAt: null,
  amountDue: 0,
  amountPaid: 0,
  amountToReturn: 0,
  waitingCount: 0,
  stalledCount: 0,
  paidOnly: false,
  ...over,
});
const table = (id: string, sessions: CafeBoardSession[]): CafeBoardTable => ({
  id,
  name: id,
  active: true,
  sessions,
});

describe('tables view', () => {
  it('Dine In counts as on unless the server enforces plans and the plan lacks it', () => {
    expect(featureOn(null, 'CAFE_QR_ORDERING')).toBe(true);
    expect(
      featureOn({ planCode: 'X', features: [], enforcement: 'LOG_ONLY' }, 'CAFE_QR_ORDERING'),
    ).toBe(true);
    expect(
      featureOn({ planCode: 'X', features: [], enforcement: 'ENFORCE' }, 'CAFE_QR_ORDERING'),
    ).toBe(false);
    expect(
      featureOn(
        { planCode: 'X', features: ['CAFE_QR_ORDERING'], enforcement: 'ENFORCE' },
        'CAFE_QR_ORDERING',
      ),
    ).toBe(true);
  });

  it('filters and their counts come from board fields only', () => {
    const tables = [
      table('T1', []),
      table('T2', [session({ waitingCount: 1, amountDue: 280 })]),
      table('T3', [session({ amountDue: 420 })]),
      table('T4', [session({ paidOnly: true })]),
    ];
    expect(filterCounts(tables)).toEqual({ all: 4, needs: 1, pay: 2, free: 1 });
    expect(tables.filter((t) => matchesFilter(t, 'free')).map((t) => t.id)).toEqual(['T1']);
  });

  it('card lines, most urgent first', () => {
    expect(sessionLines(session({ waitingCount: 2, stalledCount: 1, amountDue: 50 }))).toEqual([
      { kind: 'new', count: 2 },
      { kind: 'notSent', count: 1 },
      { kind: 'toPay', amount: 50 },
    ]);
    expect(sessionLines(session({ amountToReturn: 20 }))).toEqual([
      { kind: 'toReturn', amount: 20 },
    ]);
    expect(sessionLines(session({ paidOnly: true }))).toEqual([{ kind: 'paidSeated' }]);
    expect(sessionLines(session({}))).toEqual([{ kind: 'open' }]);
  });
});
