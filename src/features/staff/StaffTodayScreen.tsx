/**
 * Today (the web's Attendance page, daily register): who is in, and a mark for each person.
 * Tapping Present, Absent or Half day saves that one row at once (`PUT /hr/attendance/days`, the row's sessions and
 * note sent back with it, since the save is absolute); the server's answer replaces the row. A
 * person who uses the Attendance app needs a reason first. The main button marks everyone still
 * not marked as Present (`POST /hr/attendance/mark-unmarked-present`, insert-only, so a retry is
 * safe). Tapping a person opens their day: Clear the mark, or Record leave. The day is picked on
 * the calendar, up to the server's today. A finalised month shows read only.
 *
 * The whole-shop month grid, times and several sessions per day stay on the computer.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import type { AttendanceRow, DailyRegister, SaveDayStatus } from '../../api/contracts';
import { isServerRefusal } from '../../api/transport';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  DateSheet,
  dayLabel,
  EmptyState,
  Icon,
  ListCard,
  ListRow,
  Notice,
  PickerField,
  PrimaryButton,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { todayIst } from '../../lib/today';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { ReasonSheet, type MarkReason } from './ReasonSheet';
import { ActionFailed, ComputerRows, LoadFailed, StaffScreen } from './staffKit';
import {
  bulkNeedsReason,
  canMarkRow,
  isNotIn,
  markBody,
  matches,
  mergeRows,
  pickedMark,
  registerRows,
  rowLine,
  todayCounts,
  type TodayFilter,
} from './today';

const MARKS: readonly Choice<SaveDayStatus>[] = [
  { value: 'PRESENT', label: t('staffToday.present') },
  { value: 'ABSENT', label: t('staffToday.absent') },
  { value: 'HALF_DAY', label: t('staffToday.halfDay') },
];

/** The name line of a person's row: tall enough to tap, the chevron's size, the pressed dim. */
const ROW_HEAD = 32;
const ROW_CHEVRON = 20;
const PRESSED = 0.85;

type Pending = { kind: 'row'; row: AttendanceRow; status: SaveDayStatus } | { kind: 'all' } | null;

