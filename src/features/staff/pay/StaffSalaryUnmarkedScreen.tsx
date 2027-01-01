/**
 * Days not marked (the web's "Some days are not marked yet" box): a salary month can be
 * finalised only when every working day has attendance. Lists who still has days with nothing
 * marked and which days (`GET /hr/payroll-runs/{runId}/unmarked`; days after today are never
 * listed). A person opens their month, to mark the days one by one. Main action, with
 * MARK_ATTENDANCE: "Mark all as Present", the server's insert-only call (it never overwrites a
 * mark), asked first. When someone on the list uses the Attendance app the server wants a reason
 * for marking by hand: its refusal stays in the sheet and "Give a reason" opens the same five
 * reasons Today uses. With nothing left the main action goes back to the month.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { isServerRefusal } from '../../../api/transport';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  SecondaryButton,
  SkeletonList,
} from '../../../components';
import { t, tn } from '../../../i18n';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { dotJoin } from '../../../lib/text';
import { useTheme } from '../../../theme';
import { periodLabel } from '../payroll';
import { ReasonSheet, type MarkReason } from '../ReasonSheet';
import { ActionFailed, LoadFailed, StaffScreen } from '../staffKit';
import { datesLine, firstMonth, unmarkedDates } from './monthRules';

export function StaffSalaryUnmarkedScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffSalaryUnmarked'>>();
  const { tokens } = useTheme();
  const runId = route.params.runId;
  const { state, refreshing, reload } = useLoad(
    () => client.payrollUnmarked(runId),
    [client, runId],
  );
  useFocusReload(reload);
  const [asking, setAsking] = useState(false);
  const [reasoning, setReasoning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);
  const unmarked = state.data;
  const people = unmarked?.employees ?? [];
  const dates = unmarked ? unmarkedDates(unmarked) : [];

  async function markAll(reason?: MarkReason) {
    if (busy || !unmarked || dates.length === 0) return;
    setBusy(true);
    setSheetError(null);
    try {
      const answer = await client.markUnmarkedPresent({
        dates,
        employeeIds: people.map((p) => p.employeeId),
        reason: reason?.reason ?? null,
        reasonText: reason?.reasonText ?? null,
      });
      setAsking(false);
      setDoneLine(tn('staffUnmarked.marked', answer.marked));
      reload();
    } catch (error) {
      setSheetError(error);
      setAsking(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <StaffScreen
      title={t('staffUnmarked.title')}
      area="salaries"
      testID="unmarked"
      refreshing={refreshing}
      onRefresh={reload}
      footer={(gate) =>
        !unmarked ? null : people.length === 0 ? (
          <PrimaryButton
            label={t('staffUnmarked.back')}
            onPress={() => navigation.goBack()}
            testID="unmarked-back-to-month"
          />
        ) : gate.can('MARK_ATTENDANCE') ? (
          <PrimaryButton
            label={t('staffUnmarked.markAll')}
            onPress={() => {
              setSheetError(null);
              setAsking(true);
            }}
            disabled={busy}
            testID="unmarked-mark-all"
          />
        ) : null
      }
    >
      {(gate) => {
        if (state.status === 'failed' && !unmarked)
          return <LoadFailed error={state.error} onRetry={reload} testID="unmarked-error" />;
        if (!unmarked) return <SkeletonList rows={4} testID="unmarked-loading" />;
        const month = unmarked.period ? periodLabel(unmarked.period) : '';
        return (
          <View style={{ gap: tokens.space.md }}>
            {doneLine ? <Notice tone="success" title={doneLine} testID="unmarked-done" /> : null}
            {people.length === 0 ? (
              <EmptyState
                icon="approved"
                title={t('staffUnmarked.noneTitle')}
                sentence={t('staffUnmarked.none')}
                testID="unmarked-none"
              />
            ) : (
              <>
                <AppText color="textSecondary" testID="unmarked-intro">
                  {t('staffUnmarked.intro', { month })}
                </AppText>
                <ListCard testID="unmarked-list">
                  {people.map((p, i) => (
                    <ListRow
                      key={p.employeeId}
                      label={p.name ?? p.code ?? t('common.unnamed')}
                      line={[
                        dotJoin(p.name ? p.code : null, tn('staffUnmarked.days', p.dates.length)),
                        datesLine(p.dates),
                      ].join('\n')}
                      onPress={
                        gate.can('VIEW_ATTENDANCE')
                          ? () =>
                              navigation.navigate('StaffPersonMonth', {
                                employeeId: p.employeeId,
                                month: firstMonth(p.dates),
                              })
                          : undefined
                      }
                      last={i === people.length - 1}
                      testID={`unmarked-person-${p.employeeId}`}
                    />
                  ))}
                </ListCard>
                {!gate.can('MARK_ATTENDANCE') ? (
                  <Notice tone="info" title={t('staffUnmarked.askSomeone')} testID="unmarked-ask" />
                ) : null}
              </>
            )}

            <BottomSheet
              visible={asking}
              closeLabel={t('common.cancel')}
              onClose={() => setAsking(false)}
              title={t('staffUnmarked.question')}
              testID="unmarked-sheet"
            >
              <View style={{ gap: tokens.space.sm }}>
                <AppText color="textSecondary">
                  {dotJoin(
                    tn('staffUnmarked.peopleCount', people.length),
                    tn('staffUnmarked.dayCount', dates.length),
                  )}
                </AppText>
                <AppText color="textSecondary">{t('staffUnmarked.explain')}</AppText>
                <ActionFailed error={sheetError} testID="unmarked-sheet-error" />
                {isServerRefusal(sheetError) && sheetError.status === 400 ? (
                  <SecondaryButton
                    label={t('staffUnmarked.giveReason')}
                    onPress={() => {
                      setAsking(false);
                      setReasoning(true);
                    }}
                    disabled={busy}
                    testID="unmarked-sheet-reason"
                  />
                ) : null}
                <PrimaryButton
                  label={t('staffUnmarked.markAll')}
                  onPress={() => void markAll()}
                  loading={busy}
                  disabled={busy}
                  testID="unmarked-sheet-confirm"
                />
              </View>
            </BottomSheet>
            <ReasonSheet
              visible={reasoning}
              onCancel={() => setReasoning(false)}
              onDone={(reason) => {
                setReasoning(false);
                void markAll(reason);
              }}
              testID="unmarked-reason"
            />
          </View>
        );
      }}
    </StaffScreen>
  );
}
