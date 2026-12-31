import { describe, expect, it } from 'vitest';

import type { InventoryItem } from '../../api/contracts';
import { looksLikeBarcode, pickDirectAddMatch } from './directAdd';

const item = (barcode: string | null) => ({ id: 'x', barcode } as InventoryItem);

describe('pickDirectAddMatch (the web Scan & Sell rule)', () => {
  it('8 digits or more look like a barcode', () => {
    expect(looksLikeBarcode('89010581')).toBe(true);
    expect(looksLikeBarcode(' 8901058000290 ')).toBe(true);
    expect(looksLikeBarcode('1234567')).toBe(false);
    expect(looksLikeBarcode('maggi')).toBe(false);
  });

  it('one batch with exactly that barcode goes straight in', () => {
    const only = item('8901058000290');
    expect(pickDirectAddMatch('8901058000290', [only], 1)).toBe(only);
  });

  it('several matches, a different barcode, or a name stay a choice', () => {
    expect(
      pickDirectAddMatch('8901058000290', [item('8901058000290'), item('8901058000290')], 2),
    ).toBeNull();
    expect(pickDirectAddMatch('8901058000290', [item('8901058000290')], 3)).toBeNull();
    expect(pickDirectAddMatch('89010580', [item('8901058000290')], 1)).toBeNull();
    expect(pickDirectAddMatch('maggi', [item('8901058000290')], 1)).toBeNull();
  });
});
