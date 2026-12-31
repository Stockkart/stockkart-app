/**
 * A wave 2 list on screen: a skeleton while the first page loads, the failure with Try again, the
 * empty sentence only after loading, the rows in one card (`GroupedList`) with pull to refresh,
 * and "Show more" while the server has more pages (also loaded when the list nears its end).
 */
import type { ReactElement } from 'react';
import { View } from 'react-native';

import { EmptyState, Notice, SkeletonList, TextButton, type IconName } from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useTheme } from '../../theme';
import { GroupedList } from './GroupedList';
import type { Paged } from './usePaged';

export function PagedList<T>({
  paged,
  keyOf,
  renderRow,
  empty,
  emptyIcon,
  header,
  testID,
}: {
  paged: Paged<T>;
  keyOf: (row: T) => string;
  renderRow: (row: T, last: boolean) => ReactElement;
  empty: string;
  emptyIcon?: IconName;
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
    <GroupedList
      rows={paged.rows}
      keyOf={keyOf}
      renderRow={renderRow}
      header={
        <>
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
        </>
      }
      empty={
        paged.status === 'ready' ? (
          <EmptyState sentence={empty} icon={emptyIcon} testID={`${testID}-none`} />
        ) : null
      }
      footer={
        paged.more ? (
          <TextButton
            label={paged.loadingMore ? t('common.loading') : t('history.showMore')}
            onPress={paged.loadMore}
            testID={`${testID}-more`}
          />
        ) : null
      }
      onEndReached={paged.loadMore}
      refreshing={paged.refreshing}
      onRefresh={paged.refresh}
      testID={testID}
    />
  );
}
