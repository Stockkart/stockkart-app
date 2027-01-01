/**
 * A server-paged list on a phone: the first page loads like any screen (`useLoad`), "Show more"
 * appends the next page, and a reload starts again from the first page. The server's total says
 * whether there is more.
 */
import { useEffect, useRef, useState } from 'react';

import { useLoad, type Loaded } from '../../../lib/useLoad';

export interface Page<T> {
  items: T[];
  /** The server's count of every row the filter matches. */
  total: number;
}

export interface UsePaged<T> {
  state: Loaded<Page<T>>;
  items: T[];
  hasMore: boolean;
  loadingMore: boolean;
  /** The refusal of the last "Show more", if it failed. */
  moreError: unknown;
  refreshing: boolean;
  showMore(): void;
  reload(): void;
}

export function usePaged<T>(
  load: (page: number) => Promise<Page<T>>,
  deps: readonly unknown[],
): UsePaged<T> {
  const { state, refreshing, reload } = useLoad(() => load(0), deps);
  const [extra, setExtra] = useState<{ items: T[]; page: number }>({ items: [], page: 0 });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);
  const run = useRef(0);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    // A new first page (a reload, another filter) drops the pages appended to the old one.
    run.current += 1;
    setExtra({ items: [], page: 0 });
    setLoadingMore(false);
    setMoreError(null);
  }, [state.data]);

  // While another filter's first page loads, the old rows are not shown under the new chip.
  const first = state.status === 'loading' ? null : state.data;
  const items = first ? [...first.items, ...extra.items] : [];
  const hasMore = first ? items.length < first.total : false;

  function showMore() {
    if (loadingMore || !hasMore) return;
    const id = run.current;
    const page = extra.page + 1;
    setLoadingMore(true);
    setMoreError(null);
    loader.current(page).then(
      (next) => {
        if (id !== run.current) return;
        setExtra((e) => ({ items: [...e.items, ...next.items], page }));
        setLoadingMore(false);
      },
      (error: unknown) => {
        if (id !== run.current) return;
        setMoreError(error);
        setLoadingMore(false);
      },
    );
  }

  return { state, items, hasMore, loadingMore, moreError, refreshing, showMore, reload };
}
