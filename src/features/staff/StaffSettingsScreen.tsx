/**
 * HR settings (the web's HR settings page) as a hub: one row per topic, each showing its current
 * value in a line and opening its own small screen (`settings/`). Attendance: shop days and hours,
 * shifts, the attendance app, holidays. Leave: the leave year and leave types. Pay: pay rules, the
 * salary month, the salary split, PF / ESI / professional tax, the payslip. Access (owner only):
 * who can do what. A shop that has not finished setting HR up sees the three "get started" steps
 * first. Without MANAGE_SETTINGS every topic opens read only.
 */
import { useNavigation } from '@react-navigation/native';
import { View } from 'react-native';

import { useServices, useShop } from '../../app/services';
import { useShopData } from '../../app/shopData';
import { AppText, ListCard, ListRow, Notice, SkeletonList, type IconName } from '../../components';
import { t, tn, type StringId } from '../../i18n';
import { dotJoin } from '../../lib/text';
import { todayIst } from '../../lib/today';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  captureLine,
  hoursLine,
  leaveYearLabel,
  payRulesLine,
  payslipLine,
  salaryMonthLine,
  splitLine,
  statutoryLine,
} from './settings/settingsRules';
import { LoadFailed, StaffScreen, useStaffGate } from './staffKit';

/** A hub row: the settings value it shows and the screen it opens. */
interface TopicRow {
  key: string;
  icon: IconName;
  label: StringId;
  line: string;
  go: () => void;
}

