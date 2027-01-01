/**
 * Requests (the web's Leave requests, Attendance requests, Join requests and Profile changes, in
 * one inbox like the Team app's Approvals): everything waiting for this login's decision, oldest
 * first, with chips per kind. Approve is one tap; Reject asks for an optional note the worker sees.
 * An attendance request is approved as asked (`{}`), so all its sessions are kept; "Correct the
 * times" opens the approve screen, where every session can be changed. A new joiner who looks
 * like an existing person is reviewed first: link to that person, or create a new one.
 * A row leaves the list only after the server says yes; a refusal shows the server's words.
 * More (top bar): Record leave, Leave (every request, with history and Cancel leave), Leave left,
 * and Attendance requests (the decided ones too).
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { JoinRequestDetail } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  ChoiceChips,
  dayLabel,
  EmptyState,
  ListCard,
  ListRow,
  moreAction,
  Notice,
  SecondaryButton,
  SkeletonList,
  PrimaryButton,
  TextButton,
  type Choice,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { count } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  approvalCounts,
  approvalItems,
  approvalKindsFor,
  filtered,
  filtersFor,
  type ApprovalFilter,
  type ApprovalItem,
} from './approvals';
import { loadRequests } from './requestsLoad';
import { ActionFailed, LoadFailed, NoteSheet, StaffScreen, useStaffGate } from './staffKit';
import { sessionsText } from './today';

const FILTER_LABEL: Record<ApprovalFilter, StringId> = {
  ALL: 'staffRequests.all',
  LEAVE: 'staffRequests.leave',
  ATTENDANCE: 'staffRequests.attendance',
  PROFILE: 'staffRequests.profile',
  JOIN: 'staffRequests.join',
};

const ATTENDANCE_REASON: Record<string, StringId> = {
  NO_INTERNET: 'staffRequests.reasonNoInternet',
  PHONE_NOT_WORKING: 'staffRequests.reasonPhone',
  FORGOT: 'staffRequests.reasonForgot',
  OTHER: 'staffRequests.reasonOther',
};

function dates(from: string, to: string): string {
  return from === to
    ? dayLabel(from)
    : t('staffRequests.dateRange', { from: dayLabel(from), to: dayLabel(to) });
}

/** What the request is, in one line under the name. */
export function requestLine(item: ApprovalItem): string {
  switch (item.kind) {
    case 'leave':
    case 'leaveCancel': {
      const l = item.leave;
      const what = t('staffRequests.leaveLine', {
        type: l.leaveTypeName ?? t('staffRequests.leaveType'),
        dates: dates(l.fromDate, l.toDate),
        days: count(l.days),
      });
      return item.kind === 'leaveCancel' ? t('staffRequests.cancelLine', { leave: what }) : what;
    }
    case 'attendance': {
      const r = item.request;
      const sessions =
        r.sessions && r.sessions.length > 0
          ? sessionsText(r.sessions)
          : sessionsText([{ in: r.checkIn ?? '', out: r.checkOut }]);
      return dotJoin(
        dayLabel(r.date),
        sessions,
        t(ATTENDANCE_REASON[r.reason] ?? 'staffRequests.reasonOther'),
      );
    }
    case 'profile': {
      const c = item.change;
      const parts: string[] = [];
      if (c.requested?.name && c.requested.name !== c.before?.name)
        parts.push(
          t('staffRequests.changeName', { from: c.before?.name ?? '', to: c.requested.name }),
        );
      if (c.requested?.phone && c.requested.phone !== c.before?.phone)
        parts.push(
          t('staffRequests.changePhone', { from: c.before?.phone ?? '', to: c.requested.phone }),
        );
      return parts.join(' · ') || t('staffRequests.profileLine');
    }
    case 'join':
      return [t('staffRequests.joinLine'), item.join.phone].filter(Boolean).join(' · ');
  }
}

