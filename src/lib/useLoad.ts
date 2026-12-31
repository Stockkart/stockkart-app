/**
 * Loads one thing for a screen and keeps the three states a screen draws: loading (skeleton),
 * ready (the data), failed (a Notice with Retry). `reload()` runs it again (pull to refresh keeps
 * the old data on screen while it runs). A load whose screen has gone, or that a newer load
 * replaced, never writes its answer.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export type Loaded<T> =
  | { status: 'loading'; data: T | null; error: null }
  | { status: 'ready'; data: T; error: null }
  | { status: 'failed'; data: T | null; error: unknown };

export interface UseLoad<T> {
  state: Loaded<T>;
  /** True while a reload runs over data already shown. */
  refreshing: boolean;
  reload(): void;
}

export function useLoad<T>(load: () => Promise<T>, deps: readonly unknown[]): UseLoad<T> {
  const [state, setState] = useState<Loaded<T>>({ status: 'loading', data: null, error: null });
  const [refreshing, setRefreshing] = useState(false);
  const run = useRef(0);
  const loader = useRef(load);
  loader.current = load;

  const start = useCallback((refresh: boolean) => {
    const id = ++run.current;
    // A reload over data on screen keeps it there; with nothing shown yet it is a first load.
    setState((s) =>
      refresh && s.data != null ? s : { status: 'loading', data: s.data, error: null },
    );
    if (refresh) setRefreshing(true);
    loader.current().then(
      (data) => {
        if (id !== run.current) return;
        setState({ status: 'ready', data, error: null });
        setRefreshing(false);
      },
      (error: unknown) => {
        if (id !== run.current) return;
        setState((s) => ({ status: 'failed', data: s.data, error }));
        setRefreshing(false);
      },
    );
  }, []);

  useEffect(() => {
    start(false);
    return () => {
      run.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const reload = useCallback(() => start(true), [start]);
  return { state, refreshing, reload };
}
