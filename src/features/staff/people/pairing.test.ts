import { describe, expect, it } from 'vitest';

import { NOT_PAIRED } from '../../../../test-support/staff-people-fakes';
import type { PairingState } from '../../../api/staffPeopleCalls';
import {
  countdown,
  groupedCode,
  newlyPaired,
  pairedLine,
  pendingUntil,
  secondsLeft,
} from './pairing';

const NOW = Date.parse('2026-12-31T06:00:00Z'); // 11:30 am in India
const PAIRED: PairingState = {
  ...NOT_PAIRED,
  state: 'PAIRED',
  phoneModel: 'Redmi Note 11',
  pairedAt: '2025-04-03T05:00:00Z',
  lastPunchAt: '2026-12-31T03:42:00Z',
};

describe('pairing', () => {
  it('says which phone, since when and its last punch', () => {
    expect(pairedLine(PAIRED, NOW)).toBe(
      'Redmi Note 11\u00a0· since 3\u00a0Apr\u00a02025\u00a0· last punch today 9:12\u00a0am',
    );
    expect(pairedLine({ ...PAIRED, lastPunchAt: '2026-12-29T03:42:00Z' }, NOW)).toContain(
      'last punch 29\u00a0Dec\u00a02026 9:12\u00a0am',
    );
    expect(pairedLine({ ...PAIRED, phoneModel: null, lastPunchAt: null }, NOW)).toBe(
      'Unknown phone\u00a0· since 3\u00a0Apr\u00a02025\u00a0· no punches yet',
    );
  });

  it('groups the code and counts the time left down', () => {
    expect(groupedCode('ABCDEFGH')).toBe('ABCD-EFGH');
    expect(groupedCode('ABC')).toBe('ABC');
    expect(secondsLeft('2026-12-31T06:14:30Z', NOW)).toBe(870);
    expect(secondsLeft('2026-12-31T05:00:00Z', NOW)).toBe(0);
    expect(secondsLeft('not a date', NOW)).toBe(0);
    expect(countdown(870)).toBe('14:30');
    expect(countdown(5)).toBe('0:05');
  });

  it('mentions a code made earlier only while it is valid', () => {
    const pending = { ...NOT_PAIRED, pendingCode: { expiresAt: '2026-12-31T06:10:00Z' } };
    expect(pendingUntil(pending, NOW)).toBe('11:40\u00a0am');
    expect(pendingUntil(pending, NOW + 11 * 60_000)).toBeNull();
    expect(pendingUntil(NOT_PAIRED, NOW)).toBeNull();
    expect(pendingUntil(null, NOW)).toBeNull();
  });

  it('notices the new phone by a changed pairing time', () => {
    expect(newlyPaired(PAIRED, null)).toBe(true);
    expect(newlyPaired(PAIRED, PAIRED.pairedAt)).toBe(false);
    expect(newlyPaired({ ...PAIRED, pairedAt: '2026-12-31T06:01:00Z' }, PAIRED.pairedAt)).toBe(
      true,
    );
    expect(newlyPaired(NOT_PAIRED, null)).toBe(false);
  });
});
