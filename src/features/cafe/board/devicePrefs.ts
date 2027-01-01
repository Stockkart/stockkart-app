/**
 * The cashier's small choices that the phone remembers (the web keeps them in `localStorage`):
 * "Share bill" on the pay sheet, the counter's Eat here / Take away, the board's colour key.
 * Kept as tiny text files in the phone's draft storage; a failed read or write only forgets.
 */
import { useCallback, useEffect, useState } from 'react';

import { useServices } from '../../../app/services';
import type { DraftStorage } from '../../stock/draftStore';

export type CafePref = 'shareBill' | 'counterTakeAway' | 'boardKey';

const fileOf = (pref: CafePref) => `cafe-pref-${pref}`;

export async function readCafePref(
  storage: DraftStorage,
  pref: CafePref,
  fallback: boolean,
): Promise<boolean> {
  try {
    const text = await storage.read(fileOf(pref));
    return text === 'on' ? true : text === 'off' ? false : fallback;
  } catch {
    return fallback;
  }
}

export async function writeCafePref(storage: DraftStorage, pref: CafePref, on: boolean) {
  try {
    await storage.write(fileOf(pref), on ? 'on' : 'off');
  } catch {
    // A full or blocked storage only loses the reminder.
  }
}

/** `[value, set, loaded]`: the remembered choice, `fallback` until it has been read. */
export function useCafePref(
  pref: CafePref,
  fallback: boolean,
): [boolean, (on: boolean) => void, boolean] {
  const { drafts } = useServices();
  const [value, setValue] = useState(fallback);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    void readCafePref(drafts, pref, fallback).then((on) => {
      if (!live) return;
      setValue(on);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [drafts, pref, fallback]);
  const set = useCallback(
    (on: boolean) => {
      setValue(on);
      void writeCafePref(drafts, pref, on);
    },
    [drafts, pref],
  );
  return [value, set, loaded];
}
