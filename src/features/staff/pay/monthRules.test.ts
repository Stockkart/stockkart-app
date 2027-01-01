import { describe, expect, it } from 'vitest';

import { LINE, OWNER_HR, RUN } from '../../../../test-support/staff';
import { staffGate } from '../staffAccess';
import {
  cycleNote,
  datesLine,
  finaliseBlocker,
  firstMonth,
  hasPayments,
  isRunBusy,
  monthMore,
  reopenBlocker,
  runCaption,
  unmarkedDates,
} from './monthRules';

const run = (id: string, period: string, status: 'DRAFT' | 'FINALISED' | 'FINALISING') => ({
  id,
  period,
  status,
});

describe('the order of months', () => {
  const runs = [
    run('a', '2026-10', 'DRAFT'),
    run('b', '2026-11', 'DRAFT'),
    run('c', '2026-12', 'DRAFT'),
  ];

  it('a draft behind an earlier month that is not finalised names that month', () => {
    expect(finaliseBlocker(runs[1], runs)).toBe(
      'Finalise Oct\u00a02026 first. Months are finalised oldest first.',
    );
    expect(finaliseBlocker(runs[0], runs)).toBeNull();
  });

  it('a draft before a month already finalised cannot be finalised now', () => {
    const mixed = [run('a', '2026-10', 'DRAFT'), run('b', '2026-11', 'FINALISED')];
    expect(finaliseBlocker(mixed[0], mixed)).toBe(
      'Nov\u00a02026 is already finalised, so this month cannot be finalised now.',
    );
  });

  it('only the newest finalised month can be reopened; a month being finalised counts', () => {
    const done = [
      run('a', '2026-10', 'FINALISED'),
      run('b', '2026-11', 'FINALISED'),
      run('c', '2026-12', 'FINALISING'),
    ];
    expect(reopenBlocker(done[0], done)).toBe(
      'Reopen Dec\u00a02026 first. Months are reopened newest first.',
    );
    expect(reopenBlocker(done[1], [done[0], done[1], run('c', '2026-12', 'DRAFT')])).toBeNull();
  });

  it('a month with a salary paid, or being paid, says to undo the payments first', () => {
    const paid = { ...RUN, lines: [{ ...LINE, paymentStatus: 'PAID' as const }] };
    expect(reopenBlocker(paid, [paid])).toBe(
      'Some salaries of this month are paid. Undo those payments first.',
    );
    expect(hasPayments([{ ...LINE, paymentStatus: 'PAYING' }])).toBe(true);
    expect(hasPayments([LINE])).toBe(false);
    expect(reopenBlocker(RUN, [RUN])).toBeNull();
  });

  it('a month being finalised or reopened is busy', () => {
    expect(isRunBusy('FINALISING')).toBe(true);
    expect(isRunBusy('REOPENING')).toBe(true);
    expect(isRunBusy('DRAFT')).toBe(false);
    expect(isRunBusy('FINALISED')).toBe(false);
  });
});

describe('where a draft month stands', () => {
  const draft = { status: 'DRAFT' as const, toDate: '2026-12-31', period: '2026-12' };

  it('is open until its last day, then in review for the review days, then overdue', () => {
    expect(cycleNote(draft, null, '2026-12-31')).toEqual({
      tone: 'info',
      text: 'Attendance for Dec\u00a02026 closes at the end of 31\u00a0Dec. Finalise after that.',
    });
    expect(cycleNote(draft, null, '2027-01-03')?.text).toBe(
      'Attendance for Dec\u00a02026 is closed. Check the salaries and finalise by 3\u00a0Jan.',
    );
    expect(cycleNote(draft, null, '2027-01-04')).toEqual({
      tone: 'warning',
      text: 'The review date for Dec\u00a02026 (3\u00a0Jan) has passed. Check the salaries and finalise.',
    });
  });

  it("uses the shop's review days when it has them", () => {
    const settings = { reviewDays: 5 } as Parameters<typeof cycleNote>[1];
    expect(cycleNote(draft, settings, '2027-01-05')?.tone).toBe('info');
    expect(cycleNote(draft, settings, '2027-01-06')?.tone).toBe('warning');
  });

  it('says nothing for a finalised month', () => {
    expect(cycleNote({ ...draft, status: 'FINALISED' }, null, '2027-01-10')).toBeNull();
  });

  it('captions the month with when it was finalised or worked out (India time)', () => {
    expect(runCaption({ finalisedAt: '2026-12-01T10:00:00Z' })).toBe(
      'Finalised 1\u00a0Dec, 3:30\u00a0pm',
    );
    expect(runCaption({ finalisedAt: null, calculatedAt: '2026-11-30T04:30:00Z' })).toBe(
      'Worked out 30\u00a0Nov, 10:00\u00a0am',
    );
    expect(runCaption({})).toBeNull();
  });
});

describe('what the month screen offers', () => {
  const owner = staffGate(OWNER_HR);
  const payer = staffGate({
    role: 'ADMIN',
    owner: false,
    hr: { permissions: ['RECORD_PAYMENTS', 'VIEW_SALARIES'], employeeId: null },
  });

  it('a finalised month: register, email and reopen for someone who runs salaries', () => {
    expect(monthMore(RUN, owner)).toEqual({
      register: true,
      email: true,
      reopen: true,
      recalculate: false,
    });
  });

  it('a draft: the register file and Work out again, no email or reopen', () => {
    expect(monthMore({ status: 'DRAFT' }, owner)).toEqual({
      register: true,
      email: false,
      reopen: false,
      recalculate: true,
    });
  });

  it('someone who only records payments gets the register and nothing that changes the month', () => {
    expect(monthMore(RUN, payer)).toEqual({
      register: true,
      email: false,
      reopen: false,
      recalculate: false,
    });
    expect(monthMore({ status: 'DRAFT' }, payer).recalculate).toBe(false);
  });

  it('a busy month offers nothing', () => {
    expect(monthMore({ status: 'FINALISING' }, owner)).toEqual({
      register: false,
      email: false,
      reopen: false,
      recalculate: false,
    });
  });
});

describe('days not marked', () => {
  const unmarked = {
    period: '2026-12',
    employees: [
      { employeeId: 'e1', code: 'EMP-001', name: 'Ravi', dates: ['2026-12-03', '2026-12-09'] },
      { employeeId: 'e2', code: 'EMP-002', name: 'Asha', dates: ['2026-11-28', '2026-12-03'] },
    ],
  };

  it('sends every listed day once, oldest first', () => {
    expect(unmarkedDates(unmarked)).toEqual(['2026-11-28', '2026-12-03', '2026-12-09']);
  });

  it('writes the days short and counts the rest past eight', () => {
    expect(datesLine(['2026-12-03', '2026-12-09'])).toBe('3\u00a0Dec, 9\u00a0Dec');
    const many = Array.from({ length: 11 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
    expect(datesLine(many)).toBe(
      '1\u00a0Dec, 2\u00a0Dec, 3\u00a0Dec, 4\u00a0Dec, 5\u00a0Dec, 6\u00a0Dec, 7\u00a0Dec, 8\u00a0Dec and 3 more',
    );
  });

  it("opens a person's month at their first unmarked day", () => {
    expect(firstMonth(['2026-11-28', '2026-12-03'])).toBe('2026-11');
    expect(firstMonth([])).toBeUndefined();
  });
});
