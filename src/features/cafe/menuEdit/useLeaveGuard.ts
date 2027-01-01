/**
 * Asks before a form with changes not saved is left, whichever way: the top bar's back arrow, the
 * phone's own back button or the back gesture (`beforeRemove`). `allow()` lets the next leave
 * through without asking (after a save).
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';

import type { RootNavigation } from '../../../navigation/routes';

type LeaveAction = Parameters<RootNavigation['dispatch']>[0];

interface LeaveEvent {
  preventDefault(): void;
  data: { action: LeaveAction };
}

export interface LeaveGuard {
  /** True while the "Leave without saving?" question is up. */
  asking: boolean;
  /** The top bar's back: asks when there are changes, else leaves. */
  back(): void;
  leave(): void;
  stay(): void;
  allow(): void;
}

export function useLeaveGuard(dirty: boolean): LeaveGuard {
  const navigation = useNavigation<RootNavigation>();
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const allowed = useRef(false);
  const [pending, setPending] = useState<{ action: LeaveAction | null } | null>(null);

  useEffect(
    () =>
      navigation.addListener('beforeRemove', (event: LeaveEvent) => {
        if (!dirtyRef.current || allowed.current) return;
        event.preventDefault();
        setPending({ action: event.data.action });
      }),
    [navigation],
  );

  return {
    asking: pending != null,
    back() {
      if (dirtyRef.current && !allowed.current) setPending({ action: null });
      else navigation.goBack();
    },
    leave() {
      const action = pending?.action ?? null;
      allowed.current = true;
      setPending(null);
      if (action) navigation.dispatch(action);
      else navigation.goBack();
    },
    stay: () => setPending(null),
    allow() {
      allowed.current = true;
    },
  };
}
