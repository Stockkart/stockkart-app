/**
 * The one list style of the counter screens: every row of a search or result list sits in one
 * card with hairlines between rows (as on Home and Credit), under an optional header (search box,
 * filter chips) that scrolls with it. Pull to refresh, and the next page loads when the list is
 * scrolled near its end. `renderRow` gets `last` for the row that closes the card.
 */
import type { ReactElement, ReactNode } from 'react';
import {
  RefreshControl,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { ListCard } from '../../components';
import { useTheme } from '../../theme';

/** How close to the end (dp) the list is when the next page is asked for. */
const END_REACHED_DP = 240;

export interface GroupedListProps<T> {
  rows: readonly T[];
  keyOf: (row: T) => string;
  renderRow: (row: T, last: boolean, index: number) => ReactElement;
  /** Above the card: search, chips, notices. */
  header?: ReactNode;
  /** Shown in place of the card when there are no rows. */
  empty?: ReactNode;
  /** Under the card: "Show more", a loading row, a note. */
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  onEndReached?: () => void;
  /** Extra padding of the scrolling content (a tab screen pads itself). */
  contentPadding?: { top?: number; horizontal?: number; bottom?: number };
  testID?: string;
}

export function GroupedList<T>({
  rows,
  keyOf,
  renderRow,
  header,
  empty,
  footer,
  refreshing = false,
  onRefresh,
  onEndReached,
  contentPadding,
  testID,
}: GroupedListProps<T>) {
  const { tokens } = useTheme();
  function scrolled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!onEndReached) return;
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - END_REACHED_DP) {
      onEndReached();
    }
  }
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{
        gap: tokens.space.md,
        paddingTop: contentPadding?.top ?? 0,
        paddingHorizontal: contentPadding?.horizontal ?? 0,
        paddingBottom: contentPadding?.bottom ?? tokens.space.lg,
      }}
      keyboardShouldPersistTaps="handled"
      onScroll={onEndReached ? scrolled : undefined}
      scrollEventThrottle={64}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[tokens.color.brand]}
          />
        ) : undefined
      }
      testID={testID}
    >
      {header}
      {rows.length > 0 ? (
        <ListCard testID={testID ? `${testID}-card` : undefined}>
          {rows.map((row, i) => (
            <View key={keyOf(row)}>{renderRow(row, i === rows.length - 1, i)}</View>
          ))}
        </ListCard>
      ) : (
        empty
      )}
      {footer}
    </ScrollView>
  );
}
