/**
 * One person's salary for a month (the web's payroll line drawer): net pay, the days the server
 * counted, each earning and deduction as the server lists them (an advance cut is the
 * `ADVANCE` deduction), and what is still owed on advances. Main action, once the month is
 * finalised: "Mark paid" (Cash / UPI / Bank, a date from the salary month's first day to today, an
 * optional reference) through the server's payment call, which pays a line once however often it
 * is sent; then "Share payslip" (the server's PDF). Before it is paid the payslip is the top bar's
 * share action; after, "Undo payment" is a quiet button under the figures.
 */
import { useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { HrPaymentMethod, PayrollLine } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  Chip,
  ChoiceChips,
  DateSheet,
  dayLabel,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PickerField,
  PrimaryButton,
  SkeletonList,
  TextButton,
  type Choice,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { todayIst } from '../../lib/today';
import { useLoad } from '../../lib/useLoad';
import type { RootParams } from '../../navigation/routes';
import { dotJoin } from '../../lib/text';
import { useTheme } from '../../theme';
import {
  lineActions,
  lineName,
  payDateRange,
  paymentLabel,
  payslipFileName,
  periodLabel,
} from './payroll';
import {
  ActionFailed,
  ComputerRows,
  LoadFailed,
  NoteSheet,
  StaffScreen,
  useStaffGate,
} from './staffKit';

const METHODS: readonly Choice<HrPaymentMethod>[] = [
  { value: 'CASH', label: t('staffLine.cash') },
  { value: 'UPI', label: t('staffLine.upi') },
  { value: 'BANK', label: t('staffLine.bank') },
];

const WARNING: Record<string, StringId> = {
  NO_SALARY: 'staffLine.warnNoSalary',
  DEDUCTIONS_EXCEED_PAY: 'staffLine.warnDeductions',
  STRUCTURE_DOES_NOT_FIT: 'staffLine.warnStructure',
  DEDUCTIONS_OVER_HALF: 'staffLine.warnOverHalf',
  ADVANCE_LIMITED_TO_HALF: 'staffLine.warnAdvanceHalf',
};

/** "Present 22 · Half days 1 · Paid leave 2 · Absent 1 · Paid days 25", from the server's counts. */
export function daysLine(line: PayrollLine): string | null {
  const d = line.dayCounts;
  if (!d) return null;
  const parts: string[] = [];
  const add = (id: StringId, v: number | null) => {
    if (v != null && v !== 0) parts.push(t(id, { days: count(v) }));
  };
  add('staffLine.present', d.present);
  add('staffLine.halfDays', d.halfDays);
  add('staffLine.paidLeave', d.paidLeave);
  add('staffLine.unpaidLeave', d.unpaidLeave);
  add('staffLine.absent', d.absent);
  add('staffLine.paidDays', d.paidDays);
  return parts.length > 0 ? dotJoin(...parts) : null;
}

export function StaffSalaryLineScreen() {
  const { client, invoices } = useServices();
  const route = useRoute<RouteProp<RootParams, 'StaffSalaryLine'>>();
  const { tokens } = useTheme();
  const { runId, lineId } = route.params;
  const { state, refreshing, reload } = useLoad(() => client.payrollRun(runId), [client, runId]);
  const run = state.data;
  const line = run?.lines?.find((l) => l.id === lineId) ?? null;
  const today = todayIst();
  const [paying, setPaying] = useState(false);
  const [method, setMethod] = useState<HrPaymentMethod>('CASH');
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState('');
  const [pickDate, setPickDate] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<unknown>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);

  useEffect(() => {
    if (line?.paymentMethod) setMethod(line.paymentMethod);
  }, [line?.paymentMethod]);

  async function pay() {
    if (busy || !line) return;
    setBusy(true);
    setSheetError(null);
    try {
      const answer = await client.paySalaries(runId, {
        lineIds: [line.id],
        date,
        method,
        reference: reference.trim() || null,
      });
      const mine = answer.lines.find((l) => l.lineId === line.id);
      if (mine?.status === 'PAID' || mine?.status === 'ALREADY_PAID') {
        setPaying(false);
        setDoneLine(t('staffLine.paidDone'));
        reload();
      } else if (mine?.status === 'IN_PROGRESS') {
        setSheetError(new Error(t('staffLine.inProgress')));
      } else {
        setSheetError(new Error(mine?.error ?? t('staffLine.notFound')));
      }
    } catch (error) {
      setSheetError(error);
    } finally {
      setBusy(false);
    }
  }

  async function undo(reason: string) {
    if (busy || !line) return;
    setBusy(true);
    setSheetError(null);
    try {
      await client.undoSalaryPayment(runId, line.id, reason || null);
      setUndoing(false);
      setDoneLine(t('staffLine.undone'));
      reload();
    } catch (error) {
      setSheetError(error);
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (busy || !line || !run) return;
    setBusy(true);
    setFailure(null);
    try {
      await invoices.sharePdf(
        client.payslipPdf(runId, line.id),
        payslipFileName(line.employeeSnapshot?.code, run.period),
      );
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  const range = run ? payDateRange(run, today) : null;
  // A plain Error (our own sentence) shows as is; a server refusal shows its words.
  const sheetProblem =
    sheetError instanceof Error && sheetError.name === 'Error' ? sheetError.message : null;

  // The payslip is the top bar's action until the salary is paid; then it is the main button.
  const access = useStaffGate();
  const topActions =
    run && line && access.status === 'ready' ? lineActions(run, line, access.gate) : null;
  const payslipOnTop = topActions?.payslip === true && line?.paymentStatus !== 'PAID';

  return (
    <StaffScreen
      title={t('staffLine.title')}
      area="salaries"
      testID="line"
      refreshing={refreshing}
      onRefresh={reload}
      action={
        payslipOnTop
          ? {
              icon: 'share',
              label: t('staffLine.sharePayslip'),
              onPress: () => void share(),
              testID: 'line-payslip',
            }
          : undefined
      }
      footer={(gate) => {
        if (!run || !line) return null;
        const actions = lineActions(run, line, gate);
        if (actions.pay)
          return (
            <PrimaryButton
              label={t('staffLine.markPaid')}
              onPress={() => {
                setSheetError(null);
                setDate(today);
                setPaying(true);
              }}
              disabled={busy}
              testID="line-pay"
            />
          );
        if (actions.payslip && line.paymentStatus === 'PAID')
          return (
            <PrimaryButton
              label={t('staffLine.sharePayslip')}
              onPress={() => void share()}
              loading={busy}
              disabled={busy}
              testID="line-share"
            />
          );
        return null;
      }}
    >
      {(gate) => {
        if (state.status === 'failed' && !run)
          return <LoadFailed error={state.error} onRetry={reload} testID="line-error" />;
        if (!run) return <SkeletonList rows={5} testID="line-loading" />;
        if (!line) return <Notice tone="info" title={t('staffLine.gone')} testID="line-gone" />;
        const actions = lineActions(run, line, gate);
        const days = daysLine(line);
        return (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="line-action-error" />
            {doneLine ? <Notice tone="success" title={doneLine} testID="line-done" /> : null}
            <Card testID="line-net">
              <View style={{ gap: tokens.space.xs }}>
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: tokens.space.sm,
                  }}
                >
                  <AppText variant="heading" style={{ flexShrink: 1 }} testID="line-name">
                    {lineName(line)}
                  </AppText>
                  <Chip
                    label={
                      run.status === 'FINALISED'
                        ? paymentLabel(line.paymentStatus)
                        : t('staffLine.draft')
                    }
                    tone={
                      run.status !== 'FINALISED'
                        ? 'neutral'
                        : line.paymentStatus === 'PAID'
                        ? 'success'
                        : 'warning'
                    }
                    testID="line-status"
                  />
                </View>
                <AppText variant="secondary" color="textSecondary">
                  {t('staffLine.netFor', { month: periodLabel(run.period) })}
                </AppText>
                <AppText variant="display" testID="line-net-value">
                  {rupees(line.net)}
                </AppText>
                {run.status === 'FINALISED' && line.paymentStatus === 'PAID' ? (
                  <AppText variant="secondary" color="textSecondary" testID="line-paid-on">
                    {t('staffLine.paidOn', {
                      date: dayLabel(line.paidAt ?? ''),
                      method: METHODS.find((m) => m.value === line.paymentMethod)?.label ?? '',
                    })}
                  </AppText>
                ) : null}
                {days ? (
                  <AppText variant="secondary" color="textSecondary" testID="line-days">
                    {days}
                  </AppText>
                ) : null}
              </View>
            </Card>
            {(line.warnings ?? []).map((w) => (
              <Notice
                key={w}
                tone="warning"
                title={WARNING[w] ? t(WARNING[w]) : w}
                testID={`line-warning-${w}`}
              />
            ))}
            <AppText variant="heading">{t('staffLine.earnings')}</AppText>
            <ListCard testID="line-earnings">
              {(line.earnings ?? []).map((e, i, all) => (
                <ListRow
                  key={`${e.kind}-${i}`}
                  label={e.label ?? e.kind}
                  amount={rupees(e.amount)}
                  last={i === all.length - 1}
                />
              ))}
              {(line.earnings ?? []).length === 0 ? (
                <ListRow label={t('staffLine.noEarnings')} last />
              ) : null}
            </ListCard>
            <AppText variant="heading">{t('staffLine.deductionsTitle')}</AppText>
            <ListCard testID="line-deductions">
              {(line.deductions ?? []).map((d, i, all) => (
                <ListRow
                  key={`${d.kind}-${i}`}
                  label={d.kind === 'ADVANCE' ? t('staffLine.advanceCut') : d.label ?? d.kind}
                  amount={rupees(d.amount)}
                  last={i === all.length - 1}
                />
              ))}
              {(line.deductions ?? []).length === 0 ? (
                <ListRow label={t('staffLine.noDeductions')} last />
              ) : null}
            </ListCard>
            {line.advanceOutstandingAfter ? (
              <AppText color="textSecondary" testID="line-still-owed">
                {t('staffLine.stillOwed', { amount: rupees(line.advanceOutstandingAfter) })}
              </AppText>
            ) : null}
            {actions.undo ? (
              <TextButton
                label={t('staffLine.undo')}
                onPress={() => {
                  setSheetError(null);
                  setUndoing(true);
                }}
                disabled={busy}
                testID="line-undo-open"
              />
            ) : null}
            <ComputerRows
              rows={[{ label: 'staffLine.adjustOnComputer', path: '/dashboard/hr/payroll' }]}
              testID="line-computer"
            />

            <BottomSheet
              visible={paying}
              closeLabel={t('common.cancel')}
              onClose={() => setPaying(false)}
              testID="line-pay-sheet"
              title={t('staffLine.payQuestion', { amount: rupees(line.net), name: lineName(line) })}
            >
              <View style={{ gap: tokens.space.sm }}>
                <ChoiceChips
                  choices={METHODS}
                  value={method}
                  onChange={setMethod}
                  label={t('staffLine.method')}
                  layout="fill"
                  testID="line-pay-method"
                />
                <PickerField
                  label={t('staffLine.payDate')}
                  value={dayLabel(date)}
                  placeholder={t('staffLine.payDate')}
                  icon="calendar"
                  onPress={() => setPickDate(true)}
                  testID="line-pay-date"
                />
                <FormField
                  label={method === 'CASH' ? t('staffLine.noteOptional') : t('staffLine.reference')}
                  value={reference}
                  onChangeText={setReference}
                  maxLength={100}
                  testID="line-pay-reference"
                />
                {sheetProblem ? (
                  <Notice tone="danger" title={sheetProblem} testID="line-pay-problem" />
                ) : sheetError ? (
                  <Notice
                    tone="danger"
                    title={errorText(sheetError).title}
                    line={errorText(sheetError).line}
                    testID="line-pay-error"
                  />
                ) : null}
                <PrimaryButton
                  label={t('staffLine.confirmPaid')}
                  onPress={() => void pay()}
                  loading={busy}
                  disabled={busy}
                  testID="line-pay-confirm"
                />
              </View>
            </BottomSheet>
            <DateSheet
              visible={pickDate}
              title={t('staffLine.payDate')}
              value={date}
              min={range?.min}
              max={range?.max}
              today={today}
              onDone={(d) => {
                setDate(d);
                setPickDate(false);
              }}
              onCancel={() => setPickDate(false)}
              testID="line-pay-calendar"
            />
            <NoteSheet
              visible={undoing}
              title={t('staffLine.undoQuestion', { name: lineName(line) })}
              explanation={t('staffLine.undoExplain')}
              confirmLabel={t('staffLine.undo')}
              noteLabel={t('staffLine.undoReason')}
              maxLength={500}
              busy={busy}
              error={sheetError}
              onConfirm={(reason) => void undo(reason)}
              onCancel={() => setUndoing(false)}
              testID="line-undo"
            />
          </View>
        );
      }}
    </StaffScreen>
  );
}
