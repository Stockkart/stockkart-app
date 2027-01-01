/**
 * The table board, the cashier's queue of phone orders and the kitchen lists, read together and
 * again every 5 s while the screen is in front (the web's three polled queries). A failed poll
 * keeps the last answer and says so; `loadedAt` is the time of the last good read, which the cards
 * count minutes from.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { CafeTableBoard, CafeTableOrder } from '../../../api/cafeContracts';
import { useServices } from '../../../app/services';
import { usePolling } from '../usePolling';
import { POLL_MS } from './boardView';

export interface CafeBoardData {
  board: CafeTableBoard | null;
  /** The cashier's queue, every table. */
  orders: CafeTableOrder[];
  /** Phone orders in the kitchen and not served. */
  cooking: CafeTableOrder[];
  /** Phone orders served in the last day. */
  delivered: CafeTableOrder[];
  /** The queue has been read at least once (a sound must not ring for what was already there). */
  queueLoaded: boolean;
  loadedAt: number;
  /** The last read failed; the data shown is the one before. */
  stale: unknown;
  refresh: () => Promise<void>;
}

export function useCafeBoard(first?: CafeTableBoard | null): CafeBoardData {
  const { client } = useServices();
  const [board, setBoard] = useState<CafeTableBoard | null>(first ?? null);
  const [lists, setLists] = useState<{
    orders: CafeTableOrder[];
    cooking: CafeTableOrder[];
    delivered: CafeTableOrder[];
    loaded: boolean;
  }>({ orders: [], cooking: [], delivered: [], loaded: false });
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  const [stale, setStale] = useState<unknown>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );
  useEffect(() => {
    if (first) setBoard(first);
  }, [first]);

  const refresh = useCallback(async () => {
    const [nextBoard, orders, kitchen] = await Promise.allSettled([
      client.tableBoard(),
      client.tableOrders(),
      client.tableKitchen(),
    ]);
    if (!live.current) return;
    if (nextBoard.status === 'fulfilled') {
      setBoard(nextBoard.value);
      setLoadedAt(Date.now());
      setStale(null);
    } else {
      setStale(nextBoard.reason);
    }
    if (orders.status === 'fulfilled' || kitchen.status === 'fulfilled') {
      setLists((old) => ({
        orders: orders.status === 'fulfilled' ? orders.value : old.orders,
        cooking: kitchen.status === 'fulfilled' ? kitchen.value.cooking : old.cooking,
        delivered: kitchen.status === 'fulfilled' ? kitchen.value.delivered : old.delivered,
        loaded: old.loaded || orders.status === 'fulfilled',
      }));
    }
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  usePolling(() => void refresh(), POLL_MS);

  return {
    board,
    orders: lists.orders,
    cooking: lists.cooking,
    delivered: lists.delivered,
    queueLoaded: lists.loaded,
    loadedAt,
    stale,
    refresh,
  };
}
