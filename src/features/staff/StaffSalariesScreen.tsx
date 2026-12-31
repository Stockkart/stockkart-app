/**
 * Salaries (the web's Payroll list): one row per salary month, newest first, with its state and
 * the server's net total. "Start a month" (RUN_PAYROLL) works out a month's salaries on the server
 * (`POST /hr/payroll-runs`; it hands back the month's run if one exists) and opens it. A month is
 * named after the month it ends in (the shop's salary-month start day decides the dates).
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { useServices, useShop } from '../../app/services';
import {
  EmptyState,
  ListCard,
  ListRow,
  OptionSheet,
  PrimaryButton,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { count, rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { periodLabel, runStatusLabel, startablePeriods } from './payroll';
import { ActionFailed, LoadFailed, StaffScreen } from './staffKit';

export function StaffSalariesScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(
    () =>
      Promise.all([client.payrollRuns(), client.hrSettings().catch(() => null)]).then(
        ([runs, settings]) => ({ runs, current: settings?.currentSalaryPeriod ?? null }),
      ),
    [client, shop.shopId],
  );
  useFocusReload(reload);
  const [picking, setPicking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const runs = state.data?.runs ?? [];
  const periods = state.data ? startablePeriods(state.data.current, runs) : [];

  async function start(period: string) {
    if (starting) return;
    setPicking(false);
    setStarting(true);
    setFailure(null);
    try {
      const run = await client.startPayrollRun(period);
      navigation.navigate('StaffSalaryMonth', { runId: run.id });
      reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setStarting(false);
    }
  }

  return (
    <StaffScreen
      title={t('staffSalaries.title')}
      area="salaries"
      testID="salaries"
      refreshing={refreshing}
      onRefresh={reload}
      footer={(gate) =>
        gate.can('RUN_PAYROLL') && periods.length > 0 ? (
          <PrimaryButton
            label={t('staffSalaries.start')}
            onPress={() => setPicking(true)}
            loading={starting}
            disabled={starting}
            testID="salaries-start"
          />
        ) : null
      }
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          <ActionFailed error={failure} testID="salaries-start-error" />
          {state.status === 'failed' ? (
            <LoadFailed error={state.error} onRetry={reload} testID="salaries-error" />
          ) : !state.data ? (
            <SkeletonList rows={4} testID="salaries-loading" />
          ) : runs.length === 0 ? (
            <EmptyState sentence={t('staffSalaries.none')} testID="salaries-none" />
          ) : (
            <ListCard testID="salaries-list">
              {runs.map((run, i) => (
                <ListRow
                  key={run.id}
                  icon="salary"
                  label={periodLabel(run.period)}
                  line={[
                    runStatusLabel(run.status),
                    run.totals?.net != null
                      ? t('staffSalaries.netLine', { amount: rupees(run.totals.net) })
                      : null,
                    run.totals?.employeeCount != null
                      ? t('staffSalaries.people', { count: count(run.totals.employeeCount) })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  onPress={() => navigation.navigate('StaffSalaryMonth', { runId: run.id })}
                  last={i === runs.length - 1}
                  testID={`salaries-run-${run.period}`}
                />
              ))}
            </ListCard>
          )}
          <OptionSheet
            visible={picking}
            title={t('staffSalaries.whichMonth')}
            options={periods.map((p) => ({ value: p, label: periodLabel(p) }))}
            value={null}
            onPick={(p) => void start(p)}
            onCancel={() => setPicking(false)}
            testID="salaries-month-sheet"
          />
        </View>
      )}
    </StaffScreen>
  );
}
