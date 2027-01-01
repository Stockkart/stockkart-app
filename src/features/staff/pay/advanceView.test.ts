import { describe, expect, it } from 'vitest';

import type { Advance } from '../../../api/contracts';
import {
  advanceCounts,
  advanceMatches,
  advanceState,
  canCancelAdvance,
  statementKey,
  statementLabel,
} from './advanceView';

const advance = (extra: Partial<Advance> = {}): Advance => ({
  id: 'ad1',
  employeeId: 'e1',
  employeeCode: 'EMP-004',
  employeeName: 'Ravi',
  date: '2026-11-05',
  amount: 3000,
  monthlyDeduction: 1000,
  paidBy: 'CASH',
  note: null,
  status: 'ACTIVE',
  recovered: 0,
  outstanding: 3000,
  journalPosted: true,
  createdAt: null,
  ...extra,
});

describe('advances', () => {
  const owed = advance();
  const partly = advance({ id: 'ad2', recovered: 1000, outstanding: 2000 });
  const repaid = advance({ id: 'ad3', recovered: 3000, outstanding: 0 });
  const cancelled = advance({ id: 'ad4', status: 'CANCELLED', outstanding: 0 });

  it('sorts each advance into one chip', () => {
    expect(advanceState(owed)).toBe('OWED');
    expect(advanceState(repaid)).toBe('REPAID');
    expect(advanceState(cancelled)).toBe('CANCELLED');
    expect(advanceCounts([owed, partly, repaid, cancelled])).toEqual({
      ALL: 4,
      OWED: 2,
      REPAID: 1,
      CANCELLED: 1,
    });
    expect(advanceMatches(cancelled, 'ALL')).toBe(true);
    expect(advanceMatches(cancelled, 'OWED')).toBe(false);
    expect(advanceMatches(partly, 'OWED')).toBe(true);
  });

  it('can be cancelled only while active with nothing taken back', () => {
    expect(canCancelAdvance(owed)).toBe(true);
    expect(canCancelAdvance(partly)).toBe(false);
    expect(canCancelAdvance(repaid)).toBe(false);
    expect(canCancelAdvance(cancelled)).toBe(false);
  });

  it('reads a statement row in plain words', () => {
    const row = {
      date: '2026-11-05',
      kind: 'GIVEN' as const,
      advanceId: 'ad1',
      period: null,
      amount: 3000,
      balance: 3000,
      cancelled: false,
    };
    expect(statementLabel(row)).toBe('Advance given');
    expect(statementLabel({ ...row, cancelled: true })).toBe(
      'Advance given, then cancelled (not counted)',
    );
    expect(statementLabel({ ...row, kind: 'RECOVERED', period: '2026-11' })).toBe(
      'Taken from Nov\u00a02026 salary',
    );
    expect(statementLabel({ ...row, kind: 'RECOVERED' })).toBe('Taken from salary');
    expect(statementKey(row, 2)).toBe('ad1-GIVEN--2');
  });
});
