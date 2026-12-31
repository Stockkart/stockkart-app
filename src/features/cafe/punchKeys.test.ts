import { describe, expect, it, vi } from 'vitest';

import { NotReachable, ServerRefusal } from '../../api/transport';
import { memoryStorage } from '../../state/sessionStore';
import { memoryPunchKeys, punchKeyStore, sendToKitchen } from './punchKeys';

describe('kitchen press keys', () => {
  it('parks the key before the call and clears it on an answer', async () => {
    const keys = memoryPunchKeys();
    const punchKot = vi.fn(async () => {
      expect(keys.data.get('p1')).toEqual({ key: 'k1', orderType: 'DINE_IN' });
      return [];
    });
    await sendToKitchen({ client: { punchKot }, keys, newKey: () => 'k1' }, 'p1', 'DINE_IN');
    expect(punchKot).toHaveBeenCalledWith('p1', 'k1', 'DINE_IN');
    expect(keys.data.has('p1')).toBe(false);
  });

  it('keeps the key when the server was not reached, and the retry reuses it and its order type', async () => {
    const keys = memoryPunchKeys();
    const punchKot = vi
      .fn()
      .mockRejectedValueOnce(new NotReachable('TIMEOUT'))
      .mockResolvedValueOnce([{ kotId: 'x' }]);
    const newKey = vi.fn().mockReturnValueOnce('k1').mockReturnValueOnce('k2');
    await expect(
      sendToKitchen({ client: { punchKot }, keys, newKey }, 'p1', 'TAKE_AWAY'),
    ).rejects.toBeInstanceOf(NotReachable);
    expect(keys.data.get('p1')).toEqual({ key: 'k1', orderType: 'TAKE_AWAY' });
    await sendToKitchen({ client: { punchKot }, keys, newKey }, 'p1', 'DINE_IN');
    expect(punchKot).toHaveBeenLastCalledWith('p1', 'k1', 'TAKE_AWAY');
    expect(keys.data.has('p1')).toBe(false);
  });

  it('a refusal clears the key: the server decided', async () => {
    const keys = memoryPunchKeys();
    const punchKot = vi
      .fn()
      .mockRejectedValue(new ServerRefusal(400, 'Only an open bill can be sent'));
    await expect(
      sendToKitchen({ client: { punchKot }, keys, newKey: () => 'k' }, 'p1', 'DINE_IN'),
    ).rejects.toBeInstanceOf(ServerRefusal);
    expect(keys.data.has('p1')).toBe(false);
  });

  it('the stored form survives in the secure store and ignores junk', async () => {
    const storage = memoryStorage({ 'sk.kot.bad': '{nope' });
    const keys = punchKeyStore(storage);
    await keys.set('p:1', { key: 'k', orderType: 'TAKE_AWAY' });
    expect([...storage.data.keys()]).toContain('sk.kot.p_1');
    expect(await keys.get('p:1')).toEqual({ key: 'k', orderType: 'TAKE_AWAY' });
    expect(await keys.get('bad')).toBeNull();
    await keys.clear('p:1');
    expect(await keys.get('p:1')).toBeNull();
  });
});
