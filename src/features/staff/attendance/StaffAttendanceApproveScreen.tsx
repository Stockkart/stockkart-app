/**
 * Approve an attendance request with corrected times (the web's "Approve attendance request"
 * dialog, which has one check-in / check-out pair and so collapses a request with several
 * sessions). Here every session the worker asked for is a row that can be changed, removed or
 * added to, and the body keeps them whole (`requestTimes.ts`): nothing changed → `{}` (as asked),
 * else `sessions`. A note goes back to the worker. More: Reject (with a note). After the server
 * says yes the screen goes back; a refusal ("already marked by hand", "approved leave",
 * "already handled") shows word for word.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  Card,
  dayLabel,
  FormField,
  ListCard,
  ListRow,
  BottomSheet,
  moreAction,
  Notice,
  PrimaryButton,
  SkeletonList,
} from '../../../components';
import { t } from '../../../i18n';
import { dotJoin } from '../../../lib/text';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ActionFailed, LoadFailed, NoteSheet, StaffScreen } from '../staffKit';
import { SessionsEditor } from './attendanceKit';
import { MAX_NOTE, type DraftSession, type SessionProblem } from './dayEdit';
import {
  approveBody,
  approveProblem,
  askedSessions,
  askReasonText,
  requestTimesLine,
} from './requestTimes';

export function StaffAttendanceApproveScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffAttendanceApprove'>>();
  const { id } = route.params;
  const { tokens } = useTheme();

  const { state, reload } = useLoad(
    async () =>
      (await client.attendanceRequestsPage({ status: 'PENDING' })).items.find((r) => r.id === id) ??
      null,
    [client, shop.shopId, id],
  );
  const request = state.status === 'ready' ? state.data : null;

  const [sessions, setSessions] = useState<DraftSession[] | null>(null);
  useEffect(() => {
    if (request && sessions === null) setSessions(askedSessions(request));
  }, [request, sessions]);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<SessionProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [more, setMore] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [sheetError, setSheetError] = useState<unknown>(null);

  async function approve() {
    if (busy || !request || !sessions) return;
    const wrong = approveProblem(request, sessions);
    if (wrong) {
      setProblem(wrong);
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      await client.approveAttendanceRequestWith(request.id, approveBody(request, sessions, note));
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      setBusy(false);
    }
  }

  async function reject(why: string) {
    if (busy || !request) return;
    setBusy(true);
    setSheetError(null);
    try {
      await client.rejectAttendanceRequest(request.id, why);
      navigation.goBack();
    } catch (error) {
      setSheetError(error);
      setBusy(false);
    }
  }

  const name = request?.employeeName?.trim() || request?.employeeCode || t('common.unnamed');

  return (
    <StaffScreen
      title={t('staffAttApprove.title')}
      area="requests"
      testID="approve"
      action={request ? moreAction(() => setMore(true), 'approve-more') : undefined}
      footer={(gate) =>
        request && gate.can('MARK_ATTENDANCE') ? (
          <PrimaryButton
            label={t('staffAttApprove.approve')}
            icon="check"
            loading={busy && !rejecting}
            disabled={busy}
            onPress={() => void approve()}
            testID="approve-save"
          />
        ) : null
      }
    >
      {(gate) =>
        !gate.can('MARK_ATTENDANCE') ? (
          <Notice tone="info" title={t('staff.notAllowed')} testID="approve-not-allowed" />
        ) : state.status === 'failed' ? (
          <LoadFailed error={state.error} onRetry={reload} testID="approve-error" />
        ) : state.status === 'loading' ? (
          <SkeletonList rows={4} testID="approve-loading" />
        ) : !request || !sessions ? (
          <Notice tone="info" title={t('staffAttApprove.gone')} testID="approve-gone" />
        ) : (
          <View style={{ gap: tokens.space.md }}>
            <View style={{ gap: tokens.space.xs }}>
              <AppText variant="heading" testID="approve-name">
                {name}
              </AppText>
              <AppText color="textSecondary">
                {dotJoin(dayLabel(request.date), askReasonText(request.reason))}
              </AppText>
              <AppText color="textSecondary" testID="approve-asked">
                {t('staffAttApprove.asked', { times: requestTimesLine(request) })}
              </AppText>
              {request.note ? (
                <AppText color="textSecondary">
                  {t('staffRequests.quote', { words: request.note })}
                </AppText>
              ) : null}
            </View>
            <Card testID="approve-editor">
              <View style={{ gap: tokens.space.md }}>
                <AppText color="textSecondary">{t('staffAttApprove.hint')}</AppText>
                <SessionsEditor
                  sessions={sessions}
                  onChange={(next) => {
                    setProblem(null);
                    setSessions(next);
                  }}
                  problem={problem}
                  nextMorningBefore={request.nextMorningBefore}
                  testID="approve-sessions"
                />
                <FormField
                  label={t('staffAttApprove.note')}
                  value={note}
                  onChangeText={setNote}
                  maxLength={MAX_NOTE}
                  helper={t('staffRequests.noteSeen')}
                  testID="approve-note"
                />
              </View>
            </Card>
            <ActionFailed error={failure} testID="approve-save-error" />

            <BottomSheet
              visible={more}
              closeLabel={t('common.cancel')}
              onClose={() => setMore(false)}
              title={t('common.moreActions')}
              testID="approve-more-sheet"
            >
              <ListCard>
                <ListRow
                  icon="close"
                  label={t('staffAttApprove.reject')}
                  onPress={() => {
                    setMore(false);
                    setSheetError(null);
                    setRejecting(true);
                  }}
                  last
                  testID="approve-more-reject"
                />
              </ListCard>
            </BottomSheet>
            <NoteSheet
              visible={rejecting}
              title={t('staffRequests.rejectQuestion', { name })}
              explanation={t('staffRequests.noteSeen')}
              confirmLabel={t('staffRequests.reject')}
              noteLabel={t('staffRequests.note')}
              maxLength={MAX_NOTE}
              busy={busy}
              error={sheetError}
              onConfirm={(why) => void reject(why)}
              onCancel={() => setRejecting(false)}
              testID="approve-reject-sheet"
            />
          </View>
        )
      }
    </StaffScreen>
  );
}
