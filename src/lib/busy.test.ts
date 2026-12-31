import { describe, expect, it } from 'vitest';

import { NotReachable, ServerRefusal } from '../api/transport';
import { busyWait, DEFAULT_BUSY_SECONDS } from './busy';

describe('busyWait', () => {
  it('is the Retry-After of a 503, or the default wait', () => {
    const busy = new NotReachable('SERVER_ERROR', 503);
    expect(busyWait(busy)).toBe(DEFAULT_BUSY_SECONDS);
    busy.retryAfterSeconds = 30;
    expect(busyWait(busy)).toBe(30);
  });

  it('is null for anything else', () => {
    expect(busyWait(new NotReachable('SERVER_ERROR', 500))).toBeNull();
    expect(busyWait(new NotReachable('TIMEOUT'))).toBeNull();
    expect(busyWait(new ServerRefusal(403, 'You do not have access to this module'))).toBeNull();
    expect(busyWait(new Error('x'))).toBeNull();
  });
});
