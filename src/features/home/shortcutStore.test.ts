import { describe, expect, it } from 'vitest';

import { memoryDraftStorage } from '../stock/draftStore';
import {
  clearShortcuts,
  readShortcuts,
  shownShortcuts,
  toggleShortcut,
  writeShortcuts,
} from './shortcutStore';

describe('shortcutStore', () => {
  it('keeps one list per shop and forgets it on clear', async () => {
    const storage = memoryDraftStorage();
    expect(await readShortcuts(storage, 's1')).toBeNull();
    await writeShortcuts(storage, 's1', ['history', 'addStock']);
    await writeShortcuts(storage, 's2', ['staff']);
    expect(await readShortcuts(storage, 's1')).toEqual(['history', 'addStock']);
    expect(await readShortcuts(storage, 's2')).toEqual(['staff']);
    await clearShortcuts(storage, 's1');
    expect(await readShortcuts(storage, 's1')).toBeNull();
    expect(await readShortcuts(storage, 's2')).toEqual(['staff']);
  });

  it('an empty choice is a choice, and a broken file is no choice', async () => {
    const storage = memoryDraftStorage();
    await writeShortcuts(storage, 's1', []);
    expect(await readShortcuts(storage, 's1')).toEqual([]);
    await storage.write('home-shortcuts-s1', '{not json');
    expect(await readShortcuts(storage, 's1')).toBeNull();
    await storage.write('home-shortcuts-s1', '{"ids":["a",3,null,"b"]}');
    expect(await readShortcuts(storage, 's1')).toEqual(['a', 'b']);
  });

  it('shows the usual set until the user chooses, and only what can be opened', () => {
    const usual = ['addStock', 'analytics', 'all'];
    const open = (id: string) => id !== 'analytics';
    expect(shownShortcuts(null, usual, open, 8)).toEqual(['addStock', 'all']);
    expect(shownShortcuts(['analytics', 'gst', 'gst', 'all'], usual, open, 8)).toEqual([
      'gst',
      'all',
    ]);
    expect(shownShortcuts([], usual, open, 8)).toEqual([]);
    expect(shownShortcuts(['a', 'b', 'c'], usual, () => true, 2)).toEqual(['a', 'b']);
  });

  it('a tap adds at the end or takes off, and says when Home is full', () => {
    expect(toggleShortcut(['a', 'b'], 'c', 3)).toEqual({ ids: ['a', 'b', 'c'], full: false });
    expect(toggleShortcut(['a', 'b', 'c'], 'b', 3)).toEqual({ ids: ['a', 'c'], full: false });
    expect(toggleShortcut(['a', 'b', 'c'], 'd', 3)).toEqual({ ids: ['a', 'b', 'c'], full: true });
  });
});