/** A worker's own words (leave reason, attendance note), when they gave some. */
function theirWords(item: ApprovalItem): string | null {
  if (item.kind === 'leave') return item.leave.reason;
  if (item.kind === 'leaveCancel') return item.leave.cancelReason;
  if (item.kind === 'attendance') return item.request.note;
  return null;
}

type Reject = { item: ApprovalItem } | null;

export function StaffRequestsScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const access = useStaffGate();
  const gate = access.status === 'ready' ? access.gate : null;
  const { state, refreshing, reload } = useLoad(
    () => (gate ? loadRequests(client, gate) : Promise.resolve(null)),
    [client, shop.shopId, gate !== null],
  );
  useFocusReload(reload);
  const [filter, setFilter] = useState<ApprovalFilter>('ALL');
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [rejecting, setRejecting] = useState<Reject>(null);
  const [sheetError, setSheetError] = useState<unknown>(null);
  const [review, setReview] = useState<JoinRequestDetail | null>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  const items = state.data ? approvalItems(state.data.lists) : [];

  async function run(
    id: string,
    action: () => Promise<unknown>,
    done: StringId,
    onError: (error: unknown) => void = setFailure,
  ): Promise<boolean> {
    if (busy) return false;
    setBusy(id);
    setFailure(null);
    setSheetError(null);
    setDoneLine(null);
    try {
      await action();
      setDoneLine(t(done));
      reload();
      return true;
    } catch (error) {
      onError(error);
      reload();
      return false;
    } finally {
      setBusy(null);
    }
  }

  function approve(item: ApprovalItem) {
    switch (item.kind) {
      case 'leave':
        return run(item.id, () => client.decideLeave(item.id, 'approve'), 'staffRequests.approved');
      case 'leaveCancel':
        return run(
          item.id,
          () => client.decideLeave(item.id, 'approve-cancel'),
          'staffRequests.leaveCancelled',
        );
      case 'attendance':
        return run(
          item.id,
          () => client.approveAttendanceRequest(item.id),
          'staffRequests.approved',
        );
      case 'profile':
        return run(
          item.id,
          () => client.decideProfileChange(item.id, true),
          'staffRequests.approved',
        );
      case 'join':
        return run(
          item.id,
          () => client.approveJoinRequest(item.id, { mode: 'CREATE' }),
          'staffRequests.joinAdded',
        );
    }
  }

  async function openReview(item: ApprovalItem) {
    if (busy) return;
    setBusy(item.id);
    setFailure(null);
    try {
      setReview(await client.joinRequest(item.id));
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  async function reject(item: ApprovalItem, note: string) {
    if (busy) return;
    setBusy(item.id);
    setSheetError(null);
    try {
      if (item.kind === 'leave') await client.decideLeave(item.id, 'reject', note);
      else if (item.kind === 'leaveCancel') await client.decideLeave(item.id, 'keep', note);
      else if (item.kind === 'attendance') await client.rejectAttendanceRequest(item.id, note);
      else if (item.kind === 'profile') await client.decideProfileChange(item.id, false, note);
      else await client.rejectJoinRequest(item.id, note);
      setRejecting(null);
      setDoneLine(
        t(item.kind === 'leaveCancel' ? 'staffRequests.leaveKept' : 'staffRequests.rejected'),
      );
      reload();
    } catch (error) {
      setSheetError(error);
    } finally {
      setBusy(null);
    }
  }

  const rejectItem = rejecting?.item ?? null;

  return (
    <StaffScreen
      title={t('staffRequests.title')}
      area="requests"
      testID="requests"
      refreshing={refreshing}
      onRefresh={reload}
      action={
        gate?.can('MARK_ATTENDANCE') || gate?.can('VIEW_ATTENDANCE')
          ? moreAction(() => setMore(true), 'requests-more')
          : undefined
      }
    >
      {(g) => {
        const kinds = approvalKindsFor(
          (
            ['VIEW_ATTENDANCE', 'APPROVE_LEAVE', 'MARK_ATTENDANCE', 'ADD_EDIT_EMPLOYEES'] as const
          ).filter((p) => g.can(p)),
        );
        const counts = approvalCounts(items);
        const chips: readonly Choice<ApprovalFilter>[] = filtersFor(kinds).map((f) => ({
          value: f,
          label: t(FILTER_LABEL[f], { count: counts[f] }),
        }));
        const shown = filtered(items, filter);
        return (
          <View style={{ gap: tokens.space.md }}>
            {state.status === 'failed' ? (
              <LoadFailed error={state.error} onRetry={reload} testID="requests-error" />
            ) : state.data?.error ? (
              <LoadFailed error={state.data.error} onRetry={reload} testID="requests-part-error" />
            ) : null}
            <ActionFailed error={failure} testID="requests-action-error" />
            {doneLine ? <Notice tone="success" title={doneLine} testID="requests-done" /> : null}
            {chips.length > 2 ? (
              <ChoiceChips
                choices={chips}
                value={filter}
                onChange={setFilter}
                label={t('staffRequests.title')}
                layout="scroll"
                testID="requests-filter"
              />
            ) : null}
            {!state.data && state.status === 'loading' ? (
              <SkeletonList rows={4} testID="requests-loading" />
            ) : state.data && shown.length === 0 ? (
              <EmptyState sentence={t('staffRequests.none')} testID="requests-none" />
            ) : (
              shown.map((item) => {
                const words = theirWords(item);
                const needsReview = item.kind === 'join' && item.join.hasPossibleMatch;
                return (
                  <Card key={`${item.kind}-${item.id}`} testID={`request-${item.id}`}>
                    <AppText variant="heading">{item.name}</AppText>
                    <AppText color="textSecondary">{requestLine(item)}</AppText>
                    {words ? (
                      <AppText color="textSecondary">{t('staffRequests.quote', { words })}</AppText>
                    ) : null}
                    {needsReview ? (
                      <AppText color="danger">{t('staffRequests.looksLike')}</AppText>
                    ) : null}
                    {item.kind === 'attendance' ? (
                      <View style={{ alignSelf: 'flex-start' }}>
                        <TextButton
                          label={t('staffRequests.correctTimes')}
                          icon="edit"
                          disabled={busy !== null}
                          onPress={() =>
                            navigation.navigate('StaffAttendanceApprove', { id: item.id })
                          }
                          testID={`request-${item.id}-times`}
                        />
                      </View>
                    ) : null}
                    <View
                      style={{
                        flexDirection: 'row',
                        gap: tokens.space.sm,
                        marginTop: tokens.space.sm,
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <SecondaryButton
                          label={
                            item.kind === 'leaveCancel'
                              ? t('staffRequests.keepLeave')
                              : t('staffRequests.reject')
                          }
                          disabled={busy !== null}
                          onPress={() => {
                            setSheetError(null);
                            setRejecting({ item });
                          }}
                          testID={`request-${item.id}-reject`}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          label={
                            needsReview
                              ? t('staffRequests.review')
                              : item.kind === 'leaveCancel'
                              ? t('staffRequests.cancelLeave')
                              : t('staffRequests.approve')
                          }
                          icon={needsReview ? 'person' : 'check'}
                          loading={busy === item.id}
                          disabled={busy !== null}
                          onPress={() => void (needsReview ? openReview(item) : approve(item))}
                          testID={`request-${item.id}-approve`}
                        />
                      </View>
                    </View>
                  </Card>
                );
              })
            )}

            <BottomSheet
              visible={more}
              closeLabel={t('common.cancel')}
              onClose={() => setMore(false)}
              title={t('common.moreActions')}
              testID="requests-more-sheet"
            >
              <ListCard>
                {g.can('MARK_ATTENDANCE') ? (
                  <ListRow
                    icon="plus"
                    label={t('staffRequests.recordLeave')}
                    line={t('staffRequests.recordLeaveLine')}
                    onPress={() => {
                      setMore(false);
                      navigation.navigate('StaffRecordLeave', undefined);
                    }}
                    last={!g.can('VIEW_ATTENDANCE')}
                    testID="requests-record-leave"
                  />
                ) : null}
                {g.can('VIEW_ATTENDANCE') ? (
                  <ListRow
                    icon="calendar"
                    label={t('staffAttLeave.title')}
                    line={t('staffRequests.leaveListLine')}
                    onPress={() => {
                      setMore(false);
                      navigation.navigate('StaffLeave', undefined);
                    }}
                    testID="requests-more-leave"
                  />
                ) : null}
                {g.can('VIEW_ATTENDANCE') ? (
                  <ListRow
                    icon="timer"
                    label={t('staffAttBalances.title')}
                    line={t('staffRequests.balancesLine')}
                    onPress={() => {
                      setMore(false);
                      navigation.navigate('StaffLeaveBalances', undefined);
                    }}
                    last={!g.can('MARK_ATTENDANCE')}
                    testID="requests-more-balances"
                  />
                ) : null}
                {g.can('MARK_ATTENDANCE') ? (
                  <ListRow
                    icon="history"
                    label={t('staffAttAsked.title')}
                    line={t('staffRequests.askedLine')}
                    onPress={() => {
                      setMore(false);
                      navigation.navigate('StaffAttendanceRequests');
                    }}
                    last
                    testID="requests-more-asked"
                  />
                ) : null}
              </ListCard>
            </BottomSheet>
            <NoteSheet
              visible={rejectItem !== null}
              title={
                rejectItem?.kind === 'leaveCancel'
                  ? t('staffRequests.keepLeaveQuestion', { name: rejectItem.name })
                  : t('staffRequests.rejectQuestion', { name: rejectItem?.name ?? '' })
              }
              explanation={t('staffRequests.noteSeen')}
              confirmLabel={
                rejectItem?.kind === 'leaveCancel'
                  ? t('staffRequests.keepLeave')
                  : t('staffRequests.reject')
              }
              noteLabel={t('staffRequests.note')}
              maxLength={
                rejectItem?.kind === 'attendance' || rejectItem?.kind === 'join' ? 200 : 500
              }
              busy={busy !== null}
              error={sheetError}
              onConfirm={(note) => rejectItem && void reject(rejectItem, note)}
              onCancel={() => setRejecting(null)}
              testID="requests-reject-sheet"
            />
            <NoteSheet
              visible={review !== null}
              title={t('staffRequests.reviewTitle', { name: review?.name ?? '' })}
              explanation={
                review?.possibleMatch
                  ? t('staffRequests.reviewMatch', {
                      code: review.possibleMatch.code,
                      name: review.possibleMatch.name,
                    })
                  : undefined
              }
              confirmLabel={t('staffRequests.createNew')}
              busy={busy !== null}
              error={sheetError}
              onConfirm={() => {
                const id = review?.id;
                if (!id) return;
                void run(
                  id,
                  () => client.approveJoinRequest(id, { mode: 'CREATE' }),
                  'staffRequests.joinAdded',
                  setSheetError,
                ).then((ok) => ok && setReview(null));
              }}
              onCancel={() => setReview(null)}
              testID="requests-review"
            >
              {review?.possibleMatch &&
              review.possibleMatch.status === 'ACTIVE' &&
              !review.possibleMatch.linked ? (
                <ListCard>
                  <ListRow
                    icon="person"
                    label={t('staffRequests.linkTo', { code: review.possibleMatch.code })}
                    line={review.possibleMatch.name}
                    onPress={() => {
                      const id = review.id;
                      const employeeId = review.possibleMatch?.employeeId;
                      void run(
                        id,
                        () => client.approveJoinRequest(id, { mode: 'LINK', employeeId }),
                        'staffRequests.joinLinked',
                        setSheetError,
                      ).then((ok) => ok && setReview(null));
                    }}
                    last
                    testID="requests-review-link"
                  />
                </ListCard>
              ) : null}
            </NoteSheet>
          </View>
        );
      }}
    </StaffScreen>
  );
}
