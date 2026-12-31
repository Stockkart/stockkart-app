/**
 * A report screen whose charts load one after another, each only when the user has scrolled near
 * it (the server runs three analytics calls at once and answers 503 beyond that; see
 * `chartQueue.ts`). {@link ChartScroll} is the screen's body; {@link useLazyLoad} is what a chart
 * section loads with.
 *
 * A section must be a direct child of `ChartScroll` and put the hook's `onLayout` on its outer
 * view: its position against the lowest point the viewport has shown decides when it loads. Where
 * layout is never reported (the test renderer), every section loads, still one at a time.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  RefreshControl,
  ScrollView,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import type { Loaded } from '../../../lib/useLoad';
import { useTheme } from '../../../theme';
import { isNear } from './chartMath';
import { createChartQueue, type ChartQueue } from './chartQueue';

interface LazyContext {
  queue: ChartQueue;
  /** The lowest content y the viewport has shown; null until the scroll view is laid out. */
  reached: number | null;
  /** Layout was never reported: load everything in order. */
  everything: boolean;
}

const Context = createContext<LazyContext | null>(null);

/** How long to wait for a first layout before deciding there will be none. */
const LAYOUT_WAIT_MS = 250;

export function ChartScroll({
  refreshing,
  onRefresh,
  children,
  testID,
}: {
  refreshing: boolean;
  onRefresh?: () => void;
  children: ReactNode;
  testID?: string;
}) {
  const { tokens } = useTheme();
  const queue = useRef<ChartQueue | null>(null);
  if (!queue.current) queue.current = createChartQueue();
  const [reached, setReached] = useState<number | null>(null);
  const [everything, setEverything] = useState(false);
  const height = useRef(0);
  const laidOut = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!laidOut.current) setEverything(true);
    }, LAYOUT_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  const reach = useCallback((bottom: number) => {
    setReached((was) => (was === null || bottom > was ? bottom : was));
  }, []);
  const onLayout = (e: LayoutChangeEvent) => {
    laidOut.current = true;
    height.current = e.nativeEvent.layout.height;
    reach(height.current);
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    reach(
      e.nativeEvent.contentOffset.y + (height.current || e.nativeEvent.layoutMeasurement.height),
    );
  };
  const value = useMemo(
    () => ({ queue: queue.current as ChartQueue, reached, everything }),
    [reached, everything],
  );

  return (
    <Context.Provider value={value}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[tokens.color.brand]}
            />
          ) : undefined
        }
        keyboardShouldPersistTaps="handled"
        onLayout={onLayout}
        onScroll={onScroll}
        scrollEventThrottle={120}
        testID={testID}
      >
        {children}
      </ScrollView>
    </Context.Provider>
  );
}

export interface LazyLoad<T> {
  state: Loaded<T>;
  /** Not asked for yet: the section is still below what the user has scrolled to. */
  waiting: boolean;
  reload(): void;
  /** Put this on the section's outer view. */
  onLayout(e: LayoutChangeEvent): void;
}

/**
 * Loads a chart section through the screen's queue once the section is near the viewport. New
 * `deps` (another period, a chip) load again; `skip` keeps it idle (the data came another way).
 */
export function useLazyLoad<T>(
  load: () => Promise<T>,
  deps: readonly unknown[],
  skip = false,
): LazyLoad<T> {
  const context = useContext(Context);
  const fallback = useRef<ChartQueue | null>(null);
  if (!context && !fallback.current) fallback.current = createChartQueue();
  const queue = context?.queue ?? (fallback.current as ChartQueue);
  const [y, setY] = useState<number | null>(null);
  const [state, setState] = useState<Loaded<T>>({ status: 'loading', data: null, error: null });
  const [asked, setAsked] = useState(false);
  const run = useRef(0);
  const loader = useRef(load);
  loader.current = load;
  const near = !context || context.everything || isNear(y, context.reached);

  const start = useCallback(() => {
    const id = ++run.current;
    setAsked(true);
    setState((s) => ({ status: 'loading', data: s.data, error: null }));
    queue
      .add(() => (id === run.current ? loader.current() : Promise.reject(new Error('stale'))))
      .then(
        (data) => {
          if (id === run.current) setState({ status: 'ready', data, error: null });
        },
        (error: unknown) => {
          if (id === run.current) setState((s) => ({ status: 'failed', data: s.data, error }));
        },
      );
  }, [queue]);

  // New inputs: forget the old answer and wait to be near again.
  useEffect(() => {
    run.current += 1;
    setAsked(false);
    setState({ status: 'loading', data: null, error: null });
    return () => {
      run.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (near && !asked && !skip) start();
  }, [near, asked, skip, start]);

  const onLayout = useCallback((e: LayoutChangeEvent) => setY(e.nativeEvent.layout.y), []);
  return { state, waiting: !asked, reload: start, onLayout };
}
