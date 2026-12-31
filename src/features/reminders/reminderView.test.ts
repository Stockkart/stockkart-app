import { describe, expect, it } from 'vitest';

import type { LowStockItem, LowStockPage, ReminderRow } from '../../api/contracts';
import {
  afterThresholdSet,
  canSetThreshold,
  createReminderBody,
  filterReminders,
  localDay,
  localTime,
  lowStockLevel,
  noteIsTitle,
  reminderDue,
  reminderFormErrors,
  reminderFormOf,
  reminderTitle,
  remindAgainAt,
  scanLowStock,
  sortLowStock,
  stockUrgent,
  thresholdValue,
  timeChoices,
  timeLabel,
  toInstant,
  updateReminderBody,
  whenText,
} from './reminderView';

// Every moment below is built from local parts, so the tests hold in any time zone.
const at = (y: number, m: number, d: number, h = 10, min = 0) => new Date(y, m - 1, d, h, min);

const row = (over: Partial<ReminderRow> = {}): ReminderRow => ({
  id: 'r1',
  reminderAt: at(2026, 12, 12, 10, 30).toISOString(),
  endDate: null,
  notes: null,
  status: 'PENDING',
  type: 'CUSTOM',
  inventory: null,
  ...over,
});

describe('local date and time', () => {
  it('reads and writes the phone time on both sides (no shift on a save without changes)', () => {
    const iso = toInstant('2026-12-12', '10:30');
    expect(iso).toBe(at(2026, 12, 12, 10, 30).toISOString());
    expect(localDay(new Date(iso))).toBe('2026-12-12');
    expect(localTime(new Date(iso))).toBe('10:30');
    const form = reminderFormOf(row());
    expect(updateReminderBody(row(), form).reminderAt).toBe(row().reminderAt);
  });

  it('labels times and moments in plain words', () => {
    expect(timeLabel('00:00')).toBe('12:00\u00a0am');
    expect(timeLabel('14:30')).toBe('2:30\u00a0pm');
    expect(whenText(at(2026, 12, 12, 10, 30).toISOString(), at(2026, 12, 1))).toBe(
      '12\u00a0Dec, 10:30\u00a0am',
    );
    expect(whenText(at(2027, 1, 2, 9).toISOString(), at(2026, 12, 1))).toBe(
      '2\u00a0Jan\u00a02027, 9:00\u00a0am',
    );
    expect(timeChoices('10:15')).toContain('10:15');
    expect(timeChoices()[0]).toBe('06:00');
  });
});

describe('reminders', () => {
  const now = at(2026, 12, 12, 18);

  it('says when a reminder is due, in calendar days', () => {
    expect(reminderDue(at(2026, 12, 12, 9).toISOString(), now).text).toBe('Due today');
    expect(reminderDue(at(2026, 12, 13, 9).toISOString(), now).text).toBe('Due tomorrow');
    expect(reminderDue(at(2026, 12, 15).toISOString(), now)).toMatchObject({
      text: 'Due in 3 days',
      tone: 'warning',
    });
    expect(reminderDue(at(2026, 12, 11).toISOString(), now)).toMatchObject({
      text: '1 day overdue',
      tone: 'danger',
    });
    expect(reminderDue(at(2026, 12, 9).toISOString(), now).text).toBe('3 days overdue');
  });

  it('To do keeps every reminder not done (one that rang too); Done only COMPLETED', () => {
    const rows = [
      row({ id: 'p' }),
      row({ id: 's', status: 'SENT' }),
      row({ id: 'z', status: 'SNOOZED' }),
      row({ id: 'c', status: 'COMPLETED' }),
      row({ id: 'x', status: 'CANCELLED' }),
    ];
    expect(filterReminders(rows, 'open').map((r) => r.id)).toEqual(['p', 's', 'z']);
    expect(filterReminders(rows, 'done').map((r) => r.id)).toEqual(['c']);
    expect(filterReminders(rows, 'all')).toHaveLength(5);
  });

  it('titles a reminder by its product, else by its note, else by its kind', () => {
    expect(reminderTitle(row({ inventory: { name: 'Crocin 500' } }))).toBe('Crocin 500');
    expect(reminderTitle(row({ notes: ' Pay the shop rent ' }))).toBe('Pay the shop rent');
    expect(reminderTitle(row({ notes: 'Call Karnataka Traders\nabout the short box' }))).toBe(
      'Call Karnataka Traders',
    );
    expect(reminderTitle(row({ type: 'EXPIRY' }))).toBe('Expiry reminder');
    expect(reminderTitle(row({ notes: '  ' }))).toBe('Reminder');
    // The note is not printed again under a title that already is the note.
    expect(noteIsTitle(row({ notes: 'Pay the shop rent' }))).toBe(true);
    expect(noteIsTitle(row({ notes: 'Check\nthe shelf' }))).toBe(false);
    expect(noteIsTitle(row({ notes: 'x', inventory: { name: 'Crocin 500' } }))).toBe(false);
  });

  it('a reminder with no product behind it needs a note', () => {
    const form = reminderFormOf(null, now);
    expect(reminderFormErrors(form, { needsNote: true }).notes).toBe(
      'Write what this reminder is about.',
    );
    expect(reminderFormErrors({ ...form, notes: 'Pay rent' }, { needsNote: true })).toEqual({});
    expect(reminderFormErrors(form)).toEqual({});
  });

  it('remind me again: that many days from today, at the reminder time', () => {
    expect(remindAgainAt(row().reminderAt, 3, now)).toBe(at(2026, 12, 15, 10, 30).toISOString());
  });

  it('a new reminder is CUSTOM; an end before the start is refused', () => {
    const form = { ...reminderFormOf(null, now), notes: ' call agency ' };
    expect(form.day).toBe('2026-12-13');
    expect(createReminderBody(form)).toEqual({
      reminderAt: at(2026, 12, 13, 10).toISOString(),
      notes: 'call agency',
      type: 'CUSTOM',
    });
    expect(
      reminderFormErrors({ ...form, hasEnd: true, endDay: '2026-12-12', endTime: '10:00' }).endDay,
    ).toBe('The end must be after the reminder.');
  });

  it('an edit sends PENDING (so it rings again) unless the reminder is done', () => {
    const form = reminderFormOf(row());
    expect(updateReminderBody(row({ status: 'SENT' }), form).status).toBe('PENDING');
    expect(updateReminderBody(row({ status: 'COMPLETED' }), form).status).toBe('COMPLETED');
    expect(updateReminderBody(row({ notes: 'x' }), { ...form, notes: '' }).notes).toBe('');
  });
});

