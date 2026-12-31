import { describe, expect, it, vi } from 'vitest';

import { createPlanExpirySignal } from './planExpiry';

describe('plan expiry signal', () => {
  it('tells every listener until it unsubscribes', () => {
    const signal = createPlanExpirySignal();
    const a = vi.fn();
    const off = signal.subscribe(a);
    signal.notify();
    off();
    signal.notify();
    expect(a).toHaveBeenCalledTimes(1);
  });
});
