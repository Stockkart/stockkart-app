import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { LowStockItem, ReminderRow } from '../../api/contracts';
import { ServerRefusal } from '../../api/transport';
import { navigation, route } from '../../../test-support/navigation';
import { fakeClient, renderScreen } from '../../../test-support/screen-harness';
import { LowStockScreen } from './LowStockScreen';
import { ReminderDetailScreen } from './ReminderDetailScreen';
import { ReminderFormScreen } from './ReminderFormScreen';
import { RemindersScreen } from './RemindersScreen';

const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
const past = new Date(Date.now() - 2 * 86_400_000).toISOString();

const row = (over: Partial<ReminderRow>): ReminderRow => ({
  id: 'r1',
  reminderAt: soon,
  endDate: null,
  notes: 'call the agency',
  status: 'PENDING',
  type: 'CUSTOM',
  inventory: null,
  ...over,
});

const page = (data: ReminderRow[]) => ({
  data,
  meta: { page: 0, size: 50, totalItems: data.length, totalPages: 1 },
});

describe('reminders list', () => {
  it('shows the expiry summary and To do first; Done shows the done ones', async () => {
    const client = fakeClient({
      reminders: async () =>
        page([
          row({ id: 'r1' }),
          row({ id: 'r2', reminderAt: past, status: 'SENT', inventory: { name: 'Crocin 500' } }),
          row({ id: 'r3', status: 'COMPLETED' }),
        ]),
      expiryBuckets: async () => ({
        expired: 3,
        expiringWithin7Days: 5,
        expiringWithinSoonDays: 7,
        expiringSoonTotal: 12,
        expiringSoonDays: 30,
      }),
    });
    renderScreen(<RemindersScreen />, { client });
    expect((await screen.findByTestId('reminders-expiry-line')).textContent).toBe(
      '3\u00a0expired\u00a0· 5\u00a0in\u00a07\u00a0days\u00a0· 12\u00a0in\u00a030\u00a0days',
    );
    expect(await screen.findByTestId('reminders-row-r1')).toBeTruthy();
    expect(screen.getByTestId('reminders-row-r2').textContent).toContain(
      '2\u00a0days\u00a0overdue',
    );
    expect(screen.getByTestId('reminders-row-r2').textContent).toContain('Crocin 500');
    expect(screen.queryByTestId('reminders-row-r3')).toBeNull();
    fireEvent.click(screen.getByTestId('reminders-filter-done'));
    expect(screen.getByTestId('reminders-row-r3')).toBeTruthy();
    expect(screen.queryByTestId('reminders-row-r1')).toBeNull();
    expect(client.reminders).toHaveBeenCalledWith(0, 50);
  });

  it('a plan without reminders shows the server reason and no New button', async () => {
    const client = fakeClient({
      reminders: async () => {
        throw new ServerRefusal(
          402,
          'Your plan does not include LOW_STOCK_NOTIFICATION. Upgrade to unlock it.',
        );
      },
    });
    renderScreen(<RemindersScreen />, { client });
    expect((await screen.findByTestId('reminders-error')).textContent).toContain(
      'LOW_STOCK_NOTIFICATION',
    );
    expect(screen.queryByTestId('reminders-new')).toBeNull();
  });
});

describe('reminder detail', () => {
  it('Mark done sends COMPLETED with the same time', async () => {
    const r = row({});
    route.params = { reminder: r };
    const client = fakeClient({
      reminder: async () => r,
      updateReminder: async () => ({
        reminderId: 'r1',
        reminderAt: r.reminderAt,
        status: 'COMPLETED',
      }),
    });
    renderScreen(<ReminderDetailScreen />, { client });
    fireEvent.click(screen.getByTestId('reminder-done'));
    await waitFor(() =>
      expect(client.updateReminder).toHaveBeenCalledWith('r1', {
        reminderAt: r.reminderAt,
        status: 'COMPLETED',
      }),
    );
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });

  it('Remind me again sends a new time with status PENDING (not snooze)', async () => {
    const r = row({ reminderAt: past, status: 'SENT' });
    route.params = { reminder: r };
    const client = fakeClient({
      reminder: async () => r,
      updateReminder: async (_id: string, body: { reminderAt: string }) => ({
        reminderId: 'r1',
        reminderAt: body.reminderAt,
        status: 'PENDING',
      }),
    });
    renderScreen(<ReminderDetailScreen />, { client });
    fireEvent.click(screen.getByTestId('reminder-again-3'));
    await waitFor(() =>
      expect(client.updateReminder).toHaveBeenCalledWith(
        'r1',
        expect.objectContaining({ status: 'PENDING' }),
      ),
    );
    const sent = client.updateReminder.mock.calls[0][1] as { reminderAt: string };
    expect(new Date(sent.reminderAt).getTime()).toBeGreaterThan(Date.now());
    expect(await screen.findByTestId('reminder-told')).toBeTruthy();
  });

  it('Delete asks first, from the More sheet', async () => {
    const r = row({});
    route.params = { reminder: r };
    const client = fakeClient({ reminder: async () => r });
    renderScreen(<ReminderDetailScreen />, { client });
    fireEvent.click(screen.getByTestId('reminder-more'));
    fireEvent.click(screen.getByTestId('reminder-more-sheet-option-delete'));
    expect(client.deleteReminder).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('reminder-delete-confirm'));
    await waitFor(() => expect(client.deleteReminder).toHaveBeenCalledWith('r1'));
  });
});

