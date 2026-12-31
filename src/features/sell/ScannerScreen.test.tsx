import { describe, expect, it } from 'vitest';

import { SAME_CODE_PAUSE_MS, shouldHandleScan } from './ScannerScreen';

describe('shouldHandleScan', () => {
  it('handles a new code, not one while busy, not the same code again too soon', () => {
    expect(shouldHandleScan('890', 1000, null, false)).toBe(true);
    expect(shouldHandleScan('890', 1000, null, true)).toBe(false);
    expect(
      shouldHandleScan('890', 1000 + SAME_CODE_PAUSE_MS - 1, { code: '890', at: 1000 }, false),
    ).toBe(false);
    expect(
      shouldHandleScan('890', 1000 + SAME_CODE_PAUSE_MS, { code: '890', at: 1000 }, false),
    ).toBe(true);
    expect(shouldHandleScan('123', 1001, { code: '890', at: 1000 }, false)).toBe(true);
    expect(shouldHandleScan('  ', 1000, null, false)).toBe(false);
  });
});
