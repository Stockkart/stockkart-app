/**
 * The new-order sound behind a small interface: something that plays a short beep, and the
 * cashier's choice kept on the phone (off until switched on, as on the computer). Pure: the
 * player is `expoOrderSound.ts` on the phone and a silent one in tests and the web harness.
 */
import type { SecureStorage } from '../../../state/sessionStore';

/** Plays the short beep once. Must never throw: a phone without sound still shows the order. */
export interface OrderSoundPlayer {
  play(): void;
}

export interface OrderSound extends OrderSoundPlayer {
  /** The stored choice; false when nothing was stored. */
  isOn(): Promise<boolean>;
  setOn(on: boolean): Promise<void>;
}

export const ORDER_SOUND_KEY = 'sk.cafe.orderSound';

export function orderSoundOver(
  player: OrderSoundPlayer,
  storage: Pick<SecureStorage, 'getItemAsync' | 'setItemAsync'>,
): OrderSound {
  return {
    play() {
      try {
        player.play();
      } catch {
        // No audio device: the order still shows on the screen.
      }
    },
    async isOn() {
      try {
        return (await storage.getItemAsync(ORDER_SOUND_KEY)) === 'on';
      } catch {
        return false;
      }
    },
    async setOn(on) {
      try {
        await storage.setItemAsync(ORDER_SOUND_KEY, on ? 'on' : 'off');
      } catch {
        // Storage refused: it works now and is forgotten next time.
      }
    },
  };
}

/** A sound that plays nothing and remembers the choice in memory (tests, a build without audio). */
export function silentOrderSound(): OrderSound {
  let stored = false;
  return {
    play: () => undefined,
    isOn: async () => stored,
    setOn: async (on) => {
      stored = on;
    },
  };
}
