/**
 * Attendance requests, all of them (the web's Attendance requests page with its Waiting /
 * Approved / Rejected / All switch): what each worker asked for, what was marked when the times
 * were corrected, and the note sent back. A waiting request opens the approve screen (corrected
 * times, or Reject). The inbox (Requests) stays the place for one-tap decisions; this is the
 * history. Newest first, 50 at a time.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type {
  AttendanceRequestFull,
  AttendanceRequestStatus,
} from '../../../api/staffAttendanceCalls';
import { useServices, useShop } from '../../../app/services';
import {
  Chip,
  ChoiceChips,
  dayLabel,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  SecondaryButton,
  SkeletonList,
  type Choice,
  type ChipTone,
} from '../../../components';
import { t, type StringId } from '../../../i18n';
import { dotJoin } from '../../../lib/text';
import { useFocusReload } from '../../../lib/useFocusReload';
import type { RootNavigation } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ActionFailed, LoadFailed, StaffScreen } from '../staffKit';
import {
  askReasonText,
  markedLine,
  REQUEST_FILTERS,
  requestStatusText,
  requestTimesLine,
  type RequestFilter,
} from './requestTimes';
import { usePaged } from './usePaged';

const FILTER_TEXT: Record<RequestFilter, StringId> = {
  PENDING: 'staffAttAsked.waiting',
  APPROVED: 'staffRequests.approved',
  REJECTED: 'staffRequests.rejected',
  ALL: 'staffAttAsked.all',
};

const STATUS_TONE: Record<AttendanceRequestStatus, ChipTone> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  WITHDRAWN: 'neutral',
};

/** Everything about a request under the worker's name, one fact per line. */
export function askedLines(request: AttendanceRequestFull): string {
  return [
    dotJoin(dayLabel(request.date), requestTimesLine(request)),
    dotJoin(
      askReasonText(request.reason),
      request.note ? t('staffRequests.quote', { words: request.note }) : null,
    ),
    markedLine(request),
    request.decisionNote ? t('staffAttAsked.note', { text: request.decisionNote }) : null,
  ]
    .filter(Boolean)
    .join('\n');
}

export function StaffAttendanceRequestsScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [filter, setFilter] = useState<RequestFilter>('PENDING');
  const list = usePaged<AttendanceRequestFull>(
    async (page) => {
      const answer = await client.attendanceRequestsPage({
        status: filter === 'ALL' ? null : filter,
        page,
      });
      return { items: answer.items ?? [], total: answer.totalItems };
    },
    [client, shop.shopId, filter],
  );
  useFocusReload(list.reload);

  const chips: readonly Choice<RequestFilter>[] = REQUEST_FILTERS.map((f) => ({
    value: f,
    label: t(FILTER_TEXT[f]),
  }));

  return (
    <StaffScreen
      title={t('staffAttAsked.title')}
      area="requests"
      testID="asked"
      refreshing={list.refreshing}
      onRefresh={list.reload}
    >
      {(gate) =>
        !gate.can('MARK_ATTENDANCE') ? (
          <Notice tone="info" title={t('staff.notAllowed')} testID="asked-not-allowed" />
        ) : (
          <View style={{ gap: tokens.space.md }}>
            <ChoiceChips
              choices={chips}
              value={filter}
              onChange={setFilter}
              label={t('staffAttAsked.title')}
              layout="scroll"
              testID="asked-filter"
            />
            {list.state.status === 'failed' ? (
              <LoadFailed error={list.state.error} onRetry={list.reload} testID="asked-error" />
            ) : list.state.status === 'loading' ? (
              <SkeletonList rows={4} testID="asked-loading" />
            ) : list.items.length === 0 ? (
              <EmptyState
                sentence={
                  filter === 'PENDING' ? t('staffAttAsked.noneWaiting') : t('staffAttAsked.none')
                }
                testID="asked-none"
              />
            ) : (
              <ListCard testID="asked-rows">
                {list.items.map((request, i) => (
                  <ListRow
                    key={request.id}
                    label={
                      request.employeeName?.trim() || request.employeeCode || t('common.unnamed')
                    }
                    line={askedLines(request)}
                    trailing={
                      <Chip
                        label={requestStatusText(request.status)}
                        tone={STATUS_TONE[request.status] ?? 'neutral'}
                      />
                    }
                    trailingBelow
                    onPress={
                      request.status === 'PENDING'
                        ? () => navigation.navigate('StaffAttendanceApprove', { id: request.id })
                        : undefined
                    }
                    last={i === list.items.length - 1}
                    testID={`asked-row-${request.id}`}
                  />
                ))}
              </ListCard>
            )}
            <ActionFailed error={list.moreError} testID="asked-more-error" />
            {list.hasMore ? (
              <SecondaryButton
                label={t('staffAttAsked.showMore')}
                loading={list.loadingMore}
                disabled={list.loadingMore}
                onPress={list.showMore}
                testID="asked-show-more"
              />
            ) : null}
          </View>
        )
      }
    </StaffScreen>
  );
}
