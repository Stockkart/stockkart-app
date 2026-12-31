/**
 * A list that loads page by page: the first page on open (skeleton), the next one on "Show more"
 * or at the end of the list, pull to refresh (keeps the rows on screen), and a failure as a
 * Notice. `load(n)` gets a 0-based page number; a screen adds one for the 1-based endpoints.
 * A load that a newer one replaced (new filter, refresh) never writes its answer.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { appendPage } from './salesView';

export interface Page<T> {
  rows: T[];
  more: boolean;
}

export interface Paged<T> {
  rows: T[];
  status: 'loading' | 'ready' | 'failed';
  error: unknown;
  more: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  refresh(): void;
  loadMore(): void;
}

export function usePaged<T>(
  load: (page: number) => Promise<Page<T>>,
  key: (row: T) => string,
  deps: readonly unknown[],
): Paged<T> {
  const [rows, setRows] = useState<T[]>([]);
  const [status, setStatus] = useState<Paged<T>['status']>('loading');
  const [error, setError] = useState<unknown>(null);
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const page = useRef(0);
  const run = useRef(0);
  const loader = useRef(load);
  loader.current = load;
  const keyOf = useRef(key);
  keyOf.current = key;

  const start = useCallback((refresh: boolean) => {
    const id = ++run.current;
    if (refresh) setRefreshing(true);
    else {
      setRows([]);
      setStatus('loading');
    }
    setError(null);
    setLoadingMore(false);
    loader.current(0).then(
      (answer) => {
        if (id !== run.current) return;
        page.current = 0;
        setRows(answer.rows);
        setMore(answer.more);
        setStatus('ready');
        setRefreshing(false);
      },
      (failure: unknown) => {
        if (id !== run.current) return;
        setError(failure);
        setStatus('failed');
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

  const loadMore = useCallback(() => {
    if (!more || loadingMore || status !== 'ready') return;
    const id = run.current;
    const next = page.current + 1;
    setLoadingMore(true);
    loader.current(next).then(
      (answer) => {
        if (id !== run.current) return;
        page.current = next;
        setRows((shown) => appendPage(shown, answer.rows, keyOf.current));
        setMore(answer.more);
        setLoadingMore(false);
      },
      (failure: unknown) => {
        if (id !== run.current) return;
        setError(failure);
        setLoadingMore(false);
      },
    );
  }, [more, loadingMore, status]);

  const refresh = useCallback(() => start(true), [start]);
  return { rows, status, error, more, refreshing, loadingMore, refresh, loadMore };
}
