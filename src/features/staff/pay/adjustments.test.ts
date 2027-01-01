import { describe, expect, it } from 'vitest';

import type { PayLineDetail } from '../../../api/staffPayCalls';
import { LINE } from '../../../../test-support/staff';
import {
  adjustmentsBody,
  amountProblem,
  canAddItem,
  hasAdvance,
  itemLabel,
  itemsOf,
  MAX_ITEMS,
  moneyOf,
} from './adjustments';

const line: PayLineDetail = {
  ...LINE,
  manualItems: [
    { kind: 'BONUS', note: 'Diwali bonus', amount: 500 },
    { kind: 'OTHER_DEDUCTION', note: null, amount: 200 },
  ],
  advanceOverride: 300,
};

describe('amounts typed for a bonus, a deduction or the advance cut', () => {
  it('reads rupees and paise, with or without commas', () => {
    expect(moneyOf('1500')).toBe(1500);
    expect(moneyOf('1,500.50')).toBe(1500.5);
    expect(moneyOf('₹ 20')).toBe(20);
    expect(moneyOf('12.345')).toBeNull();
    expect(moneyOf('abc')).toBeNull();
    expect(moneyOf('-5')).toBeNull();
  });

  it('says what is wrong the way the server would refuse it', () => {
    expect(amountProblem('')).toBe('staffAdjust.amountNeeded');
    expect(amountProblem('  ')).toBe('staffAdjust.amountNeeded');
    expect(amountProblem('12.345')).toBe('staffAdjust.amountBad');
    expect(amountProblem('10000001')).toBe('staffAdjust.amountTooBig');
    expect(amountProblem('10000000')).toBeNull();
    expect(amountProblem('0')).toBe('staffAdjust.amountZero');
    expect(amountProblem('0', { allowZero: true })).toBeNull();
    expect(amountProblem('250.5')).toBeNull();
  });
});

describe('the body of one change: the whole list goes up every time', () => {
  it('adding keeps the other items and the hand-set advance cut', () => {
    expect(
      adjustmentsBody(line, {
        kind: 'add',
        item: { kind: 'OTHER_DEDUCTION', amount: 150, note: '  Broken glass ' },
      }),
    ).toEqual({
      manualItems: [
        { kind: 'BONUS', note: 'Diwali bonus', amount: 500 },
        { kind: 'OTHER_DEDUCTION', note: null, amount: 200 },
        { kind: 'OTHER_DEDUCTION', note: 'Broken glass', amount: 150 },
      ],
      advanceOverride: 300,
    });
  });

  it('changing replaces one item in place; an empty note goes as null', () => {
    const body = adjustmentsBody(line, {
      kind: 'change',
      index: 0,
      item: { kind: 'BONUS', amount: 750, note: ' ' },
    });
    expect(body.manualItems).toEqual([
      { kind: 'BONUS', note: null, amount: 750 },
      { kind: 'OTHER_DEDUCTION', note: null, amount: 200 },
    ]);
    expect(body.advanceOverride).toBe(300);
  });

  it('removing drops that item only', () => {
    expect(adjustmentsBody(line, { kind: 'remove', index: 1 }).manualItems).toEqual([
      { kind: 'BONUS', note: 'Diwali bonus', amount: 500 },
    ]);
  });

  it('the advance cut: an amount (0 allowed) or null for automatic, items untouched', () => {
    expect(adjustmentsBody(line, { kind: 'advance', amount: 0 })).toEqual({
      manualItems: itemsOf(line),
      advanceOverride: 0,
    });
    expect(adjustmentsBody(line, { kind: 'advance', amount: null }).advanceOverride).toBeNull();
  });

  it('a line the server sent without the extra fields has no items and an automatic cut', () => {
    expect(
      adjustmentsBody(LINE, { kind: 'add', item: { kind: 'BONUS', amount: 100, note: '' } }),
    ).toEqual({ manualItems: [{ kind: 'BONUS', note: null, amount: 100 }], advanceOverride: null });
  });
});

describe('what the line offers', () => {
  it('names an item by its note, else by its kind', () => {
    expect(itemLabel({ kind: 'BONUS', note: 'Diwali bonus', amount: 1 })).toBe('Diwali bonus');
    expect(itemLabel({ kind: 'BONUS', note: ' ', amount: 1 })).toBe('Bonus');
    expect(itemLabel({ kind: 'OTHER_DEDUCTION', note: null, amount: 1 })).toBe('Deduction');
  });

  it('stops offering Add at the server limit of 20 items', () => {
    expect(canAddItem(line)).toBe(true);
    const full: PayLineDetail = {
      ...LINE,
      manualItems: Array.from({ length: MAX_ITEMS }, () => ({
        kind: 'BONUS' as const,
        note: null,
        amount: 1,
      })),
    };
    expect(canAddItem(full)).toBe(false);
  });

  it('offers the advance cut only with something to take back or a hand-set amount to undo', () => {
    expect(hasAdvance({ ...LINE, advanceOutstandingAfter: null })).toBe(false);
    expect(hasAdvance({ ...LINE, advanceOutstandingAfter: 2000 })).toBe(true);
    expect(hasAdvance({ ...LINE, advanceOutstandingAfter: null, advanceOverride: 0 })).toBe(true);
    expect(
      hasAdvance({
        ...LINE,
        advanceOutstandingAfter: null,
        advanceRecoveries: [{ advanceId: 'a1', amount: 500 }],
      }),
    ).toBe(true);
  });
});
