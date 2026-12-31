/**
 * One person (the web's employee page, Profile tab): their details, today's shift, pay (with
 * VIEW_SALARIES, shown as the server stores it), whether they use the Attendance app, and their
 * leave left this year (the server's balances). Main action: Edit the basics. More: Record leave,
 * Ask for profile details (the worker fills them in the Team app), Mark as left (a date, and a
 * warning: the server has no undo). Shift, pay, bank and PF/ESI details, and pairing a phone
 * stay on the computer.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { Employee, LeaveBalanceRow } from '../../api/contracts';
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
  SkeletonList,
  TextButton,
} from '../../components';
import { t } from '../../i18n';
import { count, rupees } from '../../lib/money';
import { todayIst } from '../../lib/today';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { dialDigits } from './employeeForm';
import { ActionFailed, ComputerRows, LoadFailed, NoteSheet, StaffScreen } from './staffKit';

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

export function payLine(e: Employee): string | null {
  if (e.payHidden || e.salaryAmount == null || !e.payType) return null;
  const amount = rupees(e.salaryAmount);
  if (e.payType === 'DAILY') return t('staffPerson.payDaily', { amount });
  if (e.payType === 'ANNUAL') return t('staffPerson.payYearly', { amount });
  return t('staffPerson.payMonthly', { amount });
}

export function StaffPersonScreen() {
  const { client, openUrl } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPerson'>>();
  const { tokens } = useTheme();
  const id = route.params.id;
  const { state, refreshing, reload } = useLoad(
    () =>
      Promise.all([client.employee(id), client.leaveBalances(id).catch(() => [])]).then(
        ([employee, balances]) => ({ employee, balances }),
      ),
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
  const employee = state.data?.employee ?? null;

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

  return (
    <StaffScreen
      title={employee?.name ?? t('staffPerson.title')}
      area="people"
      testID="person"
      refreshing={refreshing}
      onRefresh={reload}
      action={{
        icon: 'moreActions',
        label: t('staffPerson.more'),
        onPress: () => setMore(true),
        testID: 'person-more',
      }}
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
        const pay = gate.can('VIEW_SALARIES') ? payLine(employee) : null;
        const canEdit = gate.can('ADD_EDIT_EMPLOYEES');
        return (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="person-action-error" />
            {doneLine ? <Notice tone="success" title={doneLine} testID="person-done" /> : null}
            <Card testID="person-card">
              <AppText variant="heading">{employee.name}</AppText>
              <AppText color="textSecondary">
                {[
                  employee.code,
                  employee.designation,
                  employee.status === 'EXITED'
                    ? t('staffPerson.leftOn', { date: dayLabel(employee.exitDate ?? '') })
                    : t('staffPerson.active'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </AppText>
              {employee.joinDate ? (
                <AppText color="textSecondary">
                  {t('staffPerson.joined', { date: dayLabel(employee.joinDate) })}
                </AppText>
              ) : null}
            </Card>
            <ListCard testID="person-facts">
              {employee.phone ? (
                <ListRow
                  icon="phone"
                  label={employee.phone}
                  line={phone ? t('staffPerson.callLine') : undefined}
                  onPress={phone ? () => openUrl(`tel:+91${phone}`) : undefined}
                  testID="person-call"
                />
              ) : null}
              {phone ? (
                <ListRow
                  icon="share"
                  label={t('staffPerson.whatsapp')}
                  onPress={() => openUrl(`https://wa.me/91${phone}`)}
                  testID="person-whatsapp"
                />
              ) : null}
              <ListRow
                icon="clock"
                label={
                  employee.shiftToday?.name
                    ? t('staffPerson.shift', { shift: employee.shiftToday.name })
                    : employee.hoursSource === 'OWN'
                    ? t('staffPerson.ownHours', {
                        from: employee.workStart ?? '',
                        to: employee.workEnd ?? '',
                      })
                    : t('staffPerson.shopHours')
                }
                testID="person-shift"
              />
              <ListRow
                icon="phone"
                label={employee.appPaired ? t('staffPerson.usesApp') : t('staffPerson.noApp')}
                testID="person-app"
              />
              {pay ? <ListRow icon="salary" label={pay} testID="person-pay" /> : null}
              {balances ? (
                <ListRow icon="calendar" label={balances} last testID="person-balances" />
              ) : (
                <ListRow
                  icon="calendar"
                  label={t('staffPerson.noBalances')}
                  last
                  testID="person-balances"
                />
              )}
            </ListCard>
            <ComputerRows
              rows={[
                { label: 'staffPerson.computerShift', path: '/dashboard/hr/employees' },
                { label: 'staffPerson.computerPay', path: '/dashboard/hr/employees' },
                { label: 'staffPerson.computerPair', path: '/dashboard/hr/employees' },
              ]}
              testID="person-computer"
            />

            <BottomSheet
              visible={more}
              closeLabel={t('common.cancel')}
              onClose={() => setMore(false)}
              testID="person-more-sheet"
            >
              <View style={{ gap: tokens.space.sm }}>
                <AppText variant="heading" accessibilityRole="header">
                  {employee.name}
                </AppText>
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
                      line={t('staffPerson.askProfileLine')}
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
                  ) : (
                    <ListRow label={t('staffPerson.nothingMore')} last testID="person-more-none" />
                  )}
                </ListCard>
                <TextButton
                  label={t('common.cancel')}
                  onPress={() => setMore(false)}
                  testID="person-more-cancel"
                />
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
