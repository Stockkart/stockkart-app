/**
 * One salary month (the web's Payroll run page): the server's totals, then one row per person
 * with their net pay and whether it is paid; a row opens the person. A draft month's main action
 * is Finalise, behind a confirm sheet that keeps the server's refusal on screen word for word (for
 * example the 422 "<n> employee(s) have unmarked days in this month. Mark them first", or "You
 * can finalise it from …"). Recalculate sits under More. Each person is paid from their own
 * screen: there is no "Pay everyone" here, because the server gives no total still to pay and the
 * phone does not add salaries up. Reopening a month, bonuses and deductions, and the salary
 * register stay on the computer.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  ChoiceChips,
  dayLabel,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  SkeletonList,
  TextButton,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { count, rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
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
import { ActionFailed, ComputerRows, LoadFailed, NoteSheet, StaffScreen } from './staffKit';

export function StaffSalaryMonthScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffSalaryMonth'>>();
  const { tokens } = useTheme();
  const runId = route.params.runId;
  const { state, refreshing, reload } = useLoad(() => client.payrollRun(runId), [client, runId]);
  useFocusReload(reload);
  const [filter, setFilter] = useState<LineFilter>('ALL');
  const [confirming, setConfirming] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<unknown>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);
  const run = state.data;
  const lines = run?.lines ?? [];
  const counts = lineCounts(lines);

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
    setMore(false);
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
      action={{
        icon: 'moreActions',
        label: t('staffMonth.more'),
        onPress: () => setMore(true),
        testID: 'month-more',
      }}
      footer={(gate) =>
        run && monthAction(run, gate) === 'finalise' ? (
          <PrimaryButton
            label={t('staffMonth.finalise')}
            onPress={() => {
              setSheetError(null);
              setConfirming(true);
            }}
            disabled={busy}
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
        return (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="month-action-error" />
            {doneLine ? <Notice tone="success" title={doneLine} testID="month-done" /> : null}
            <Card testID="month-totals">
              <AppText variant="secondary" color="textSecondary">
                {t('staffMonth.net')}
              </AppText>
              <AppText variant="display" testID="month-net">
                {rupees(totals?.net)}
              </AppText>
              <AppText color="textSecondary">
                {[
                  t('staffMonth.gross', { amount: rupees(totals?.gross) }),
                  t('staffMonth.deductions', { amount: rupees(totals?.deductions) }),
                  totals?.advanceRecovered
                    ? t('staffMonth.advances', { amount: rupees(totals.advanceRecovered) })
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </AppText>
              <AppText color="textSecondary" testID="month-state">
                {[
                  runStatusLabel(run.status),
                  t('staffMonth.dates', { from: dayLabel(run.fromDate), to: dayLabel(run.toDate) }),
                  t('staffSalaries.people', {
                    count: count(totals?.employeeCount ?? lines.length),
                  }),
                ].join(' · ')}
              </AppText>
            </Card>
            {run.status === 'DRAFT' ? (
              <Notice tone="info" title={t('staffMonth.draftHint')} testID="month-draft-hint" />
            ) : null}
            {lines.length > 0 ? (
              <ChoiceChips
                choices={chips}
                value={filter}
                onChange={setFilter}
                label={t('staffMonth.title')}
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
                      icon="person"
                      label={lineName(line)}
                      line={[
                        line.employeeSnapshot?.code,
                        rupees(line.net),
                        run.status === 'FINALISED' ? paymentLabel(line.paymentStatus) : null,
                        line.warnings && line.warnings.length > 0
                          ? t('staffMonth.needsALook')
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      onPress={() =>
                        navigation.navigate('StaffSalaryLine', { runId, lineId: line.id })
                      }
                      last={i === all.length - 1}
                      testID={`month-line-${line.id}`}
                    />
                  ))}
              </ListCard>
            )}
            <ComputerRows
              rows={[{ label: 'staffMonth.computerRest', path: '/dashboard/hr/payroll' }]}
              testID="month-computer"
            />

            <NoteSheet
              visible={confirming}
              title={t('staffMonth.finaliseQuestion', { month: periodLabel(run.period) })}
              explanation={t('staffMonth.finaliseExplain')}
              confirmLabel={t('staffMonth.finalise')}
              busy={busy}
              error={sheetError}
              onConfirm={() => void finalise()}
              onCancel={() => setConfirming(false)}
              testID="month-finalise-sheet"
            />
            <BottomSheet
              visible={more}
              closeLabel={t('common.cancel')}
              onClose={() => setMore(false)}
              testID="month-more-sheet"
            >
              <View style={{ gap: tokens.space.sm }}>
                <AppText variant="heading" accessibilityRole="header">
                  {periodLabel(run.period)}
                </AppText>
                <ListCard>
                  {run.status === 'DRAFT' && gate.can('RUN_PAYROLL') ? (
                    <ListRow
                      icon="refresh"
                      label={t('staffMonth.recalculate')}
                      line={t('staffMonth.recalculateLine')}
                      onPress={() => void recalculate()}
                      last
                      testID="month-more-recalculate"
                    />
                  ) : (
                    <ListRow
                      icon="computer"
                      label={t('staffMonth.reopenOnComputer')}
                      last
                      testID="month-more-none"
                    />
                  )}
                </ListCard>
                <TextButton
                  label={t('common.cancel')}
                  onPress={() => setMore(false)}
                  testID="month-more-cancel"
                />
              </View>
            </BottomSheet>
          </View>
        );
      }}
    </StaffScreen>
  );
}
