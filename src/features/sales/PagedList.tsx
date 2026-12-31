/**
 * A wave 2 list on screen: a skeleton while the first page loads, the failure with Try again, the
 * empty sentence only after loading, the rows with pull to refresh, and "Show more" while the
 * server has more pages (also loaded when the list reaches its end).
 */
import type { ReactElement } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { EmptyState, Notice, SkeletonList, TextButton } from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useTheme } from '../../theme';
import type { Paged } from './usePaged';

export function PagedList<T>({
  paged,
  keyOf,
  renderRow,
  empty,
  header,
  testID,
}: {
  paged: Paged<T>;
  keyOf: (row: T) => string;
  renderRow: (row: T) => ReactElement;
  empty: string;
  header?: ReactElement;
  testID: string;
}) {
  const { tokens } = useTheme();
  if (paged.status === 'loading' && paged.rows.length === 0) {
    return (
      <View style={{ gap: tokens.space.md }}>
        {header}
        <SkeletonList rows={4} testID={`${testID}-loading`} />
      </View>
    );
  }
  const failure = paged.error ? errorText(paged.error) : null;
  return (
    <FlatList
      data={paged.rows}
      keyExtractor={keyOf}
      renderItem={({ item }) => renderRow(item)}
      ItemSeparatorComponent={() => <View style={{ height: tokens.space.sm }} />}
      ListHeaderComponent={
        <View style={{ gap: tokens.space.md, marginBottom: tokens.space.md }}>
          {header}
          {failure ? (
            <Notice
              tone="danger"
              title={failure.title}
              line={failure.line}
              action={{ label: t('common.retry'), icon: 'refresh', onPress: paged.refresh }}
              testID={`${testID}-error`}
            />
          ) : null}
        </View>
      }
      ListEmptyComponent={
        paged.status === 'ready' ? <EmptyState sentence={empty} testID={`${testID}-none`} /> : null
      }
      ListFooterComponent={
        paged.more ? (
          <View style={{ marginTop: tokens.space.sm }}>
            <TextButton
              label={paged.loadingMore ? t('common.loading') : t('history.showMore')}
              onPress={paged.loadMore}
              testID={`${testID}-more`}
            />
          </View>
        ) : null
      }
      onEndReached={paged.loadMore}
      onEndReachedThreshold={0.5}
      refreshControl={<RefreshControl refreshing={paged.refreshing} onRefresh={paged.refresh} />}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: tokens.space.lg }}
      testID={testID}
    />
  );
}
