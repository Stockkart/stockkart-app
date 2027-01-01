/**
 * Leave (the web's Leave page → Requests, and the employee page's Leave tab): every leave request
 * by status (Waiting, Cancel asked, Approved, Rejected, Cancelled, All), latest leave first, 50
 * at a time; for one person when opened from their month. Tapping a request opens it with what
 * this login may do, the way the server decides it: Approve / Reject a waiting one
 * (APPROVE_LEAVE), Approve the cancellation / Keep the leave when the worker asked to cancel,
 * and Cancel leave (APPROVE_LEAVE or MARK_ATTENDANCE) for a waiting or an approved one. Each goes
 * through a note sheet that says what happens to the days and keeps the server's refusal on
 * screen. The main button records leave; the top bar opens Leave left.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { LeaveDecision } from '../../../api/contracts';
import type { LeaveRequestFull } from '../../../api/staffAttendanceCalls';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  Chip,
  ChoiceChips,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  SecondaryButton,
  SkeletonList,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { useFocusReload } from '../../../lib/useFocusReload';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ActionFailed, LoadFailed, NoteSheet, StaffScreen, useStaffGate } from '../staffKit';
import {
  LEAVE_FILTERS,
  leaveActions,
  leaveActionText,
  leaveConsequence,
  leaveDoneText,
  leaveLine,
  leaveNotes,
  leaveStatusText,
  leaveStatusTone,
  type LeaveFilter,
} from './leaveView';
import { usePaged } from './usePaged';

/** The server's cap on a leave note (`LeaveRequestValidator`, the web's MAX_LEAVE_TEXT_LENGTH). */
const MAX_LEAVE_NOTE = 500;

const ACTION_ICON: Record<LeaveDecision, 'check' | 'close' | 'trash' | 'approved'> = {
  approve: 'check',
  reject: 'close',
  cancel: 'trash',
  'approve-cancel': 'check',
  keep: 'approved',
};

function nameOf(leave: LeaveRequestFull): string {
  return leave.employeeName?.trim() || leave.employeeCode || t('common.unnamed');
}

