/**
 * Payslips of one person (the web's Payslips tab): one row per finalised salary month inside
 * their time at the shop, newest first. There is no per-person payslip list on the server, so a
 * tap reads that month's salary run, finds this person's line and opens it (the existing payslip
 * screen, with its PDF and share). Needs VIEW_SALARIES and payroll access, like the desktop tab.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import type { PayrollRun } from '../../../api/contracts';
import { useServices } from '../../../app/services';
import { EmptyState, ListCard, ListRow, Notice, SkeletonList } from '../../../components';
import { t } from '../../../i18n';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { periodLabel } from '../payroll';
import { ActionFailed, LoadFailed } from '../staffKit';
import { payslipMonths } from './history';
import { PersonTopic, usePerson } from './personKit';

export function StaffPersonPayslipsScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonPayslips'>>();
  const { tokens } = useTheme();
  const id = route.params.id;
  const person = usePerson(id);
  const runs = useLoad(() => client.payrollRuns(), [client]);
  const [opening, setOpening] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function open(run: PayrollRun) {
    if (inFlight.current) return;
    inFlight.current = true;
    setOpening(run.id);
    setFailure(null);
    setMissing(null);
    try {
      const full = await client.payrollRun(run.id);
      const line = (full.lines ?? []).find((l) => l.employeeId === id);
      if (line) navigation.navigate('StaffSalaryLine', { runId: run.id, lineId: line.id });
      else setMissing(t('staffPersonPayslips.missing', { month: periodLabel(run.period) }));
    } catch (error) {
      setFailure(error);
    } finally {
      inFlight.current = false;
      setOpening(null);
    }
  }

  return (
    <PersonTopic
      title={t('staffPersonPayslips.title')}
      testID="person-payslips"
      person={person}
      allowed={(gate) =>
        gate.can('VIEW_SALARIES') && (gate.can('RUN_PAYROLL') || gate.can('RECORD_PAYMENTS'))
      }
    >
      {(e) => {
        if (runs.state.status === 'failed' && !runs.state.data)
          return (
            <LoadFailed
              error={runs.state.error}
              onRetry={runs.reload}
              testID="person-payslips-load-error"
            />
          );
        if (!runs.state.data) return <SkeletonList rows={3} testID="person-payslips-loading" />;
        const months = payslipMonths(runs.state.data, e);
        return (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="person-payslips-error" />
            {missing ? (
              <Notice tone="info" title={missing} testID="person-payslips-missing" />
            ) : null}
            {months.length === 0 ? (
              <EmptyState sentence={t('staffPersonPayslips.none')} testID="person-payslips-none" />
            ) : (
              <ListCard testID="person-payslips-list">
                {months.map((run, i) => (
                  <ListRow
                    key={run.id}
                    icon="receipt"
                    label={periodLabel(run.period)}
                    line={t('staffPersonPayslips.open')}
                    onPress={() => void open(run)}
                    loading={opening === run.id}
                    last={i === months.length - 1}
                    testID={`person-payslips-row-${run.period}`}
                  />
                ))}
              </ListCard>
            )}
          </View>
        );
      }}
    </PersonTopic>
  );
}
