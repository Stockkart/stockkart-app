/**
 * A paged report list: the first page through `useLoad` (skeleton, error, pull to refresh), then
 * "Show more" appends the next server page. A new first page (other filters, a refresh) drops
 * the pages appended to the old one. One "Show more" call runs at a time.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLoad, type UseLoad } from '../../lib/useLoad';

export interface Paged<P, R> extends UseLoad<P> {
  /** Every row loaded so far, first page first. */
  rows: R[];
  /** The server has more rows than are loaded. */
  canLoadMore: boolean;
  loadingMore: boolean;
  moreError: unknown;
  loadMore(): void;
}

export function usePaged<P, R>(
  load: (page: number) => Promise<P>,
  rowsOf: (page: P) => R[],
  totalOf: (page: P) => number,
  deps: readonly unknown[],
): Paged<P, R> {
  const first = useLoad(() => load(0), deps);
  const [extra, setExtra] = useState<R[][]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);
  const inFlight = useRef(false);
  const generation = useRef(0);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    generation.current += 1;
    setExtra([]);
    setMoreError(null);
  }, [first.state.data]);

  const firstRows = first.state.data ? rowsOf(first.state.data) : [];
  const rows = [...firstRows, ...extra.flat()];
  const total = first.state.data ? totalOf(first.state.data) : 0;
  const canLoadMore = first.state.status === 'ready' && rows.length < total;

  const loadMore = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    const gen = generation.current;
    setLoadingMore(true);
    setMoreError(null);
    loader
      .current(extra.length + 1)
      .then(
        (page) => {
          if (gen === generation.current) setExtra((pages) => [...pages, rowsOf(page)]);
        },
        (error: unknown) => {
          if (gen === generation.current) setMoreError(error);
        },
      )
      .finally(() => {
        inFlight.current = false;
        setLoadingMore(false);
      });
  }, [extra.length, rowsOf]);

  return { ...first, rows, canLoadMore, loadingMore, moreError, loadMore };
}
