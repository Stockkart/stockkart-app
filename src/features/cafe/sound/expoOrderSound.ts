/**
 * The phone's {@link OrderSoundPlayer}: `expo-audio` plays the bundled beep
 * (`assets/new-order.wav`, made by `scripts/make-new-order-sound.mjs`). The player is made at the
 * first beep and kept; each beep rewinds it. It mixes with whatever else is playing and stays
 * silent when the phone is on silent.
 */
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

import beep from '../../../../assets/new-order.wav';
import type { OrderSoundPlayer } from './orderSound';

let player: AudioPlayer | null = null;

export const expoOrderSoundPlayer: OrderSoundPlayer = {
  play() {
    try {
      player ??= createAudioPlayer(beep);
      const current = player;
      void current
        .seekTo(0)
        .catch(() => undefined)
        .then(() => current.play());
    } catch (error) {
      console.warn('[cafe] order sound', error);
    }
  },
};
