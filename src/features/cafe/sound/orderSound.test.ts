import { describe, expect, it, vi } from 'vitest';

import { ORDER_SOUND_KEY, orderSoundOver, silentOrderSound } from './orderSound';

function storage(initial: Record<string, string> = {}) {
  const values = { ...initial };
  return {
    values,
    getItemAsync: vi.fn(async (key: string) => values[key] ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => {
      values[key] = value;
    }),
  };
}

describe('the new-order sound', () => {
  it('is off until switched on, and the choice is stored on the phone', async () => {
    const store = storage();
    const sound = orderSoundOver({ play: vi.fn() }, store);
    expect(await sound.isOn()).toBe(false);
    await sound.setOn(true);
    expect(store.values[ORDER_SOUND_KEY]).toBe('on');
    expect(await sound.isOn()).toBe(true);
    await sound.setOn(false);
    expect(store.values[ORDER_SOUND_KEY]).toBe('off');
    expect(await sound.isOn()).toBe(false);
  });

  it('a player or a store that fails never throws', async () => {
    const sound = orderSoundOver(
      {
        play: () => {
          throw new Error('no audio device');
        },
      },
      {
        getItemAsync: async () => {
          throw new Error('locked');
        },
        setItemAsync: async () => {
          throw new Error('locked');
        },
      },
    );
    expect(() => sound.play()).not.toThrow();
    expect(await sound.isOn()).toBe(false);
    await expect(sound.setOn(true)).resolves.toBeUndefined();
  });

  it('the silent one remembers the choice in memory', async () => {
    const sound = silentOrderSound();
    expect(await sound.isOn()).toBe(false);
    await sound.setOn(true);
    expect(await sound.isOn()).toBe(true);
    expect(() => sound.play()).not.toThrow();
  });
});
