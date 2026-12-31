/**
 * One salary month (the web's Payroll run page): the server's totals, then one row per person
 * with their net pay and whether it is paid; a row opens the person. A draft month's main action
 * is Finalise, behind a confirm sheet that keeps the server's refusal on screen word for word (for
 * example the 422 "<n> employee(s) have unmarked days in this month. Mark them first", or "You
 * can finalise it from …"). Recalculate is a button under the draft note. Each person is paid from their own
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
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { dotJoin } from '../../lib/text';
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
                  )}
                </AppText>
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
            {run.status === 'DRAFT' ? (
              <Notice tone="info" title={t('staffMonth.draftHint')} testID="month-draft-hint" />
            ) : null}
            {run.status === 'DRAFT' && gate.can('RUN_PAYROLL') ? (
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
          </View>
        );
      }}
    </StaffScreen>
  );
}
