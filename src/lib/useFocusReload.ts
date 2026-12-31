/**
 * Runs `reload` each time the screen comes back into focus (back from a pushed screen, or back to
 * its tab), but not on the first focus: the first load is the screen's own.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef } from 'react';

export function useFocusReload(reload: () => void): void {
  const navigation = useNavigation();
  const first = useRef(true);
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        if (first.current) {
          first.current = false;
          return;
        }
        latest.current();
      }),
    [navigation],
  );
}
