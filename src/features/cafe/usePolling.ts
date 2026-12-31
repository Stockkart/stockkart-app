/**
 * Runs `run` every `ms` while the screen is in front and the app is open (the web polls the table
 * board, the phone orders and the kitchen list every 5 s). A blur or the app going to the
 * background stops it; coming back runs it at once, so a stale "free" table is never tapped.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

export function usePolling(run: () => void, ms: number): void {
  const navigation = useNavigation();
  const latest = useRef(run);
  latest.current = run;

  useEffect(() => {
    let focused = true;
    let active = AppState.currentState === 'active';
    let timer: ReturnType<typeof setInterval> | null = null;
    const update = (fire: boolean) => {
      const on = focused && active;
      if (on && !timer) {
        if (fire) latest.current();
        timer = setInterval(() => latest.current(), ms);
      } else if (!on && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
    update(false);
    const offFocus = navigation.addListener('focus', () => {
      focused = true;
      update(true);
    });
    const offBlur = navigation.addListener('blur', () => {
      focused = false;
      update(false);
    });
    const app = AppState.addEventListener('change', (status) => {
      active = status === 'active';
      update(true);
    });
    return () => {
      if (timer) clearInterval(timer);
      offFocus();
      offBlur();
      app.remove();
    };
  }, [navigation, ms]);
}