const lot = (over: Partial<LowStockItem>): LowStockItem => ({
  id: 'i',
  name: 'Dolo 650',
  currentCount: 8,
  currentBaseCount: 8,
  thresholdCount: 50,
  ...over,
});

describe('low stock', () => {
  it('critical at or below half the alert level (the web rule), and first', () => {
    expect(lowStockLevel(lot({ currentCount: 25 }))).toBe('critical');
    expect(lowStockLevel(lot({ currentCount: 26 }))).toBe('low');
    // Red on the phone: nothing left, or a quarter of the level or less.
    expect(stockUrgent(lot({ currentCount: 24 }))).toBe(false);
    expect(stockUrgent(lot({ currentCount: 12 }))).toBe(true);
    expect(stockUrgent(lot({ currentCount: 0, thresholdCount: 1 }))).toBe(true);
    expect(
      sortLowStock([lot({ id: 'a', currentCount: 40 }), lot({ id: 'b', currentCount: 2 })]).map(
        (r) => r.id,
      ),
    ).toEqual(['b', 'a']);
  });

  it('only who may edit products may set an alert', () => {
    expect(canSetThreshold({ role: 'OWNER', owner: true })).toBe(true);
    expect(canSetThreshold({ role: 'CASHIER', owner: false })).toBe(false);
    expect(
      canSetThreshold({
        role: 'MANAGER',
        owner: false,
        productSearch: {
          canView: true,
          canEdit: true,
          editMode: 'FULL_EDIT',
          canEditAll: true,
          editableFields: [],
        },
      }),
    ).toBe(true);
    const limited = {
      role: 'CASHIER',
      owner: false,
      productSearch: {
        canView: true,
        canEdit: true,
        editMode: 'PERMISSION_BASED' as const,
        canEditAll: false,
        editableFields: ['priceToRetail'],
      },
    };
    expect(canSetThreshold(limited)).toBe(false);
    expect(
      canSetThreshold({
        ...limited,
        productSearch: { ...limited.productSearch, editableFields: ['thresholdCount'] },
      }),
    ).toBe(true);
  });

  it('an alert level is a whole number from 1', () => {
    expect(thresholdValue('20')).toBe(20);
    expect(thresholdValue('0')).toBeNull();
    expect(thresholdValue('2.5')).toBeNull();
    expect(thresholdValue('')).toBeNull();
  });

  it('a new level updates the row, or drops it when the stock is now above it', () => {
    const rows = [lot({ id: 'a', currentBaseCount: 8 }), lot({ id: 'b' })];
    expect(afterThresholdSet(rows, 'a', 20).find((r) => r.id === 'a')?.thresholdCount).toBe(20);
    expect(afterThresholdSet(rows, 'a', 5).map((r) => r.id)).toEqual(['b']);
  });

  it('reads every page (a page can be empty but not the last) and stops at the cap', async () => {
    const pages: LowStockPage[] = [
      { data: [lot({ id: 'a' })], page: { page: 0, size: 2, totalItems: 5, totalPages: 3 } },
      { data: [], page: { page: 1, size: 2, totalItems: 5, totalPages: 3 } },
      { data: [lot({ id: 'b' })], page: { page: 2, size: 2, totalItems: 5, totalPages: 3 } },
    ];
    const steps: number[] = [];
    const done = await scanLowStock(
      async (page) => pages[page],
      (s) => steps.push(s.checked),
      () => false,
      2,
    );
    expect(done).toMatchObject({ checked: 5, total: 5, done: true, capped: false });
    expect(done.rows.map((r) => r.id)).toEqual(['a', 'b']);
    expect(steps).toEqual([2, 4, 5]);
    const capped = await scanLowStock(
      async (page) => pages[page],
      () => undefined,
      () => false,
      2,
      2,
    );
    expect(capped).toMatchObject({ checked: 4, done: false, capped: true });
  });
});
