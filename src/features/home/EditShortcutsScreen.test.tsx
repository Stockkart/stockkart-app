import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { navigation } from '../../../test-support/navigation';
import { renderScreen } from '../../../test-support/screen-harness';
import { memoryDraftStorage } from '../stock/draftStore';
import { EditShortcutsScreen } from './EditShortcutsScreen';
import { readShortcuts, writeShortcuts } from './shortcutStore';

const chosen = () =>
  Array.from(screen.getByTestId('shortcuts-chosen').querySelectorAll('[role="button"]')).map((n) =>
    n.getAttribute('data-testid')?.replace('shortcuts-chosen-', ''),
  );

describe('EditShortcutsScreen', () => {
  it('starts from the usual set (what this user can open) and saves each tap', async () => {
    const drafts = memoryDraftStorage();
    renderScreen(<EditShortcutsScreen />, { drafts });
    await screen.findByTestId('shortcuts-chosen');
    // Reports (Analytics) waits for the access; once loaded all eight show.
    await waitFor(() => expect(chosen()).toHaveLength(8));
    expect(chosen()).toEqual([
      'addStock',
      'history',
      'customers',
      'vendors',
      'staff',
      'analytics',
      'returnCustomer',
      'all',
    ]);
    expect(screen.getByTestId('shortcuts-count').textContent).toBe('On Home (8 of 8)');

    // Full: a ninth is refused with a reason, and nothing is saved.
    fireEvent.click(screen.getByTestId('shortcuts-page-gst'));
    expect(screen.getByTestId('shortcuts-full').textContent).toContain('Home holds 8 shortcuts');
    expect(await readShortcuts(drafts, 's1')).toBeNull();

    // Take one off (from the list), then add another: it goes to the end.
    fireEvent.click(screen.getByTestId('shortcuts-page-vendors'));
    expect(screen.queryByTestId('shortcuts-full')).toBeNull();
    fireEvent.click(screen.getByTestId('shortcuts-page-gst'));
    expect(chosen()).toEqual([
      'addStock',
      'history',
      'customers',
      'staff',
      'analytics',
      'returnCustomer',
      'all',
      'gst',
    ]);
    await waitFor(async () =>
      expect(await readShortcuts(drafts, 's1')).toEqual([
        'addStock',
        'history',
        'customers',
        'staff',
        'analytics',
        'returnCustomer',
        'all',
        'gst',
      ]),
    );
    expect(screen.getByTestId('shortcuts-page-gst').getAttribute('aria-selected')).toBe('true');

    // A tap on a tile of the Home row takes it off too.
    fireEvent.click(screen.getByTestId('shortcuts-chosen-history'));
    expect(chosen()).not.toContain('history');
  });

  it('opens with the saved choice, and "Use the usual set" forgets it', async () => {
    const drafts = memoryDraftStorage();
    await writeShortcuts(drafts, 's1', ['gst', 'addStock']);
    renderScreen(<EditShortcutsScreen />, { drafts });
    await waitFor(() => expect(chosen()).toEqual(['gst', 'addStock']));
    fireEvent.click(screen.getByTestId('shortcuts-reset'));
    await waitFor(() => expect(chosen()).toHaveLength(8));
    expect(await readShortcuts(drafts, 's1')).toBeNull();
    expect(screen.queryByTestId('shortcuts-reset')).toBeNull();
    fireEvent.click(screen.getByTestId('shortcuts-done'));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('everything taken off says so', async () => {
    const drafts = memoryDraftStorage();
    await writeShortcuts(drafts, 's1', ['gst']);
    renderScreen(<EditShortcutsScreen />, { drafts });
    fireEvent.click(await screen.findByTestId('shortcuts-chosen-gst'));
    expect(screen.getByTestId('shortcuts-none')).toBeTruthy();
    await waitFor(async () => expect(await readShortcuts(drafts, 's1')).toEqual([]));
  });
});