describe('reminder form', () => {
  it('a new reminder is CUSTOM, at tomorrow 10 AM by default, with the note', async () => {
    const client = fakeClient({
      createReminder: async () => ({ reminderId: 'n', reminderAt: soon, status: 'PENDING' }),
    });
    renderScreen(<ReminderFormScreen />, { client });
    expect(screen.getByTestId('reminder-form-time').textContent).toContain('10:00\u00a0am');
    // An empty reminder cannot be saved; the message goes when the note is typed.
    fireEvent.click(screen.getByTestId('reminder-form-save'));
    expect(screen.getByTestId('reminder-form-notes-error').textContent).toBe(
      'Write what this reminder is about.',
    );
    expect(client.createReminder).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('reminder-form-notes-input'), {
      target: { value: 'Pay rent' },
    });
    expect(screen.queryByTestId('reminder-form-notes-error')).toBeNull();
    fireEvent.click(screen.getByTestId('reminder-form-save'));
    await waitFor(() =>
      expect(client.createReminder).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'CUSTOM', notes: 'Pay rent' }),
      ),
    );
    const body = client.createReminder.mock.calls[0][0] as { reminderAt: string };
    const when = new Date(body.reminderAt);
    expect([when.getHours(), when.getMinutes()]).toEqual([10, 0]);
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
  });
});

const lot = (over: Partial<LowStockItem>): LowStockItem => ({
  id: 'i1',
  name: 'Dolo 650',
  currentCount: 8,
  currentBaseCount: 8,
  thresholdCount: 50,
  ...over,
});

describe('low stock', () => {
  it('reads every page, critical first, and says how many were checked', async () => {
    const client = fakeClient({
      lowStock: async (p: number) =>
        p === 0
          ? {
              data: [lot({ id: 'a', name: 'Maggi', currentCount: 40 })],
              page: { page: 0, size: 50, totalItems: 60, totalPages: 2 },
            }
          : {
              data: [lot({ id: 'b' })],
              page: { page: 1, size: 50, totalItems: 60, totalPages: 2 },
            },
    });
    renderScreen(<LowStockScreen />, { client });
    expect((await screen.findByTestId('low-stock-progress')).textContent).toContain(
      'Checked all 60 products.',
    );
    // One row per product; only a product with nothing left gets a badge.
    expect(screen.queryByTestId('low-stock-b-level')).toBeNull();
    expect(screen.queryByTestId('low-stock-a-level')).toBeNull();
    expect(screen.getByTestId('low-stock-set-a')).toBeTruthy();
    expect(screen.getByTestId('low-stock-row-a').textContent).toContain('40 left · alert at 50');
    const list = screen.getByTestId('low-stock-list').textContent ?? '';
    expect(list.indexOf('Dolo 650')).toBeLessThan(list.indexOf('Maggi'));
    fireEvent.click(screen.getByTestId('low-stock-row-a'));
    expect(navigation.navigate).toHaveBeenCalledWith('ProductDetail', { id: 'a' });
  });

  it('the owner sets an alert level of at least 1', async () => {
    const client = fakeClient({
      lowStock: async () => ({
        data: [lot({})],
        page: { page: 0, size: 50, totalItems: 1, totalPages: 1 },
      }),
      setThreshold: async () => ({ id: 'i1' }),
    });
    renderScreen(<LowStockScreen />, { client });
    fireEvent.click(await screen.findByTestId('low-stock-set-i1'));
    fireEvent.change(screen.getByTestId('low-stock-sheet-value-input'), { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('low-stock-sheet-save'));
    expect(client.setThreshold).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('low-stock-sheet-value-input'), {
      target: { value: '20' },
    });
    fireEvent.click(screen.getByTestId('low-stock-sheet-save'));
    await waitFor(() => expect(client.setThreshold).toHaveBeenCalledWith('i1', 20));
    await waitFor(() =>
      expect(screen.getByTestId('low-stock-row-i1').textContent).toContain('alert at 20'),
    );
  });

  it('a cashier without product edit sees no Set alert', async () => {
    const client = fakeClient({
      shopAccess: async () => ({ role: 'CASHIER', owner: false }),
      lowStock: async () => ({
        data: [lot({})],
        page: { page: 0, size: 50, totalItems: 1, totalPages: 1 },
      }),
    });
    renderScreen(<LowStockScreen />, { client });
    expect(await screen.findByTestId('low-stock-row-i1')).toBeTruthy();
    expect(screen.queryByTestId('low-stock-set-i1')).toBeNull();
  });
});
