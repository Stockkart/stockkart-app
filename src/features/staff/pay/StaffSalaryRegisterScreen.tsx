/**
 * The salary register of a month on the phone: the server's totals, how many people are paid,
 * then one row per person (code, paid days, gross and deductions as the server worked them out;
 * net at the right with how and when it was paid). A row opens the person's salary. Chips: All /
 * Not paid / Paid, on a finalised month.
 *
 * Main action "Share register" (VIEW_SALARIES): the server's own file, as Excel (every column and
 * a "Bank transfer" sheet of the people still to pay with their bank or UPI details) or as PDF
 * (`GET /hr/payroll-runs/{runId}/register?format=`). The phone lists and shares; it never adds a
 * salary up.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { SalaryRegisterFormat } from '../../../api/staffPayCalls';
import { useServices } from '../../../app/services';
import {
  AppText,
  ChoiceChips,
  EmptyState,
  ListCard,
  ListRow,
  OptionSheet,
  PrimaryButton,
  SkeletonList,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { count, rupees } from '../../../lib/money';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { dotJoin } from '../../../lib/text';
import { useTheme } from '../../../theme';
import {
  lineCounts,
  lineMatches,
  lineName,
  periodLabel,
  runStatusLabel,
  type LineFilter,
} from '../payroll';
import { LoadFailed, StaffScreen } from '../staffKit';
import type { FigureRow } from './lineView';
import { FigureCard, FileProblem, usePayFileShare } from './payKit';
import { paidCount, registerFileName, registerLine, registerPayment } from './registerEmail';

export function StaffSalaryRegisterScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffSalaryRegister'>>();
  const { tokens } = useTheme();
  const runId = route.params.runId;
  const { state, refreshing, reload } = useLoad(() => client.payrollRun(runId), [client, runId]);
  useFocusReload(reload);
  const [filter, setFilter] = useState<LineFilter>('ALL');
  const [choosing, setChoosing] = useState(false);
  const files = usePayFileShare();
  const run = state.data;
  const lines = run?.lines ?? [];
  const counts = lineCounts(lines);
  const final = run?.status === 'FINALISED';

  function share(format: SalaryRegisterFormat) {
    setChoosing(false);
    if (!run) return;
    void files.share(
      format,
      client.salaryRegisterFile(runId, format),
      registerFileName(run.period, format),
      format,
    );
  }

  const chips: readonly Choice<LineFilter>[] = [
    { value: 'ALL', label: t('staffMonth.all', { count: counts.ALL }) },
    { value: 'UNPAID', label: t('staffMonth.unpaid', { count: counts.UNPAID }) },
    { value: 'PAID', label: t('staffMonth.paid', { count: counts.PAID }) },
  ];

  return (
    <StaffScreen
      title={t('staffRegister.title')}
      area="salaries"
      testID="register"
      refreshing={refreshing}
      onRefresh={reload}
      footer={(gate) =>
        run && lines.length > 0 && gate.can('VIEW_SALARIES') ? (
          <PrimaryButton
            label={t('staffRegister.share')}
            onPress={() => setChoosing(true)}
            loading={files.sharing !== null}
            disabled={files.sharing !== null}
            testID="register-share"
          />
        ) : null
      }
    >
      {() => {
        if (state.status === 'failed' && !run)
          return <LoadFailed error={state.error} onRetry={reload} testID="register-error" />;
        if (!run) return <SkeletonList rows={5} testID="register-loading" />;
        const totals = run.totals;
        const paid = paidCount(lines);
        const figures: FigureRow[] = [
          {
            key: 'people',
            label: t('staffRegister.people'),
            value: count(totals?.employeeCount ?? lines.length),
          },
          { key: 'gross', label: t('staffMonth.gross'), value: rupees(totals?.gross) },
          {
            key: 'deductions',
            label: t('staffMonth.deductions'),
            value: rupees(totals?.deductions),
          },
          ...(totals?.advanceRecovered
            ? [
                {
                  key: 'advances',
                  label: t('staffMonth.advances'),
                  value: rupees(totals.advanceRecovered),
                },
              ]
            : []),
          ...(totals?.rounding
            ? [{ key: 'rounding', label: t('staffLine.rounding'), value: rupees(totals.rounding) }]
            : []),
          { key: 'net', label: t('staffMonth.net'), value: rupees(totals?.net) },
        ];
        return (
          <View style={{ gap: tokens.space.md }}>
            <FileProblem problem={files.problem} testID="register-file-problem" />
            <AppText color="textSecondary" testID="register-month">
              {dotJoin(
                periodLabel(run.period),
                runStatusLabel(run.status),
                final ? t('staffRegister.paidOf', { paid: paid.paid, of: paid.of }) : null,
              )}
            </AppText>
            <FigureCard rows={figures} strongLast testID="register-totals" />
            {final && lines.length > 0 ? (
              <ChoiceChips
                choices={chips}
                value={filter}
                onChange={setFilter}
                label={t('staffRegister.title')}
                layout="fill"
                testID="register-filter"
              />
            ) : null}
            {lines.length === 0 ? (
              <EmptyState sentence={t('staffMonth.nobody')} testID="register-none" />
            ) : (
              <ListCard testID="register-lines">
                {lines
                  .filter((l) => !final || lineMatches(l, filter))
                  .map((line, i, all) => (
                    <ListRow
                      key={line.id}
                      label={lineName(line)}
                      line={[
                        registerLine(line),
                        final && line.paymentStatus === 'PAID' && line.paymentReference?.trim()
                          ? t('staffRegister.reference', { ref: line.paymentReference.trim() })
                          : null,
                      ]
                        .filter(Boolean)
                        .join('\n')}
                      amount={rupees(line.net)}
                      amountLine={final ? registerPayment(line) : undefined}
                      amountTone={final && line.paymentStatus === 'PAID' ? 'success' : 'default'}
                      onPress={() =>
                        navigation.navigate('StaffSalaryLine', { runId, lineId: line.id })
                      }
                      last={i === all.length - 1}
                      testID={`register-line-${line.id}`}
                    />
                  ))}
              </ListCard>
            )}
            <OptionSheet
              visible={choosing}
              title={t('staffRegister.share')}
              options={[
                {
                  value: 'xlsx',
                  label: t('staffRegister.excel'),
                  line: t('staffRegister.excelLine'),
                },
                { value: 'pdf', label: t('staffRegister.pdf'), line: t('staffRegister.pdfLine') },
              ]}
              value={null}
              onPick={(v) => share(v as SalaryRegisterFormat)}
              onCancel={() => setChoosing(false)}
              testID="register-file-sheet"
            />
          </View>
        );
      }}
    </StaffScreen>
  );
}
