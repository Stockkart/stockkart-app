/**
 * A chart card that loads its own data through the screen's queue (`LazyCharts.tsx`): a
 * placeholder the size of the chart while it waits or loads, the calm busy notice with Try again
 * when the server is full, then the chart.
 */
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Skeleton, SkeletonBlock } from '../../../components';
import { ReportProblem } from '../ReportParts';
import { ChartCard } from './Charts';
import type { LazyLoad } from './LazyCharts';

export function ChartSection<T>({
  title,
  note,
  lazy,
  controls,
  children,
  testID,
}: {
  title: string;
  note?: string;
  lazy: LazyLoad<T>;
  /** Chips above the chart; they stay while it loads. */
  controls?: ReactNode;
  children: (data: T) => ReactNode;
  testID: string;
}) {
  const { state } = lazy;
  return (
    <View onLayout={lazy.onLayout}>
      <ChartCard title={title} note={note} testID={testID}>
        {controls}
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={lazy.reload} testID={`${testID}-error`} />
        ) : state.status === 'ready' ? (
          children(state.data)
        ) : (
          <Skeleton testID={`${testID}-loading`}>
            <SkeletonBlock width="100%" height={132} />
          </Skeleton>
        )}
      </ChartCard>
    </View>
  );
}
