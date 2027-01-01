/**
 * One person (the web's employee page): who they are, then one row per topic, each opening its
 * own small screen: shift and hours, their month, pay, how they are paid, PF and ESI, payslips,
 * advances, the Attendance app phone, their login and their profile changes. A row shows only
 * to a login the server would answer (pay rows need VIEW_SALARIES, the app and login rows
 * ADD_EDIT_EMPLOYEES, and so on). Main action: Edit the basics. More: Record leave, Ask for
 * profile details (the worker fills them in the Team app), Mark as left (a date, and a warning:
 * the server has no undo).
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { LeaveBalanceRow } from '../../api/contracts';
import type { EmployeeFull } from '../../api/staffPeopleCalls';
import { useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  DateSheet,
  dayLabel,
  ListCard,
  ListRow,
  Notice,
  PickerField,
  PrimaryButton,
  moreAction,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { dateText } from '../../lib/dateText';
import { count } from '../../lib/money';
import { todayIst } from '../../lib/today';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import { dotJoin } from '../../lib/text';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { dialDigits } from './employeeForm';
import { todayHoursLine } from './people/hours';
import { payText } from './people/pay';
import { paymentLine, statutoryLine } from './people/payment';
import { planLocked } from './staffAccess';
import { ActionFailed, LoadFailed, NoteSheet, StaffScreen, useStaffGate } from './staffKit';

const quiet = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

/** "Casual 4 left · Sick 6 left · Unpaid leave 2 taken" from the server's balances. */
export function balancesLine(row: LeaveBalanceRow | undefined): string | null {
  if (!row || row.balances.length === 0) return null;
  return row.balances
    .map((b) =>
      b.available == null
        ? t('staffPerson.taken', { type: b.leaveTypeName, days: count(b.used) })
        : t('staffPerson.leftOf', { type: b.leaveTypeName, days: count(b.available) }),
    )
    .join(' · ');
}

