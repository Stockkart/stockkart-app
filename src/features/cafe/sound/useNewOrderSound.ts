/**
 * A short sound and a light tap when a guest phone order shows up that was not waiting a moment
 * ago (web `plugins/cafe/src/lib/useNewOrderSound.ts`): ids, not counts, and only while the
 * screen using the hook is mounted. The choice is remembered on the phone and is off until the
 * cashier switches it on. Switching it on plays the beep once, so the cashier hears what to
 * listen for (a phone needs no "first tap" to allow sound, which is what the web's does there).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { useServices } from '../../../app/services';
import { itemAdded } from '../../../theme/haptics';
import { newOrderIds } from './newOrderIds';
import { silentOrderSound, type OrderSound } from './orderSound';

/** Used when the services carry no sound (tests that do not pass one). */
const SILENT: OrderSound = silentOrderSound();

export function useNewOrderSound(waitingIds: readonly string[] | undefined): {
  soundOn: boolean;
  setSoundOn: (on: boolean) => void;
} {
  const sound = useServices().orderSound ?? SILENT;
  const [enabled, setEnabled] = useState(false);
  const previous = useRef<ReadonlySet<string> | undefined>(undefined);
  /** The cashier chose in this screen: a slow read of the stored choice must not undo it. */
  const chosen = useRef(false);

  useEffect(() => {
    let gone = false;
    void sound.isOn().then((on) => {
      if (!gone && !chosen.current) setEnabled(on);
    });
    return () => {
      gone = true;
    };
  }, [sound]);

  const setSoundOn = useCallback(
    (on: boolean) => {
      chosen.current = true;
      setEnabled(on);
      void sound.setOn(on);
      if (on) sound.play();
    },
    [sound],
  );

  // The screen rebuilds the array every render; the joined ids change only when an order does.
  const waitingKey = waitingIds?.join(',');
  useEffect(() => {
    if (waitingKey === undefined) return;
    const now = waitingKey === '' ? [] : waitingKey.split(',');
    if (enabled && newOrderIds(previous.current, now).length > 0) {
      sound.play();
      void itemAdded();
    }
    previous.current = new Set(now);
  }, [waitingKey, enabled, sound]);

  return { soundOn: enabled, setSoundOn };
}