export function StaffSettingsScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const shopData = useShopData();
  const owner = shopData.state.status === 'ready' && shopData.state.data.access.owner === true;
  const access = useStaffGate();
  const gate = access.status === 'ready' ? access.gate : null;
  const canEdit = gate?.can('MANAGE_SETTINGS') ?? false;
  const thisYear = Number(todayIst().slice(0, 4));
  const settings = useLoad(() => client.hrSettingsDoc(), [client, shop.shopId]);
  // The lines under Holidays, Leave types and the get-started steps: a failed read leaves the
  // line out, the row still opens.
  const extras = useLoad(
    () =>
      Promise.all([
        client.holidays(thisYear).catch(() => null),
        client.leaveTypes().catch(() => null),
        client.hrSetupStatus().catch(() => null),
      ]),
    [client, shop.shopId, thisYear],
  );
  function reloadAll() {
    settings.reload();
    extras.reload();
  }
  useFocusReload(reloadAll);

  const doc = settings.state.data;
  const [holidays, types, setup] = extras.state.data ?? [null, null, null];
  const shifts = doc?.shifts ?? [];

  const attendance: TopicRow[] = doc
    ? [
        {
          key: 'hours',
          icon: 'clock',
          label: 'staffHours.title',
          line: hoursLine(doc),
          go: () => navigation.navigate('StaffShopHours'),
        },
        {
          key: 'shifts',
          icon: 'shift',
          label: 'staffShift.listTitle',
          line:
            shifts.length > 0
              ? dotJoin(
                  tn('staffShift.count', shifts.length),
                  shifts
                    .slice(0, 3)
                    .map((s) => s.name)
                    .join(', '),
                )
              : t('staffShift.noneShort'),
          go: () => navigation.navigate('StaffShifts'),
        },
        {
          key: 'capture',
          icon: 'smartphone',
          label: 'staffCapture.title',
          line: captureLine(doc),
          go: () => navigation.navigate('StaffCapture'),
        },
        {
          key: 'holidays',
          icon: 'calendar',
          label: 'staffSettings.holidays',
          line: holidays
            ? tn('staffHolidays.countLine', holidays.length, { year: thisYear })
            : t('staffHolidays.rowLine'),
          go: () => navigation.navigate('StaffHolidays'),
        },
      ]
    : [];
  const leave: TopicRow[] = doc
    ? [
        {
          key: 'leave-types',
          icon: 'approved',
          label: 'staffLeaveTypes.title',
          line: dotJoin(
            types
              ? tn('staffLeaveTypes.countLine', types.filter((lt) => lt.active !== false).length)
              : null,
            t('staffLeaveTypes.yearLine', { month: leaveYearLabel(doc.leaveYearStartMonth) }),
          ),
          go: () => navigation.navigate('StaffLeaveTypes'),
        },
      ]
    : [];
  const pay: TopicRow[] = doc
    ? [
        {
          key: 'pay-rules',
          icon: 'salary',
          label: 'staffPayRules.title',
          line: payRulesLine(doc),
          go: () => navigation.navigate('StaffPayRules'),
        },
        {
          key: 'salary-month',
          icon: 'timer',
          label: 'staffSalaryMonth.title',
          line: salaryMonthLine(doc),
          go: () => navigation.navigate('StaffSalaryMonthRules'),
        },
        {
          key: 'salary-split',
          icon: 'sheet',
          label: 'staffSplit.title',
          line: splitLine(doc),
          go: () => navigation.navigate('StaffSalarySplit'),
        },
        {
          key: 'statutory',
          icon: 'bank',
          label: 'staffStatutory.title',
          line: statutoryLine(doc),
          go: () => navigation.navigate('StaffStatutory'),
        },
        {
          key: 'payslip',
          icon: 'receipt',
          label: 'staffPayslip.title',
          line: payslipLine(doc),
          go: () => navigation.navigate('StaffPayslipOptions'),
        },
      ]
    : [];
  const roles: TopicRow[] =
    doc && owner
      ? [
          {
            key: 'roles',
            icon: 'roles',
            label: 'staffRoles.title',
            line: t('staffRoles.rowLine'),
            go: () => navigation.navigate('StaffRoles'),
          },
        ]
      : [];

  const section = (title: StringId, rows: TopicRow[]) =>
    rows.length > 0 ? (
      <View style={{ gap: tokens.space.sm }}>
        <AppText variant="heading">{t(title)}</AppText>
        <ListCard testID={`hr-settings-${rows[0].key}-card`}>
          {rows.map((row, i) => (
            <ListRow
              key={row.key}
              icon={row.icon}
              label={t(row.label)}
              line={row.line}
              onPress={row.go}
              last={i === rows.length - 1}
              testID={`hr-settings-${row.key}`}
            />
          ))}
        </ListCard>
      </View>
    ) : null;

  // The desktop's "Get started with HR" card: shown until all three steps are done.
  const steps = setup
    ? [
        {
          key: 'rules',
          done: setup.settingsSaved,
          label: 'staffSettings.stepRules' as const,
          line: 'staffSettings.stepRulesLine' as const,
          go: canEdit ? () => navigation.navigate('StaffShopHours') : undefined,
        },
        {
          key: 'people',
          done: setup.employeeCount > 0,
          label: 'staffSettings.stepPeople' as const,
          line: 'staffSettings.stepPeopleLine' as const,
          go: gate?.can('ADD_EDIT_EMPLOYEES')
            ? () => navigation.navigate('StaffPersonForm')
            : undefined,
        },
        {
          key: 'attendance',
          done: setup.attendanceMarked,
          label: 'staffSettings.stepAttendance' as const,
          line: 'staffSettings.stepAttendanceLine' as const,
          go: gate?.sees('today') ? () => navigation.navigate('StaffToday') : undefined,
        },
      ]
    : [];
  const nextStep = steps.findIndex((s) => !s.done);

  return (
    <StaffScreen
      title={t('staffSettings.title')}
      area="settings"
      testID="hr-settings"
      refreshing={settings.refreshing || extras.refreshing}
      onRefresh={reloadAll}
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          {!canEdit ? (
            <Notice
              tone="info"
              title={t('staffSettings.readOnly')}
              testID="hr-settings-read-only"
            />
          ) : null}
          {settings.state.status === 'failed' && !doc ? (
            <LoadFailed
              error={settings.state.error}
              onRetry={settings.reload}
              testID="hr-settings-error"
            />
          ) : !doc ? (
            <SkeletonList rows={6} testID="hr-settings-loading" />
          ) : (
            <>
              {nextStep >= 0 ? (
                <View style={{ gap: tokens.space.sm }}>
                  <AppText variant="heading">{t('staffSettings.getStarted')}</AppText>
                  <ListCard testID="hr-settings-steps">
                    {steps.map((step, i) => (
                      <ListRow
                        key={step.key}
                        icon={step.done ? 'check' : i === nextStep ? 'chevron' : 'clock'}
                        label={t(step.label)}
                        line={step.done ? t('staffSettings.stepDone') : t(step.line)}
                        onPress={step.done ? undefined : step.go}
                        last={i === steps.length - 1}
                        testID={`hr-settings-step-${step.key}`}
                      />
                    ))}
                  </ListCard>
                </View>
              ) : null}
              {!doc.saved && canEdit ? (
                <Notice
                  tone="info"
                  title={t('staffSettings.startingValues')}
                  testID="hr-settings-starting"
                />
              ) : null}
              {section('staffSettings.attendance', attendance)}
              {section('staffSettings.leave', leave)}
              {section('staffSettings.pay', pay)}
              {section('staffSettings.access', roles)}
            </>
          )}
        </View>
      )}
    </StaffScreen>
  );
}
