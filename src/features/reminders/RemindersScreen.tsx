/**
 * Reminders (the web's Reminders page): every reminder of the shop, soonest first
 * (`GET /reminders/details`, 50 a page while scrolling), with the expiry summary on top
 * (`GET /reminders/expiry-buckets`). Chips filter the loaded rows: To do (not done yet), Done,
 * All. Tap a reminder for the detail (mark done, remind me again); "New reminder" opens the form.
 * A plan without reminders gets the server's reason.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';

import type { ReminderRow } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  EmptyState,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import { usePagedList } from '../../lib/usePagedList';
import type { RootNavigation } from '../../navigation/routes';
import { GroupedList } from '../sales/GroupedList';
import {
  filterReminders,
  isOpen,
  noteIsTitle,
  reminderDue,
  reminderTitle,
  statusLabel,
  whenText,
  type ReminderFilter,
} from './reminderView';

export const REMINDER_PAGE = 50;

const FILTERS: readonly Choice<ReminderFilter>[] = [
  { value: 'open', label: t('reminders.filterOpen') },
  { value: 'done', label: t('reminders.filterDone') },
  { value: 'all', label: t('reminders.filterAll') },
];

/**
 * One row's second line: when it is due (or its status) and the time. The note is the row's title;
 * it is printed here only when the title is a product's name.
 */
export function reminderLine(row: ReminderRow, now: Date = new Date()): string {
  const due = nb(
    isOpen(row.status) ? reminderDue(row.reminderAt, now).text : statusLabel(row.status),
  );
  return dotJoin(
    due,
    nb(whenText(row.reminderAt, now)),
    noteIsTitle(row) ? null : row.notes?.trim(),
  );
}

export function RemindersScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const [filter, setFilter] = useState<ReminderFilter>('open');
  const list = usePagedList<ReminderRow>(
    async (_q, page) => {
      const answer = await client.reminders(page, REMINDER_PAGE);
      return {
        rows: answer?.data ?? [],
        more: page + 1 < (Number(answer?.meta?.totalPages) || 0),
      };
    },
    '',
    (r) => r.id,
    [client, shop.shopId],
  );
  const buckets = useLoad(() => client.expiryBuckets(30), [client, shop.shopId]);
  useFocusReload(() => {
    list.reload();
    buckets.reload();
  });
  const rows = filterReminders(list.rows, filter);
  const failure = list.status === 'failed' ? errorText(list.error) : null;
  const b = buckets.state.data;

  return (
    <Screen
      title={t('reminders.title')}
      onBack={() => navigation.goBack()}
      backTestID="reminders-back"
      testID="reminders"
      footer={
        failure && !failure.retry ? undefined : (
          <PrimaryButton
            label={t('reminders.new')}
            icon="plus"
            onPress={() => navigation.navigate('ReminderForm', undefined)}
            testID="reminders-new"
          />
        )
      }
    >
      <GroupedList
        rows={list.status === 'loading' ? [] : rows}
        keyOf={(r) => r.id}
        refreshing={list.refreshing}
        onRefresh={() => {
          list.reload();
          buckets.reload();
        }}
        onEndReached={list.loadMore}
        header={
          <>
            {failure ? (
              <Notice
                tone={failure.line ? 'warning' : 'danger'}
                title={failure.title}
                line={failure.line}
                action={
                  failure.retry
                    ? { label: t('common.retry'), icon: 'refresh', onPress: list.reload }
                    : undefined
                }
                testID="reminders-error"
              />
            ) : null}
            {failure && !failure.retry ? null : (
              <ChoiceChips
                choices={FILTERS}
                value={filter}
                onChange={setFilter}
                label={t('reminders.title')}
                layout="fill"
                testID="reminders-filter"
              />
            )}
            {list.status === 'loading' ? (
              <SkeletonList rows={5} testID="reminders-loading" />
            ) : null}
          </>
        }
        empty={
          list.status === 'ready' ? (
            <EmptyState
              icon="bell"
              sentence={
                filter === 'done'
                  ? t('reminders.noneDone')
                  : filter === 'open'
                  ? t('reminders.noneOpen')
                  : t('reminders.none')
              }
              testID="reminders-none"
            />
          ) : null
        }
        footer={
          <>
            {list.loadingMore ? <SkeletonList rows={2} testID="reminders-more" /> : null}
            {b ? (
              <Card testID="reminders-expiry">
                <AppText variant="secondary" color="textSecondary">
                  {t('reminders.expiryTitle')}
                </AppText>
                <AppText testID="reminders-expiry-line">
                  {dotJoin(
                    nb(t('reminders.expiryExpired', { count: count(b.expired) })),
                    nb(t('reminders.expiryWeek', { count: count(b.expiringWithin7Days) })),
                    nb(
                      t('reminders.expirySoon', {
                        count: count(b.expiringSoonTotal),
                        days: b.expiringSoonDays || 30,
                      }),
                    ),
                  )}
                </AppText>
              </Card>
            ) : null}
          </>
        }
        renderRow={(item, last) => {
          const open = isOpen(item.status);
          const overdue = open && reminderDue(item.reminderAt).days < 0;
          return (
            <ListRow
              label={reminderTitle(item)}
              line={reminderLine(item)}
              lineTone={overdue ? 'danger' : 'secondary'}
              onPress={() => navigation.navigate('ReminderDetail', { reminder: item })}
              last={last}
              testID={`reminders-row-${item.id}`}
            />
          );
        }}
        testID="reminders-list"
      />
    </Screen>
  );
}
