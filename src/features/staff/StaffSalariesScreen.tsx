/**
 * Salaries (the web's Payroll list): one row per salary month, newest first, with its state and
 * the server's net total. "Start a month" (RUN_PAYROLL) works out a month's salaries on the server
 * (`POST /hr/payroll-runs`; it hands back the month's run if one exists) and opens it: the current
 * salary month or any of the eleven before it that has no run yet. A month is named after the
 * month it ends in (the shop's salary-month start day decides the dates). Months are finalised
 * oldest first, so a draft waiting behind another month says which one comes first.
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
import { dotJoin } from '../../lib/text';
import { useTheme } from '../../theme';
import { finaliseBlocker } from './pay/monthRules';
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
                  label={periodLabel(run.period)}
                  line={[
                    dotJoin(
                      runStatusLabel(run.status),
                      run.totals?.employeeCount != null
                        ? t('staffSalaries.people', { count: count(run.totals.employeeCount) })
                        : null,
                    ),
                    // Months are finalised oldest first: a draft behind another says which.
                    run.status === 'DRAFT' ? finaliseBlocker(run, runs) : null,
                  ]
                    .filter(Boolean)
                    .join('\n')}
                  amount={run.totals?.net != null ? rupees(run.totals.net) : undefined}
                  amountLine={run.totals?.net != null ? t('staffMonth.net') : undefined}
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
