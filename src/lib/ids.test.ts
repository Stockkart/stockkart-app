import { describe, expect, it } from 'vitest';

import { attemptId } from './ids';

describe('attemptId', () => {
  it('is 32 hex digits and differs between calls', () => {
    const a = attemptId();
    const b = attemptId();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
  });

  it('starts with the time, so ids sort by when they were made', () => {
    expect(
      attemptId(
        () => 0,
        () => 0x1234,
      ),
    ).toBe(`000000001234${'0'.repeat(20)}`);
  });
});
