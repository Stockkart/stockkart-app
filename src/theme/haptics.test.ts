import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as haptics from './haptics';

const { impactAsync, notificationAsync } = vi.hoisted(() => ({
  impactAsync: vi.fn<(style: string) => Promise<void>>(),
  notificationAsync: vi.fn<(kind: string) => Promise<void>>(),
}));

vi.mock('expo-haptics', () => ({
  impactAsync,
  notificationAsync,
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

describe('haptics', () => {
  beforeEach(() => {
    impactAsync.mockReset().mockResolvedValue(undefined);
    notificationAsync.mockReset().mockResolvedValue(undefined);
  });

  it('an added item is one light impact and nothing else', async () => {
    await haptics.itemAdded();
    expect(impactAsync).toHaveBeenCalledTimes(1);
    expect(impactAsync).toHaveBeenCalledWith('light');
    expect(notificationAsync).not.toHaveBeenCalled();
  });

  it('a refusal is the error pattern once', async () => {
    await haptics.actionRefused();
    expect(notificationAsync).toHaveBeenCalledTimes(1);
    expect(notificationAsync).toHaveBeenCalledWith('error');
    expect(impactAsync).not.toHaveBeenCalled();
  });

  it('exports exactly the two cues', () => {
    expect(Object.keys(haptics).sort()).toEqual(['actionRefused', 'itemAdded']);
  });

  it('a phone without a haptic engine is not an error', async () => {
    impactAsync.mockRejectedValue(new Error('no haptics'));
    notificationAsync.mockRejectedValue(new Error('no haptics'));
    await expect(haptics.itemAdded()).resolves.toBeUndefined();
    await expect(haptics.actionRefused()).resolves.toBeUndefined();
  });
});
