import { describe, expect, it } from 'vitest';

import { newOrderIds, waitingOrderIds } from './newOrderIds';

describe('new guest orders, by id', () => {
  it('waiting = not rejected and not sent', () => {
    expect(
      waitingOrderIds([
        { id: 'a', status: 'READY' },
        { id: 'b', status: 'SENT' },
        { id: 'c', status: 'REJECTED' },
        { id: 'd', status: 'AWAITING_PAYMENT' },
        { id: 'e', status: 'CUSTOMER_SAYS_PAID' },
      ]),
    ).toEqual(['a', 'd', 'e']);
  });

  it('nothing is new on the first read', () => {
    expect(newOrderIds(undefined, ['a', 'b'])).toEqual([]);
  });

  it('an id not seen a moment ago is new', () => {
    expect(newOrderIds(new Set(['a']), ['a', 'b'])).toEqual(['b']);
    expect(newOrderIds(new Set(['a', 'b']), ['a', 'b'])).toEqual([]);
    expect(newOrderIds(new Set(['a', 'b']), ['a'])).toEqual([]);
  });

  it('a session closed in the same read hides nothing: the count falls, the new id still counts', () => {
    expect(newOrderIds(new Set(['a', 'b', 'c']), ['d'])).toEqual(['d']);
  });
});