export function StaffPersonScreen() {
  const { client, openUrl } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPerson'>>();
  const { tokens } = useTheme();
  const id = route.params.id;
  const { state, refreshing, reload } = useLoad(
    () =>
      Promise.all([
        client.employeeFull(id),
        client.leaveBalances(id).catch(() => []),
        quiet(client.peopleSettings()),
        quiet(client.planEntitlements()),
      ]).then(([employee, balances, settings, entitlements]) => ({
        employee,
        balances,
        settings,
        entitlements,
      })),
    [client, id],
  );
  useFocusReload(reload);
  const [more, setMore] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [exitDate, setExitDate] = useState(todayIst());
  const [pickExit, setPickExit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [sheetError, setSheetError] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);
  const employee: EmployeeFull | null = state.data?.employee ?? null;

  async function askProfile() {
    if (busy || !employee) return;
    setMore(false);
    setBusy(true);
    setFailure(null);
    try {
      await client.requestEmployeeProfile(employee.id);
      setDoneLine(t('staffPerson.asked'));
      reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  async function markExit() {
    if (busy || !employee) return;
    setBusy(true);
    setSheetError(null);
    try {
      await client.exitEmployee(employee.id, exitDate);
      setExiting(false);
      setDoneLine(t('staffPerson.exited'));
      reload();
    } catch (error) {
      setSheetError(error);
    } finally {
      setBusy(false);
    }
  }

  // The top bar's More shows only when it holds something this login can do for this person.
  const access = useStaffGate();
  const hasMore =
    access.status === 'ready' &&
    employee?.status === 'ACTIVE' &&
    (access.gate.can('MARK_ATTENDANCE') || access.gate.can('ADD_EDIT_EMPLOYEES'));

  return (
    <StaffScreen
      title={t('staffPerson.title')}
      area="people"
      testID="person"
      refreshing={refreshing}
      onRefresh={reload}
      action={hasMore ? moreAction(() => setMore(true), 'person-more') : undefined}
      footer={(gate) =>
        gate.can('ADD_EDIT_EMPLOYEES') && employee?.status === 'ACTIVE' ? (
          <PrimaryButton
            label={t('staffPerson.edit')}
            onPress={() => navigation.navigate('StaffPersonForm', { id })}
            testID="person-edit"
          />
        ) : null
      }
    >
      {(gate) => {
        if (state.status === 'failed' && !employee)
          return <LoadFailed error={state.error} onRetry={reload} testID="person-error" />;
        if (!employee || !state.data) return <SkeletonList rows={5} testID="person-loading" />;
        const phone = dialDigits(employee.phone);
        const balances = balancesLine(state.data.balances.find((b) => b.employeeId === id));
        const canEdit = gate.can('ADD_EDIT_EMPLOYEES');
        const seesPay = gate.can('VIEW_SALARIES') && !employee.payHidden;
        const salaryOpen = !planLocked('salaries', state.data.entitlements);
        return (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="person-action-error" />
            {doneLine ? <Notice tone="success" title={doneLine} testID="person-done" /> : null}
            <Card testID="person-card">
              <AppText variant="heading">{employee.name}</AppText>
              <AppText color="textSecondary">
                {dotJoin(
                  employee.code,
                  employee.designation,
                  employee.status === 'EXITED'
                    ? t('staffPerson.leftOn', { date: dayLabel(employee.exitDate ?? '') })
                    : t('staffPerson.active'),
                )}
              </AppText>
              {employee.joinDate ? (
                <AppText color="textSecondary">
                  {t('staffPerson.joined', { date: dayLabel(employee.joinDate) })}
                </AppText>
              ) : null}
            </Card>
            {employee.phone ? (
              <ListCard testID="person-facts">
                <ListRow
                  icon="phone"
                  label={employee.phone}
                  line={phone ? t('staffPerson.callLine') : undefined}
                  onPress={phone ? () => openUrl(`tel:+91${phone}`) : undefined}
                  last={!phone}
                  testID="person-call"
                />
                {phone ? (
                  <ListRow
                    icon="share"
                    label={t('staffPerson.whatsapp')}
                    onPress={() => openUrl(`https://wa.me/91${phone}`)}
                    last
                    testID="person-whatsapp"
                  />
                ) : null}
              </ListCard>
            ) : null}
            <ListCard testID="person-topics">
              <ListRow
                icon="shift"
                label={t('staffPersonShift.title')}
                line={todayHoursLine(employee, state.data.settings)}
                onPress={() => navigation.navigate('StaffPersonShift', { id })}
                testID="person-shift"
              />
              {gate.can('VIEW_ATTENDANCE') && !planLocked('today', state.data.entitlements) ? (
                <ListRow
                  icon="calendar"
                  label={t('staffPerson.month')}
                  line={t('staffPerson.monthLine')}
                  onPress={() => navigation.navigate('StaffPersonMonth', { employeeId: id })}
                  testID="person-month"
                />
              ) : null}
              {seesPay ? (
                <ListRow
                  icon="salary"
                  label={t('staffPersonPay.title')}
                  line={payText(employee.payType, employee.salaryAmount)}
                  onPress={() => navigation.navigate('StaffPersonPay', { id })}
                  testID="person-pay"
                />
              ) : null}
              {seesPay ? (
                <ListRow
                  icon="bank"
                  label={t('staffPersonBank.title')}
                  line={paymentLine(employee)}
                  onPress={() => navigation.navigate('StaffPersonBank', { id })}
                  testID="person-bank"
                />
              ) : null}
              {seesPay ? (
                <ListRow
                  icon="shield"
                  label={t('staffPersonPf.title')}
                  line={statutoryLine(employee.statutory)}
                  onPress={() => navigation.navigate('StaffPersonPf', { id })}
                  testID="person-pf"
                />
              ) : null}
              {seesPay && salaryOpen && (gate.can('RUN_PAYROLL') || gate.can('RECORD_PAYMENTS')) ? (
                <ListRow
                  icon="receipt"
                  label={t('staffPersonPayslips.title')}
                  onPress={() => navigation.navigate('StaffPersonPayslips', { id })}
                  testID="person-payslips"
                />
              ) : null}
              {gate.can('VIEW_SALARIES') && salaryOpen && gate.can('MANAGE_ADVANCES') ? (
                <ListRow
                  icon="salary"
                  label={t('staffPersonAdvances.title')}
                  onPress={() => navigation.navigate('StaffPersonAdvances', { id })}
                  testID="person-advances"
                />
              ) : null}
              <ListRow
                icon="smartphone"
                label={t('staffPersonPhone.title')}
                line={employee.appPaired ? t('staffPerson.usesApp') : t('staffPerson.noApp')}
                onPress={
                  canEdit ? () => navigation.navigate('StaffPersonPhone', { id }) : undefined
                }
                testID="person-app"
              />
              <ListRow
                icon="roles"
                label={t('staffPersonLogin.title')}
                line={employee.userId ? t('staffPerson.linked') : t('staffPersonLogin.notLinked')}
                onPress={
                  canEdit ? () => navigation.navigate('StaffPersonLogin', { id }) : undefined
                }
                testID="person-login"
              />
              {canEdit && employee.userId ? (
                <ListRow
                  icon="person"
                  label={t('staffPersonChanges.title')}
                  line={t('staffPerson.changesLine')}
                  onPress={() => navigation.navigate('StaffPersonChanges', { id })}
                  testID="person-changes"
                />
              ) : null}
              <ListRow
                icon="calendar"
                label={t('staffPerson.leave')}
                line={balances ?? t('staffPerson.noBalances')}
                last
                testID="person-balances"
              />
            </ListCard>

            <BottomSheet
              visible={more}
              closeLabel={t('common.cancel')}
              onClose={() => setMore(false)}
              testID="person-more-sheet"
              title={employee.name}
            >
              <View style={{ gap: tokens.space.sm }}>
                <ListCard>
                  {gate.can('MARK_ATTENDANCE') && employee.status === 'ACTIVE' ? (
                    <ListRow
                      icon="calendar"
                      label={t('staffPerson.recordLeave')}
                      onPress={() => {
                        setMore(false);
                        navigation.navigate('StaffRecordLeave', { employeeId: employee.id });
                      }}
                      testID="person-more-leave"
                    />
                  ) : null}
                  {canEdit && employee.userId && employee.status === 'ACTIVE' ? (
                    <ListRow
                      icon="person"
                      label={t('staffPerson.askProfile')}
                      line={
                        employee.profileRequestedAt
                          ? t('staffPerson.askedOn', {
                              date: dateText(employee.profileRequestedAt),
                            })
                          : t('staffPerson.askProfileLine')
                      }
                      onPress={() => void askProfile()}
                      testID="person-more-ask"
                    />
                  ) : null}
                  {canEdit && employee.status === 'ACTIVE' ? (
                    <ListRow
                      icon="logout"
                      label={t('staffPerson.markExited')}
                      onPress={() => {
                        setMore(false);
                        setSheetError(null);
                        setExiting(true);
                      }}
                      last
                      testID="person-more-exit"
                    />
                  ) : null}
                </ListCard>
              </View>
            </BottomSheet>
            <NoteSheet
              visible={exiting}
              title={t('staffPerson.exitQuestion', { name: employee.name })}
              explanation={t('staffPerson.exitWarning')}
              confirmLabel={t('staffPerson.markExited')}
              busy={busy}
              error={sheetError}
              onConfirm={() => void markExit()}
              onCancel={() => setExiting(false)}
              testID="person-exit"
            >
              <PickerField
                label={t('staffPerson.exitDate')}
                value={dayLabel(exitDate)}
                placeholder={t('staffPerson.exitDate')}
                icon="calendar"
                onPress={() => setPickExit(true)}
                testID="person-exit-date"
              />
            </NoteSheet>
            <DateSheet
              visible={pickExit}
              title={t('staffPerson.exitDate')}
              value={exitDate}
              min={employee.joinDate ?? undefined}
              today={todayIst()}
              onDone={(d) => {
                setExitDate(d);
                setPickExit(false);
              }}
              onCancel={() => setPickExit(false)}
              testID="person-exit-calendar"
            />
          </View>
        );
      }}
    </StaffScreen>
  );
}
