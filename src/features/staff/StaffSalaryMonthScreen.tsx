/**
 * One salary month (the web's Payroll run page): the server's totals, where the month stands,
 * then one row per person with their net pay and whether it is paid; a row opens the person.
 *
 * Draft: the main action is Finalise. It first asks the server who still has days with nothing
 * marked: with any, it opens "Days not marked" instead (who, which days, "Mark all as Present");
 * with none, a confirm sheet that keeps the server's refusal on screen word for word. Months are
 * finalised oldest first, so a draft behind another month says which one comes first and has no
 * Finalise button. "Work out again" sits under the draft note.
 *
 * Finalised: "More for this month" opens the salary register (and its Excel / PDF files),
 * payslips by email, and Reopen (a reason is required; newest month first; not while any salary
 * of the month is paid: both said on the row instead of letting the server refuse).
 *
 * Each person is paid from their own screen: there is no "Pay everyone", because the server
 * gives no total still to pay and the phone does not add salaries up.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { isServerRefusal } from '../../api/transport';
import { useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  Chip,
  ChoiceChips,
  dayLabel,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  SecondaryButton,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { count, rupees } from '../../lib/money';
import { todayIst } from '../../lib/today';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { dotJoin } from '../../lib/text';
import { useTheme } from '../../theme';
import { runDetail } from './pay/lineView';
import {
  cycleNote,
  finaliseBlocker,
  isRunBusy,
  monthMore,
  reopenBlocker,
  runCaption,
} from './pay/monthRules';
import { ReasonConfirmSheet } from './pay/payKit';
import { paidCount } from './pay/registerEmail';
import {
  lineCounts,
  lineMatches,
  lineName,
  monthAction,
  paymentLabel,
  periodLabel,
  runStatusLabel,
  type LineFilter,
} from './payroll';
import { ActionFailed, LoadFailed, StaffScreen } from './staffKit';

/** The only 422 finalise answers: someone still has unmarked days (`HR_UNMARKED_DAYS`). */
const UNMARKED_STATUS = 422;