export function StaffTodayScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [day, setDay] = useState<string | null>(null);
  const [serverToday, setServerToday] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [filter, setFilter] = useState<TodayFilter>('ALL');
  const [register, setRegister] = useState<DailyRegister | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [needReason, setNeedReason] = useState<Pending>(null);
  const [opened, setOpened] = useState<AttendanceRow | null>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);

  const { state, refreshing, reload } = useLoad(
    () => client.attendanceDaily(day ?? undefined),
    [client, shop.shopId, day],
  );
  useFocusReload(reload);
  useEffect(() => {
    if (state.status === 'ready') {
      setRegister(state.data);
      if (day === null) setServerToday(state.data.date);
    }
  }, [state, day]);

  const rows = register ? registerRows(register.rows) : [];
  const counts = todayCounts(rows);
  const shown = rows.filter((r) => matches(r, filter));
  const date = register?.date ?? day ?? '';
  const filters: readonly Choice<TodayFilter>[] = [
    { value: 'ALL', label: t('staffToday.all', { count: counts.ALL }) },
    { value: 'IN', label: t('staffToday.in', { count: counts.IN }) },
    { value: 'NOT_IN', label: t('staffToday.notIn', { count: counts.NOT_IN }) },
    { value: 'LEAVE', label: t('staffToday.leave', { count: counts.LEAVE }) },
  ];

  async function save(row: AttendanceRow, status: SaveDayStatus, reason?: MarkReason) {
    if (busy) return;
    setBusy(row.employeeId);
    setFailure(null);
    setDoneLine(null);
    try {
      const saved = await client.saveAttendance([markBody(row, status, reason ?? null)]);
      setRegister((r) => (r ? { ...r, rows: mergeRows(r.rows, saved) } : r));
    } catch (error) {
      setFailure(error);
      // "A reason is required…" when the app pairing changed since the read: read the day again.
      if (isServerRefusal(error) && error.status === 400) reload();
    } finally {
      setBusy(null);
    }
  }

  function tap(row: AttendanceRow, status: SaveDayStatus) {
    if (row.markReasonRequired) setNeedReason({ kind: 'row', row, status });
    else void save(row, status);
  }

  async function markAll(reason?: MarkReason) {
    if (busy || !register) return;
    setBusy('all');
    setFailure(null);
    setDoneLine(null);
    try {
      const answer = await client.markUnmarkedPresent({
        dates: [register.date],
        reason: reason?.reason ?? null,
        reasonText: reason?.reasonText ?? null,
      });
      setDoneLine(t('staffToday.markedAll', { count: answer.marked }));
      reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  const locked = register?.locked ?? false;
  const left = rows.filter(isNotIn).length;

  return (
    <StaffScreen
      title={t('staffToday.title')}
      area="today"
      testID="today"
      refreshing={refreshing}
      onRefresh={reload}
      footer={(gate) =>
        gate.can('MARK_ATTENDANCE') && !locked && left > 0 ? (
          <PrimaryButton
            label={t('staffToday.markAllPresent', { count: left })}
            loading={busy === 'all'}
            disabled={busy !== null}
            onPress={() =>
              bulkNeedsReason(rows) ? setNeedReason({ kind: 'all' }) : void markAll()
            }
            testID="today-mark-all"
          />
        ) : null
      }
    >
      {(gate) => {
        const canMark = gate.can('MARK_ATTENDANCE') && !locked;
        return (
          <View style={{ gap: tokens.space.md }}>
            <PickerField
              label={t('staffToday.day')}
              value={date ? dayLabel(date) : ''}
              placeholder={t('staffToday.pickDay')}
              icon="calendar"
              onPress={() => setPicking(true)}
              testID="today-day"
            />
            {locked ? (
              <Notice tone="info" title={t('staffToday.locked')} testID="today-locked" />
            ) : null}
            {state.status === 'failed' ? (
              <LoadFailed error={state.error} onRetry={reload} testID="today-error" />
            ) : null}
            <ActionFailed error={failure} testID="today-save-error" />
            {doneLine ? <Notice tone="success" title={doneLine} testID="today-done" /> : null}
            {register ? (
              <ChoiceChips
                choices={filters}
                value={filter}
                onChange={setFilter}
                label={t('staffToday.title')}
                layout="scroll"
                testID="today-filter"
              />
            ) : null}
            {!register && state.status === 'loading' ? (
              <SkeletonList rows={5} testID="today-loading" />
            ) : register && shown.length === 0 ? (
              <EmptyState
                sentence={rows.length === 0 ? t('staffToday.nobody') : t('staffToday.noneHere')}
                testID="today-none"
              />
            ) : (
              <ListCard testID="today-rows">
                {shown.map((row, i) => {
                  const name = row.name || row.code;
                  const line = rowLine(row);
                  const head = (
                    <View
                      style={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        columnGap: tokens.space.sm,
                      }}
                    >
                      <AppText style={{ flexGrow: 1, flexShrink: 1, flexBasis: '45%' }}>
                        {name}
                      </AppText>
                      <AppText
                        variant="secondary"
                        color="textSecondary"
                        align="right"
                        style={{ flexShrink: 1, marginLeft: 'auto' }}
                        testID={`today-row-${row.employeeId}-line`}
                      >
                        {line}
                      </AppText>
                      {busy === row.employeeId ? (
                        <ActivityIndicator color={tokens.color.brand} />
                      ) : canMark ? (
                        <Icon name="chevron" size={ROW_CHEVRON} color="textSecondary" />
                      ) : null}
                    </View>
                  );
                  return (
                    <View
                      key={row.employeeId}
                      style={{
                        paddingHorizontal: tokens.space.md,
                        paddingVertical: tokens.space.sm + tokens.space.xs,
                        gap: tokens.space.sm,
                        ...(i === shown.length - 1
                          ? {}
                          : {
                              borderBottomWidth: 1,
                              borderBottomColor: tokens.color.borderDefault,
                            }),
                      }}
                      testID={`today-row-${row.employeeId}`}
                    >
                      {canMark ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t('staffToday.openPerson', { name, line })}
                          onPress={() => setOpened(row)}
                          style={({ pressed }) => ({
                            minHeight: ROW_HEAD,
                            justifyContent: 'center',
                            opacity: pressed ? PRESSED : 1,
                          })}
                          testID={`today-row-${row.employeeId}-open`}
                        >
                          {head}
                        </Pressable>
                      ) : (
                        <View
                          accessible
                          accessibilityRole="text"
                          accessibilityLabel={t('staffToday.openPerson', { name, line })}
                          testID={`today-row-${row.employeeId}-open`}
                        >
                          {head}
                        </View>
                      )}
                      {canMark && canMarkRow(row, locked) ? (
                        <ChoiceChips
                          choices={MARKS}
                          value={pickedMark(row)}
                          onChange={(status) => tap(row, status)}
                          label={t('staffToday.markFor', { name: row.name })}
                          layout="fill"
                          testID={`today-row-${row.employeeId}-mark`}
                        />
                      ) : null}
                    </View>
                  );
                })}
              </ListCard>
            )}
            <ComputerRows
              rows={[{ label: 'staffToday.computerMonth', path: '/dashboard/hr/attendance' }]}
              testID="today-computer"
            />

            <DateSheet
              visible={picking}
              title={t('staffToday.pickDay')}
              value={date}
              today={serverToday ?? todayIst()}
              max={serverToday ?? todayIst()}
              onDone={(d) => {
                setPicking(false);
                setRegister(null);
                setDay(d === serverToday ? null : d);
              }}
              onCancel={() => setPicking(false)}
              testID="today-date-sheet"
            />
            <ReasonSheet
              visible={needReason !== null}
              onCancel={() => setNeedReason(null)}
              onDone={(reason) => {
                const pending = needReason;
                setNeedReason(null);
                if (pending?.kind === 'row') void save(pending.row, pending.status, reason);
                else if (pending?.kind === 'all') void markAll(reason);
              }}
              testID="today-reason"
            />
            <BottomSheet
              visible={opened !== null}
              closeLabel={t('common.cancel')}
              onClose={() => setOpened(null)}
              title={opened?.name}
              testID="today-person"
            >
              {opened ? (
                <View style={{ gap: tokens.space.sm }}>
                  <AppText color="textSecondary">{rowLine(opened)}</AppText>
                  <ListCard>
                    {opened.source === 'MARK' ? (
                      <ListRow
                        icon="close"
                        label={t('staffToday.clearMark')}
                        line={t('staffToday.clearMarkLine')}
                        onPress={() => {
                          const row = opened;
                          setOpened(null);
                          tap(row, 'UNMARKED');
                        }}
                        testID="today-person-clear"
                      />
                    ) : null}
                    <ListRow
                      icon="calendar"
                      label={t('staffToday.recordLeave')}
                      onPress={() => {
                        const row = opened;
                        setOpened(null);
                        navigation.navigate('StaffRecordLeave', {
                          employeeId: row.employeeId,
                          date: row.date,
                        });
                      }}
                      last
                      testID="today-person-leave"
                    />
                  </ListCard>
                </View>
              ) : null}
            </BottomSheet>
          </View>
        );
      }}
    </StaffScreen>
  );
}
