/**
 * A list read a page at a time, for a search box: the first page loads at once, a changed search
 * waits `debounceMs` and starts again at page 0, `loadMore()` adds the next page (rows already
 * shown are not repeated), and `reload()` reads page 0 again while the old rows stay on screen
 * (pull to refresh). An answer for an older search, or after the screen has gone, is dropped.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface PageAnswer<T> {
  rows: T[];
  /** The server has a page after this one. */
  more: boolean;
}

export interface PagedList<T> {
  status: 'loading' | 'ready' | 'failed';
  rows: T[];
  error: unknown;
  more: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  reload(): void;
  loadMore(): void;
}

export function usePagedList<T>(
  load: (query: string, page: number) => Promise<PageAnswer<T>>,
  query: string,
  keyOf: (row: T) => string,
  deps: readonly unknown[],
  debounceMs = 300,
): PagedList<T> {
  const [rows, setRows] = useState<T[]>([]);
  const [status, setStatus] = useState<PagedList<T>['status']>('loading');
  const [error, setError] = useState<unknown>(null);
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const run = useRef(0);
  const page = useRef(0);
  const loader = useRef(load);
  loader.current = load;
  const keyRef = useRef(keyOf);
  keyRef.current = keyOf;
  const queryRef = useRef(query);
  queryRef.current = query;
  const first = useRef(true);

  const start = useCallback((refresh: boolean) => {
    const id = ++run.current;
    if (refresh) setRefreshing(true);
    else setStatus('loading');
    setLoadingMore(false);
    loader.current(queryRef.current, 0).then(
      (answer) => {
        if (id !== run.current) return;
        page.current = 0;
        setRows(answer.rows);
        setMore(answer.more);
        setError(null);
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
    // The first load runs at once; a typed search waits for the typing to stop.
    if (first.current) {
      first.current = false;
      start(false);
      return () => {
        run.current += 1;
      };
    }
    setStatus('loading');
    const timer = setTimeout(() => start(false), debounceMs);
    return () => {
      clearTimeout(timer);
      run.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, ...deps]);

  const reload = useCallback(() => start(true), [start]);

  const loadMore = useCallback(() => {
    if (!more || loadingMore || status !== 'ready') return;
    const id = run.current;
    const next = page.current + 1;
    setLoadingMore(true);
    loader.current(queryRef.current, next).then(
      (answer) => {
        if (id !== run.current) return;
        page.current = next;
        setRows((old) => {
          const seen = new Set(old.map((r) => keyRef.current(r)));
          return [...old, ...answer.rows.filter((r) => !seen.has(keyRef.current(r)))];
        });
        setMore(answer.more);
        setLoadingMore(false);
      },
      () => {
        if (id !== run.current) return;
        // A failed next page leaves the rows shown; scrolling again tries once more.
        setLoadingMore(false);
      },
    );
  }, [more, loadingMore, status]);

  return { status, rows, error, more, refreshing, loadingMore, reload, loadMore };
}
