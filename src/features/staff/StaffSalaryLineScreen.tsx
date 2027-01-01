/**
 * One person's salary for a month (the web's payroll line drawer): net pay, the days the server
 * counted, each earning and deduction as the server lists them (an advance cut is the
 * `ADVANCE` deduction), what is still owed on advances, and what the employer pays on top.
 *
 * Draft month (RUN_PAYROLL): "Changes for this month" lists the bonuses and deductions added by
 * hand and this month's advance cut; each opens a small sheet. Every save sends the whole list
 * (the server replaces it) and the screen then shows the line the server worked out again; the
 * phone never adds. Main action: "Add bonus or deduction".
 *
 * Finalised month: main action "Mark paid" (Cash / UPI / Bank, a date from the salary month's
 * first day to today, an optional reference) through the server's payment call, which pays a
 * line once however often it is sent; then "Share payslip" (the server's PDF). A paid line shows
 * how it was paid, with "Undo payment" under it. "Email payslip" asks the server to send the PDF
 * to the person's own address.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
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
  Collapsible,
  ConfirmSheet,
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
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { dotJoin } from '../../lib/text';
import { useTheme } from '../../theme';
import {
  adjustmentsBody,
  canAddItem,
  hasAdvance,
  itemLabel,
  itemsOf,
  kindLabel,
} from './pay/adjustments';
import { AdjustItemSheet, AdvanceCutSheet, type ItemValues } from './pay/AdjustSheets';
import {
  dayRows,
  employerRows,
  employmentNotes,
  lineDetail,
  paymentRows,
  payRateText,
  roundingRows,
  statutoryBasis,
} from './pay/lineView';
import { FigureCard } from './pay/payKit';
import {
  lineActions,
  lineName,
  payDateRange,
  paymentLabel,
  payslipFileName,
  periodLabel,
} from './payroll';
import { ActionFailed, LoadFailed, NoteSheet, StaffScreen, useStaffGate } from './staffKit';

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

/** Which small sheet is open over the line. */
type Sheet =
  | { kind: 'item'; index: number | null }
  | { kind: 'remove'; index: number }
  | { kind: 'cut' }
  | { kind: 'email' }
  | null;