export function StaffLeaveScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffLeave'>>();
  const employeeId = route.params?.employeeId;
  const { tokens } = useTheme();
  const access = useStaffGate();
  const gate = access.status === 'ready' ? access.gate : null;
  const may = {
    decide: gate?.can('APPROVE_LEAVE') ?? false,
    cancel: (gate?.can('APPROVE_LEAVE') || gate?.can('MARK_ATTENDANCE')) ?? false,
  };
  const [filter, setFilter] = useState<LeaveFilter>(employeeId ? 'ALL' : 'PENDING');
  const list = usePaged<LeaveRequestFull>(
    async (page) => {
      const answer = await client.leaveRequestsPage({
        status: filter === 'ALL' ? null : filter,
        employeeId,
        page,
      });
      return { items: answer.items ?? [], total: answer.page?.totalItems ?? 0 };
    },
    [client, shop.shopId, filter, employeeId],
  );
  useFocusReload(list.reload);

  const [opened, setOpened] = useState<LeaveRequestFull | null>(null);
  const [deciding, setDeciding] = useState<{
    leave: LeaveRequestFull;
    decision: LeaveDecision;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);

  async function decide(note: string) {
    if (busy || !deciding) return;
    setBusy(true);
    setSheetError(null);
    try {
      await client.decideLeave(deciding.leave.id, deciding.decision, note);
      setDoneLine(leaveDoneText(deciding.decision));
      setDeciding(null);
      list.reload();
    } catch (error) {
      setSheetError(error);
    } finally {
      setBusy(false);
    }
  }

  const chips: readonly Choice<LeaveFilter>[] = LEAVE_FILTERS.map((f) => ({
    value: f,
    label: leaveStatusText(f),
  }));
  const openedActions = opened ? leaveActions(opened, may) : [];
  const consequence = deciding ? leaveConsequence(deciding.decision, deciding.leave) : null;

  return (
    <StaffScreen
      title={t('staffAttLeave.title')}
      area="today"
      testID="leave"
      refreshing={list.refreshing}
      onRefresh={list.reload}
      action={{
        icon: 'timer',
        label: t('staffAttBalances.title'),
        onPress: () =>
          navigation.navigate('StaffLeaveBalances', employeeId ? { employeeId } : undefined),
        testID: 'leave-balances',
      }}
      footer={(g) =>
        g.can('MARK_ATTENDANCE') ? (
          <PrimaryButton
            label={t('staffRequests.recordLeave')}
            icon="plus"
            onPress={() =>
              navigation.navigate('StaffRecordLeave', employeeId ? { employeeId } : undefined)
            }
            testID="leave-record"
          />
        ) : null
      }
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          <ChoiceChips
            choices={chips}
            value={filter}
            onChange={(next) => {
              setDoneLine(null);
              setFilter(next);
            }}
            label={t('staffAttLeave.title')}
            layout="scroll"
            testID="leave-filter"
          />
          {doneLine ? <Notice tone="success" title={doneLine} testID="leave-done" /> : null}
          {list.state.status === 'failed' ? (
            <LoadFailed error={list.state.error} onRetry={list.reload} testID="leave-error" />
          ) : list.state.status === 'loading' ? (
            <SkeletonList rows={4} testID="leave-loading" />
          ) : list.items.length === 0 ? (
            <EmptyState
              sentence={
                filter === 'PENDING' ? t('staffAttLeave.noneWaiting') : t('staffAttLeave.none')
              }
              testID="leave-none"
            />
          ) : (
            <ListCard testID="leave-rows">
              {list.items.map((leave, i) => (
                <ListRow
                  key={leave.id}
                  label={nameOf(leave)}
                  line={[leaveLine(leave), ...leaveNotes(leave)].join('\n')}
                  trailing={
                    <Chip
                      label={
                        leave.origin === 'RECORDED' && leave.status === 'APPROVED'
                          ? t('staffAttLeave.recorded')
                          : leaveStatusText(leave.status)
                      }
                      tone={leaveStatusTone(leave.status)}
                    />
                  }
                  trailingBelow
                  onPress={() => setOpened(leave)}
                  last={i === list.items.length - 1}
                  testID={`leave-row-${leave.id}`}
                />
              ))}
            </ListCard>
          )}
          <ActionFailed error={list.moreError} testID="leave-more-error" />
          {list.hasMore ? (
            <SecondaryButton
              label={t('staffAttAsked.showMore')}
              loading={list.loadingMore}
              disabled={list.loadingMore}
              onPress={list.showMore}
              testID="leave-show-more"
            />
          ) : null}

          <BottomSheet
            visible={opened !== null}
            closeLabel={t('common.cancel')}
            onClose={() => setOpened(null)}
            title={opened ? nameOf(opened) : undefined}
            testID="leave-sheet"
          >
            {opened ? (
              <View style={{ gap: tokens.space.sm }}>
                <AppText>{leaveLine(opened)}</AppText>
                <AppText color="textSecondary" testID="leave-sheet-status">
                  {leaveStatusText(opened.status)}
                </AppText>
                {leaveNotes(opened).map((line) => (
                  <AppText key={line} color="textSecondary">
                    {line}
                  </AppText>
                ))}
                {openedActions.length > 0 ? (
                  <ListCard>
                    {openedActions.map((decision, i) => (
                      <ListRow
                        key={decision}
                        icon={ACTION_ICON[decision]}
                        label={leaveActionText(decision)}
                        onPress={() => {
                          const leave = opened;
                          setOpened(null);
                          setSheetError(null);
                          setDeciding({ leave, decision });
                        }}
                        last={i === openedActions.length - 1}
                        testID={`leave-sheet-${decision}`}
                      />
                    ))}
                  </ListCard>
                ) : (
                  <AppText color="textSecondary" testID="leave-sheet-nothing">
                    {t('staffAttLeave.nothingToDo')}
                  </AppText>
                )}
              </View>
            ) : null}
          </BottomSheet>
          <NoteSheet
            visible={deciding !== null}
            title={
              deciding
                ? t('staffAttLeave.decideQuestion', {
                    action: leaveActionText(deciding.decision),
                    name: nameOf(deciding.leave),
                  })
                : ''
            }
            explanation={consequence ?? t('staffRequests.noteSeen')}
            confirmLabel={deciding ? leaveActionText(deciding.decision) : ''}
            noteLabel={t('staffRequests.note')}
            maxLength={MAX_LEAVE_NOTE}
            busy={busy}
            error={sheetError}
            onConfirm={(note) => void decide(note)}
            onCancel={() => setDeciding(null)}
            testID="leave-decide-sheet"
          />
        </View>
      )}
    </StaffScreen>
  );
}