export function StaffSalaryMonthScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffSalaryMonth'>>();
  const { tokens } = useTheme();
  const runId = route.params.runId;
  const { state, refreshing, reload } = useLoad(
    () =>
      // The other months (for the order rules) are an extra: without them the month still shows,
      // and the server's own refusal explains an action it will not take.
      Promise.all([client.payrollRun(runId), client.payrollRuns().catch(() => [])]).then(
        ([run, runs]) => ({ run, runs }),
      ),
    [client, runId],
  );
  // The review days, for the "closes on / review by" note only: never waited for.
  const settings = useLoad(() => client.hrSettings(), [client, runId]);
  useFocusReload(reload);
  const [filter, setFilter] = useState<LineFilter>('ALL');
  const [confirming, setConfirming] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<unknown>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);
  const run = state.data?.run;
  const runs = state.data?.runs ?? [];
  const lines = run?.lines ?? [];
  const counts = lineCounts(lines);
  const blocker = run && run.status === 'DRAFT' ? finaliseBlocker(run, runs) : null;

  /** Finalise pressed: the days-not-marked screen when anyone has some, else the confirm sheet. */
  async function startFinalise() {
    if (busy || checking) return;
    setChecking(true);
    setFailure(null);
    setSheetError(null);
    try {
      const unmarked = await client.payrollUnmarked(runId);
      if (unmarked.employees.length > 0) navigation.navigate('StaffSalaryUnmarked', { runId });
      else setConfirming(true);
    } catch {
      // The check is a courtesy: finalise itself refuses a month with unmarked days.
      setConfirming(true);
    } finally {
      setChecking(false);
    }
  }

  async function finalise() {
    if (busy) return;
    setBusy(true);
    setSheetError(null);
    try {
      await client.finalisePayrollRun(runId);
      setConfirming(false);
      setDoneLine(t('staffMonth.finalisedDone'));
      reload();
    } catch (error) {
      setSheetError(error);
    } finally {
      setBusy(false);
    }
  }

  async function recalculate() {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    setDoneLine(null);
    try {
      await client.recalculatePayrollRun(runId);
      setDoneLine(t('staffMonth.recalculated'));
      reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  async function reopen(reason: string) {
    if (busy) return;
    setBusy(true);
    setSheetError(null);
    try {
      await client.reopenPayrollRun(runId, reason);
      setReopening(false);
      setDoneLine(t('staffMonth.reopenedDone'));
      reload();
    } catch (error) {
      setSheetError(error);
    } finally {
      setBusy(false);
    }
  }

  const chips: readonly Choice<LineFilter>[] = [
    { value: 'ALL', label: t('staffMonth.all', { count: counts.ALL }) },
    { value: 'UNPAID', label: t('staffMonth.unpaid', { count: counts.UNPAID }) },
    { value: 'PAID', label: t('staffMonth.paid', { count: counts.PAID }) },
  ];

  return (
    <StaffScreen
      title={run ? periodLabel(run.period) : t('staffMonth.title')}
      area="salaries"
      testID="month"
      refreshing={refreshing}
      onRefresh={reload}
      footer={(gate) =>
        run && monthAction(run, gate) === 'finalise' && !blocker ? (
          <PrimaryButton
            label={t('staffMonth.finalise')}
            onPress={() => void startFinalise()}
            loading={checking}
            disabled={busy || checking}
            testID="month-finalise"
          />
        ) : null
      }
    >
      {(gate) => {
        if (state.status === 'failed' && !run)
          return <LoadFailed error={state.error} onRetry={reload} testID="month-error" />;
        if (!run) return <SkeletonList rows={5} testID="month-loading" />;
        const totals = run.totals;
        const more = monthMore(run, gate);
        const cycle = cycleNote(run, settings.state.data, todayIst());
        const caption = runCaption(runDetail(run));
        const paid = paidCount(lines);
        const reopenWhyNot = more.reopen ? reopenBlocker(run, runs) : null;
        const moreRows = [more.register, more.email, more.reopen].filter(Boolean).length;
        return (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="month-action-error" />
            {doneLine ? <Notice tone="success" title={doneLine} testID="month-done" /> : null}
            {isRunBusy(run.status) ? (
              <Notice
                tone="info"
                title={
                  run.status === 'FINALISING'
                    ? t('staffMonth.finalising')
                    : t('staffMonth.reopening')
                }
                action={{ label: t('staffMonth.refresh'), icon: 'refresh', onPress: reload }}
                testID="month-busy"
              />
            ) : null}
            <Card testID="month-totals">
              <View style={{ gap: tokens.space.sm }}>
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: tokens.space.sm,
                  }}
                >
                  <AppText variant="secondary" color="textSecondary">
                    {t('staffMonth.net')}
                  </AppText>
                  <Chip
                    label={runStatusLabel(run.status)}
                    tone={
                      run.status === 'FINALISED'
                        ? 'success'
                        : run.status === 'DRAFT'
                        ? 'warning'
                        : 'neutral'
                    }
                    testID="month-status"
                  />
                </View>
                <AppText variant="display" testID="month-net">
                  {rupees(totals?.net)}
                </AppText>
                <AppText variant="secondary" color="textSecondary" testID="month-state">
                  {dotJoin(
                    t('staffMonth.dates', {
                      from: dayLabel(run.fromDate),
                      to: dayLabel(run.toDate),
                    }),
                    t('staffSalaries.people', {
                      count: count(totals?.employeeCount ?? lines.length),
                    }),
                    run.status === 'FINALISED' && paid.of > 0
                      ? t('staffRegister.paidOf', { paid: paid.paid, of: paid.of })
                      : null,
                  )}
                </AppText>
                {caption ? (
                  <AppText variant="secondary" color="textSecondary" testID="month-caption">
                    {caption}
                  </AppText>
                ) : null}
                <View
                  style={{
                    gap: tokens.space.xs,
                    paddingTop: tokens.space.sm,
                    borderTopWidth: 1,
                    borderTopColor: tokens.color.borderDefault,
                  }}
                >
                  {[
                    { key: 'gross', label: t('staffMonth.gross'), value: totals?.gross },
                    {
                      key: 'deductions',
                      label: t('staffMonth.deductions'),
                      value: totals?.deductions,
                    },
                    ...(totals?.advanceRecovered
                      ? [
                          {
                            key: 'advances',
                            label: t('staffMonth.advances'),
                            value: totals.advanceRecovered,
                          },
                        ]
                      : []),
                    ...(totals?.rounding
                      ? [
                          {
                            key: 'rounding',
                            label: t('staffLine.rounding'),
                            value: totals.rounding,
                          },
                        ]
                      : []),
                  ].map((row) => (
                    <View
                      key={row.key}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        gap: tokens.space.md,
                      }}
                      testID={`month-total-${row.key}`}
                    >
                      <AppText color="textSecondary" style={{ flexShrink: 1 }}>
                        {row.label}
                      </AppText>
                      <AppText align="right">{rupees(row.value)}</AppText>
                    </View>
                  ))}
                </View>
              </View>
            </Card>
            {!gate.can('RUN_PAYROLL') ? (
              <Notice tone="info" title={t('staffMonth.readOnly')} testID="month-read-only" />
            ) : null}
            {cycle ? <Notice tone={cycle.tone} title={cycle.text} testID="month-cycle" /> : null}
            {blocker && gate.can('RUN_PAYROLL') ? (
              <Notice tone="warning" title={blocker} testID="month-order" />
            ) : run.status === 'DRAFT' && gate.can('RUN_PAYROLL') && !cycle ? (
              <Notice tone="info" title={t('staffMonth.draftHint')} testID="month-draft-hint" />
            ) : null}
            {more.recalculate ? (
              <SecondaryButton
                label={t('staffMonth.recalculate')}
                icon="refresh"
                onPress={() => void recalculate()}
                loading={busy && !confirming}
                disabled={busy}
                testID="month-recalculate"
              />
            ) : null}
            {lines.length > 0 ? (
              <ChoiceChips
                choices={chips}
                value={filter}
                onChange={setFilter}
                label={t('staffMonth.title')}
                layout="fill"
                testID="month-filter"
              />
            ) : null}
            {lines.length === 0 ? (
              <EmptyState sentence={t('staffMonth.nobody')} testID="month-none" />
            ) : (
              <ListCard testID="month-lines">
                {lines
                  .filter((l) => lineMatches(l, filter))
                  .map((line, i, all) => (
                    <ListRow
                      key={line.id}
                      label={lineName(line)}
                      line={
                        dotJoin(
                          line.employeeSnapshot?.code,
                          line.warnings && line.warnings.length > 0
                            ? t('staffMonth.needsALook')
                            : null,
                        ) || undefined
                      }
                      amount={rupees(line.net)}
                      amountLine={
                        run.status === 'FINALISED' ? paymentLabel(line.paymentStatus) : undefined
                      }
                      amountTone={
                        run.status === 'FINALISED' && line.paymentStatus === 'PAID'
                          ? 'success'
                          : 'default'
                      }
                      onPress={() =>
                        navigation.navigate('StaffSalaryLine', { runId, lineId: line.id })
                      }
                      last={i === all.length - 1}
                      testID={`month-line-${line.id}`}
                    />
                  ))}
              </ListCard>
            )}
            {moreRows > 0 ? (
              <>
                <AppText variant="heading">{t('staffMonth.moreTitle')}</AppText>
                <ListCard testID="month-more">
                  {more.register ? (
                    <ListRow
                      icon="sheet"
                      label={t('staffRegister.title')}
                      line={t('staffMonth.registerLine')}
                      onPress={() => navigation.navigate('StaffSalaryRegister', { runId })}
                      last={!more.email && !more.reopen}
                      testID="month-register"
                    />
                  ) : null}
                  {more.email ? (
                    <ListRow
                      icon="mail"
                      label={t('staffEmail.title')}
                      line={t('staffMonth.emailLine')}
                      onPress={() => navigation.navigate('StaffEmailPayslips', { runId })}
                      last={!more.reopen}
                      testID="month-email"
                    />
                  ) : null}
                  {more.reopen ? (
                    <ListRow
                      icon="edit"
                      label={t('staffMonth.reopen')}
                      line={reopenWhyNot ?? t('staffMonth.reopenLine')}
                      onPress={
                        reopenWhyNot
                          ? undefined
                          : () => {
                              setSheetError(null);
                              setReopening(true);
                            }
                      }
                      last
                      testID="month-reopen"
                    />
                  ) : null}
                </ListCard>
              </>
            ) : null}

            <BottomSheet
              visible={confirming}
              closeLabel={t('common.cancel')}
              onClose={() => setConfirming(false)}
              title={t('staffMonth.finaliseQuestion', { month: periodLabel(run.period) })}
              testID="month-finalise-sheet"
            >
              <View style={{ gap: tokens.space.sm }}>
                <AppText color="textSecondary">{t('staffMonth.finaliseExplain')}</AppText>
                <AppText color="textSecondary">{t('staffMonth.finaliseExplainMore')}</AppText>
                <ActionFailed error={sheetError} testID="month-finalise-sheet-error" />
                {isServerRefusal(sheetError) && sheetError.status === UNMARKED_STATUS ? (
                  <SecondaryButton
                    label={t('staffUnmarked.show')}
                    onPress={() => {
                      setConfirming(false);
                      navigation.navigate('StaffSalaryUnmarked', { runId });
                    }}
                    testID="month-finalise-sheet-unmarked"
                  />
                ) : null}
                <PrimaryButton
                  label={t('staffMonth.finalise')}
                  onPress={() => void finalise()}
                  loading={busy}
                  disabled={busy}
                  testID="month-finalise-sheet-confirm"
                />
              </View>
            </BottomSheet>
            <ReasonConfirmSheet
              visible={reopening}
              title={t('staffMonth.reopenQuestion', { month: periodLabel(run.period) })}
              explanation={[t('staffMonth.reopenExplain'), t('staffMonth.reopenExplainMore')]}
              reasonLabel={t('staffMonth.reopenReason')}
              reasonNeeded={t('staffMonth.reopenReasonNeeded')}
              confirmLabel={t('staffMonth.reopen')}
              busy={busy}
              error={sheetError}
              onConfirm={(reason) => void reopen(reason)}
              onCancel={() => setReopening(false)}
              testID="month-reopen-sheet"
            />
          </View>
        );
      }}
    </StaffScreen>
  );
}