export function StaffSalaryLineScreen() {
  const { client, invoices } = useServices();
  const navigation = useNavigation<RootNavigation>();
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
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<unknown>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);
  const [warnLine, setWarnLine] = useState<string | null>(null);

  useEffect(() => {
    if (line?.paymentMethod) setMethod(line.paymentMethod);
  }, [line?.paymentMethod]);

  function open(next: Sheet) {
    setSheetError(null);
    setSheet(next);
  }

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

  /** One change to the draft line: the whole list goes up, the server's line comes back. */
  async function adjust(change: Parameters<typeof adjustmentsBody>[1]) {
    if (busy || !line) return;
    setBusy(true);
    setSheetError(null);
    setFailure(null);
    setDoneLine(null);
    try {
      const answer = await client.savePayAdjustments(
        runId,
        line.id,
        adjustmentsBody(lineDetail(line), change),
      );
      setSheet(null);
      setDoneLine(t('staffAdjust.saved', { amount: rupees(answer.net) }));
      reload();
    } catch (error) {
      // The remove question has no room for a refusal: it goes to the top of the screen.
      if (change.kind === 'remove') {
        setSheet(null);
        setFailure(error);
      } else setSheetError(error);
    } finally {
      setBusy(false);
    }
  }

  async function email() {
    if (busy || !line) return;
    setBusy(true);
    setSheetError(null);
    setDoneLine(null);
    setWarnLine(null);
    try {
      const answer = await client.emailPayslips(runId, [line.id]);
      setSheet(null);
      if (answer.queued > 0) setDoneLine(t('staffLine.emailQueued'));
      else setWarnLine(t('staffLine.emailNoAddress', { name: lineName(line) }));
    } catch (error) {
      setSheetError(error);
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
        if (run.status === 'DRAFT' && gate.can('RUN_PAYROLL') && canAddItem(lineDetail(line)))
          return (
            <PrimaryButton
              label={t('staffAdjust.add')}
              onPress={() => open({ kind: 'item', index: null })}
              disabled={busy}
              testID="line-add-item"
            />
          );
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
        const detail = lineDetail(line);
        const days = daysLine(line);
        const allDays = dayRows(line);
        const employer = employerRows(line);
        const paidHow = run.status === 'FINALISED' ? paymentRows(line) : [];
        const canAdjust = run.status === 'DRAFT' && gate.can('RUN_PAYROLL');
        const items = itemsOf(detail);
        const earnings = line.earnings ?? [];
        const deductions = line.deductions ?? [];
        const advanceCut = deductions.find((d) => d.kind === 'ADVANCE')?.amount ?? null;
        const editing = sheet?.kind === 'item' && sheet.index != null ? items[sheet.index] : null;
        const removing = sheet?.kind === 'remove' ? items[sheet.index] : null;
        const who = dotJoin(
          line.employeeSnapshot?.code,
          line.employeeSnapshot?.designation,
          payRateText(line),
          ...employmentNotes(line),
        );
        return (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="line-action-error" />
            {doneLine ? <Notice tone="success" title={doneLine} testID="line-done" /> : null}
            {warnLine ? <Notice tone="warning" title={warnLine} testID="line-warn" /> : null}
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
                {who ? (
                  <AppText variant="secondary" color="textSecondary" testID="line-who">
                    {who}
                  </AppText>
                ) : null}
                <AppText
                  variant="secondary"
                  color="textSecondary"
                  style={{ marginTop: tokens.space.sm }}
                >
                  {t('staffLine.netFor', { month: periodLabel(run.period) })}
                </AppText>
                <AppText variant="display" testID="line-net-value">
                  {rupees(line.net)}
                </AppText>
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
                title={WARNING[w] ? t(WARNING[w]) : t('staffLine.warnOther')}
                testID={`line-warning-${w}`}
              />
            ))}
            {paidHow.length > 0 ? (
              <>
                <AppText variant="heading">{t('staffLine.payment')}</AppText>
                <FigureCard rows={paidHow} testID="line-paid" />
              </>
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
            {canAdjust ? (
              <>
                <AppText variant="heading">{t('staffAdjust.title')}</AppText>
                <ListCard testID="line-changes">
                  {items.map((item, i) => (
                    <ListRow
                      key={`${item.kind}-${i}`}
                      label={itemLabel(item)}
                      line={item.note?.trim() ? kindLabel(item.kind) : undefined}
                      amount={
                        item.kind === 'BONUS'
                          ? t('staffAdjust.plus', { amount: rupees(item.amount) })
                          : t('staffAdjust.minus', { amount: rupees(item.amount) })
                      }
                      onPress={() => open({ kind: 'item', index: i })}
                      last={i === items.length - 1 && !hasAdvance(detail)}
                      testID={`line-item-${i}`}
                    />
                  ))}
                  {items.length === 0 ? (
                    <ListRow
                      label={t('staffAdjust.none')}
                      last={!hasAdvance(detail)}
                      testID="line-item-none"
                    />
                  ) : null}
                  {hasAdvance(detail) ? (
                    <ListRow
                      label={t('staffAdjust.cutRow')}
                      line={
                        detail.advanceOverride != null
                          ? t('staffAdjust.cutLineByHand')
                          : t('staffAdjust.cutLineAuto')
                      }
                      amount={advanceCut != null ? rupees(advanceCut) : rupees(0)}
                      onPress={() => open({ kind: 'cut' })}
                      last
                      testID="line-cut"
                    />
                  ) : null}
                </ListCard>
              </>
            ) : null}
            <AppText variant="heading">{t('staffLine.earnings')}</AppText>
            <ListCard testID="line-earnings">
              {earnings.map((e, i) => (
                <ListRow
                  key={`${e.kind}-${i}`}
                  label={e.label ?? t('staffLine.earnings')}
                  amount={rupees(e.amount)}
                  last={earnings.length === 1}
                />
              ))}
              {earnings.length === 0 ? <ListRow label={t('staffLine.noEarnings')} last /> : null}
              {earnings.length > 1 ? (
                <ListRow
                  label={t('staffMonth.gross')}
                  amount={rupees(line.gross)}
                  last
                  testID="line-gross"
                />
              ) : null}
            </ListCard>
            <AppText variant="heading">{t('staffLine.deductionsTitle')}</AppText>
            <ListCard testID="line-deductions">
              {deductions.map((d, i) => (
                <ListRow
                  key={`${d.kind}-${i}`}
                  label={
                    d.kind === 'ADVANCE'
                      ? t('staffLine.advanceCut')
                      : d.label ?? t('staffLine.deductionsTitle')
                  }
                  line={
                    d.kind === 'ADVANCE' && detail.advanceOverride != null
                      ? t('staffAdjust.cutByHand')
                      : undefined
                  }
                  amount={rupees(d.amount)}
                  last={deductions.length === 1}
                />
              ))}
              {deductions.length === 0 ? (
                <ListRow label={t('staffLine.noDeductions')} last />
              ) : null}
              {deductions.length > 1 ? (
                <ListRow
                  label={t('staffLine.totalDeductions')}
                  amount={rupees(line.totalDeductions)}
                  last
                  testID="line-total-deductions"
                />
              ) : null}
            </ListCard>
            {line.advanceOutstandingAfter ? (
              <AppText color="textSecondary" testID="line-still-owed">
                {t('staffLine.stillOwed', { amount: rupees(line.advanceOutstandingAfter) })}
              </AppText>
            ) : null}
            <FigureCard rows={roundingRows(line)} testID="line-rounding" />
            {allDays.length > 0 ? (
              <Collapsible
                title={t('staffLine.daysTitle')}
                summary={
                  line.dayCounts?.paidDays != null
                    ? t('staffLine.paidDays', { days: count(line.dayCounts.paidDays) })
                    : undefined
                }
                testID="line-all-days"
              >
                <View style={{ gap: tokens.space.sm }}>
                  <AppText variant="secondary" color="textSecondary">
                    {t('staffMonth.dates', {
                      from: dayLabel(line.fromDate),
                      to: dayLabel(line.toDate),
                    })}
                  </AppText>
                  <FigureCard rows={allDays} testID="line-day-rows" />
                </View>
              </Collapsible>
            ) : null}
            {employer.length > 0 ? (
              <Collapsible title={t('staffLine.employerTitle')} testID="line-employer">
                <View style={{ gap: tokens.space.sm }}>
                  <AppText variant="secondary" color="textSecondary">
                    {t('staffLine.employerHint')}
                  </AppText>
                  <FigureCard
                    rows={employer}
                    footnote={statutoryBasis(line)}
                    testID="line-employer-rows"
                  />
                </View>
              </Collapsible>
            ) : null}
            {gate.can('VIEW_ATTENDANCE') ||
            (run.status === 'FINALISED' && gate.can('RUN_PAYROLL')) ? (
              <ListCard testID="line-more">
                {gate.can('VIEW_ATTENDANCE') ? (
                  <ListRow
                    icon="calendar"
                    label={t('staffLine.attendance')}
                    line={t('staffLine.attendanceLine')}
                    onPress={() =>
                      navigation.navigate('StaffPersonMonth', {
                        employeeId: line.employeeId,
                        month: line.toDate.slice(0, 7),
                      })
                    }
                    last={!(run.status === 'FINALISED' && gate.can('RUN_PAYROLL'))}
                    testID="line-attendance"
                  />
                ) : null}
                {run.status === 'FINALISED' && gate.can('RUN_PAYROLL') ? (
                  <ListRow
                    icon="mail"
                    label={t('staffLine.emailPayslip')}
                    line={t('staffLine.emailPayslipLine')}
                    onPress={() => open({ kind: 'email' })}
                    disabled={busy}
                    last
                    testID="line-email"
                  />
                ) : null}
              </ListCard>
            ) : null}

            <AdjustItemSheet
              visible={sheet?.kind === 'item'}
              item={editing}
              busy={busy}
              error={sheetError}
              onSave={(values: ItemValues) =>
                void adjust(
                  sheet?.kind === 'item' && sheet.index != null
                    ? { kind: 'change', index: sheet.index, item: values }
                    : { kind: 'add', item: values },
                )
              }
              onRemove={
                sheet?.kind === 'item' && sheet.index != null
                  ? () => open({ kind: 'remove', index: sheet.index as number })
                  : undefined
              }
              onCancel={() => setSheet(null)}
              testID="line-item-sheet"
            />
            <ConfirmSheet
              visible={sheet?.kind === 'remove'}
              question={
                removing
                  ? t('staffAdjust.removeQuestion', {
                      what: itemLabel(removing),
                      amount: rupees(removing.amount),
                    })
                  : ''
              }
              explanation={t('staffAdjust.removeExplain')}
              confirmLabel={t('staffAdjust.remove')}
              cancelLabel={t('common.cancel')}
              onConfirm={() => {
                if (sheet?.kind === 'remove') void adjust({ kind: 'remove', index: sheet.index });
              }}
              onCancel={() => setSheet(null)}
              testID="line-remove-sheet"
            />
            <AdvanceCutSheet
              visible={sheet?.kind === 'cut'}
              override={detail.advanceOverride ?? null}
              taken={advanceCut}
              busy={busy}
              error={sheetError}
              onSave={(amount) => void adjust({ kind: 'advance', amount })}
              onCancel={() => setSheet(null)}
              testID="line-cut-sheet"
            />
            <NoteSheet
              visible={sheet?.kind === 'email'}
              title={t('staffLine.emailQuestion', { name: lineName(line) })}
              explanation={t('staffLine.emailExplain')}
              confirmLabel={t('staffLine.emailSend')}
              busy={busy}
              error={sheetError}
              onConfirm={() => void email()}
              onCancel={() => setSheet(null)}
              testID="line-email-sheet"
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
