import { describe, expect, it } from 'vitest';

import { colorChoices, colorInput, colorName, isTableColor, tableChanges } from './tableColors';

const T1 = { id: 't1', name: 'T1', active: true, color: 'teal' };

describe('a table colour', () => {
  it('knows the five accents the server takes, by name', () => {
    expect(colorChoices().map((c) => c.value)).toEqual([
      'none',
      'navy',
      'teal',
      'indigo',
      'rose',
      'amber',
    ]);
    expect(colorChoices()[0]?.label).toBe('No colour');
    expect(colorName('teal')).toBe('Teal');
    expect(colorName(null)).toBeNull();
    expect(colorName('pink')).toBeNull();
    expect(isTableColor('amber')).toBe(true);
    expect(isTableColor('')).toBe(false);
  });

  it('sends the accent, or empty for no colour', () => {
    expect(colorInput('rose')).toBe('rose');
    expect(colorInput('none')).toBe('');
  });

  it('sends only what changed on an edit', () => {
    expect(tableChanges(T1, ' T1 ', 'teal')).toBeNull();
    expect(tableChanges(T1, 'Window  2', 'teal')).toEqual({ name: 'Window 2' });
    expect(tableChanges(T1, 'T1', 'none')).toEqual({ color: '' });
    expect(tableChanges({ ...T1, color: null }, 'T9', 'navy')).toEqual({
      name: 'T9',
      color: 'navy',
    });
    // A colour this app does not know reads as none, and is left alone unless one is picked.
    expect(tableChanges({ ...T1, color: 'pink' }, 'T1', 'none')).toBeNull();
  });
});
