/**
 * One person's month (the web's employee page → Attendance tab): the month as a calendar, a mark
 * on every day (a tint, and always a letter: P, A, ½, L, H, W, ?; "!" for a late day), the
 * server's month summary above it and the key below. Tapping a day opens it (`StaffDay`). The
 * main button marks the days nobody marked as Present for this person only (asks first; a reason
 * when they use the Attendance app). More: Record leave, Leave left, Leave requests.
 * Linked from the month register and from the person screen.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { DayStatus } from '../../../api/contracts';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  ConfirmSheet,
  ListCard,
  ListRow,
  moreAction,
  Notice,
  PrimaryButton,
  SkeletonList,
} from '../../../components';
import { t, tn, type StringId } from '../../../i18n';
import { dotJoin } from '../../../lib/text';
import { todayIst } from '../../../lib/today';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme, type ColorToken } from '../../../theme';
import { ReasonSheet, type MarkReason } from '../ReasonSheet';
import { ActionFailed, LoadFailed, StaffScreen, useStaffGate } from '../staffKit';
import { MonthSwitcher } from './attendanceKit';
import {
  bulkNeedsReason,
  calendarWeeks,
  canOpenCell,
  cellMark,
  cellSpoken,
  LEGEND,
  markUnmarkedBody,
  monthStats,
  monthText,
  startMonth,
  statusMark,
  type DayMark,
  type MarkTone,
} from './register';

const WEEKDAY_HEADS: readonly StringId[] = [
  'weekday.mon',
  'weekday.tue',
  'weekday.wed',
  'weekday.thu',
  'weekday.fri',
  'weekday.sat',
  'weekday.sun',
];

/** A day's tint; the letter on it says the same thing. An unmarked day is an outline. */
const TONE_FILL: Record<MarkTone, ColorToken | null> = {
  present: 'successSoft',
  absent: 'dangerSoft',
  half: 'warningSoft',
  leave: 'brandSoft',
  holiday: 'bgSurface',
  weekOff: 'bgSurface',
  unmarked: 'bgElevated',
  blank: null,
};

const DAY_HEIGHT = 52;
const LEGEND_BOX = 28;
const PRESSED = 0.85;

/** The mark's letter, with "!" for a late day. */
function markLetter(mark: DayMark): string {
  return mark.late ? t('staffAttMark.late', { letter: mark.letter }) : mark.letter;
}

function MarkBox({ mark, size }: { mark: DayMark; size: number }) {
  const { tokens } = useTheme();
  const fill = TONE_FILL[mark.tone];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: tokens.radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: fill ? tokens.color[fill] : undefined,
        ...(mark.tone === 'unmarked'
          ? { borderWidth: 1, borderColor: tokens.color.borderStrong }
          : {}),
      }}
    >
      <AppText variant="secondary" color="textPrimary">
        {mark.letter}
      </AppText>
    </View>
  );
}

type Asking = 'mark' | 'reason' | null;

export function StaffPersonMonthScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonMonth'>>();
  const { employeeId } = route.params;
  const { tokens } = useTheme();
  const access = useStaffGate();
  const current = todayIst().slice(0, 7);
  const [month, setMonth] = useState(() => startMonth(route.params.month, current));
  const [more, setMore] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);

  const { state, refreshing, reload } = useLoad(
    () => client.attendanceMonth(month, employeeId),
    [client, shop.shopId, month, employeeId],
  );
  useFocusReload(reload);
  const register = state.data && state.data.period === month ? state.data : null;
  const row = register?.rows.find((r) => r.employeeId === employeeId) ?? null;
  // The name stays on screen while another month loads, and in a month they did not work.
  const known = state.data?.rows.find((r) => r.employeeId === employeeId) ?? null;
  const locked = register?.locked ?? false;
  const mayMark = access.status === 'ready' && access.gate.can('MARK_ATTENDANCE');
  const markBody = register && row && !locked ? markUnmarkedBody(register.dates, [row]) : null;

  async function markAll(reason?: MarkReason) {
    if (busy || !markBody) return;
    setBusy(true);
    setFailure(null);
    setDoneLine(null);
    try {
      const answer = await client.markUnmarkedPresent({
        ...markBody,
        reason: reason?.reason ?? null,
        reasonText: reason?.reasonText ?? null,
      });
      setDoneLine(tn('staffAttReg.marked', answer.marked));
      reload();
    } catch (error) {
      setFailure(error);
      reload();
    } finally {
      setBusy(false);
    }
  }

  const weeks = register && row ? calendarWeeks(month, register.dates, row.cells) : [];
  const stats = row ? monthStats(row.totals) : [];

  return (
    <StaffScreen
      title={t('staffAttMonth.title')}
      area="today"
      testID="person-month"
      refreshing={refreshing}
      onRefresh={reload}
      action={moreAction(() => setMore(true), 'person-month-more')}
      footer={() =>
        mayMark && markBody ? (
          <PrimaryButton
            label={t('staffAttReg.markRest')}
            icon="check"
            loading={busy}
            disabled={busy}
            onPress={() => setAsking('mark')}
            testID="person-month-mark-all"
          />
        ) : null
      }
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          {known ? (
            <View>
              <AppText variant="heading" testID="person-month-name">
                {known.name || known.code}
              </AppText>
              <AppText variant="secondary" color="textSecondary">
                {known.code}
              </AppText>
            </View>
          ) : null}
          <MonthSwitcher
            month={month}
            current={current}
            onChange={(next) => {
              setFailure(null);
              setDoneLine(null);
              setMonth(next);
            }}
            testID="person-month-month"
          />
          {locked ? (
            <Notice
              tone="info"
              title={t('staffAttReg.locked', { month: monthText(month) })}
              testID="person-month-locked"
            />
          ) : null}
          {state.status === 'failed' ? (
            <LoadFailed error={state.error} onRetry={reload} testID="person-month-error" />
          ) : null}
          <ActionFailed error={failure} testID="person-month-action-error" />
          {doneLine ? <Notice tone="success" title={doneLine} testID="person-month-done" /> : null}
          {!register && state.status === 'loading' ? (
            <SkeletonList rows={5} testID="person-month-loading" />
          ) : register && !row ? (
            <Notice
              tone="info"
              title={t('staffAttMonth.notHere', { month: monthText(month) })}
              testID="person-month-not-here"
            />
          ) : register && row ? (
            <>
              <Card testID="person-month-stats">
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: tokens.space.md }}>
                  {stats.map((stat) => (
                    <View
                      key={stat.key}
                      style={{ flexBasis: '33.33%', flexGrow: 0, paddingRight: tokens.space.xs }}
                      testID={`person-month-stat-${stat.key}`}
                    >
                      <AppText variant="heading">{stat.value}</AppText>
                      <AppText variant="secondary" color="textSecondary">
                        {stat.label}
                      </AppText>
                    </View>
                  ))}
                </View>
              </Card>
              <Card testID="person-month-calendar">
                <View style={{ gap: tokens.space.xs }}>
                  <View style={{ flexDirection: 'row', gap: tokens.space.xs }}>
                    {WEEKDAY_HEADS.map((id) => (
                      <View key={id} style={{ flex: 1, alignItems: 'center' }}>
                        <AppText variant="secondary" color="textSecondary">
                          {t(id)}
                        </AppText>
                      </View>
                    ))}
                  </View>
                  {weeks.map((week, w) => (
                    <View key={w} style={{ flexDirection: 'row', gap: tokens.space.xs }}>
                      {week.map((day, d) => {
                        if (!day || !day.cell) {
                          return <View key={d} style={{ flex: 1, minHeight: DAY_HEIGHT }} />;
                        }
                        const { cell, date } = day;
                        const mark = cellMark(cell);
                        const fill = TONE_FILL[mark.tone];
                        const inside = (
                          <>
                            <AppText variant="secondary" color="textPrimary">
                              {day.day}
                            </AppText>
                            <AppText color="textPrimary">{markLetter(mark)}</AppText>
                          </>
                        );
                        const box = {
                          flex: 1,
                          minHeight: DAY_HEIGHT,
                          borderRadius: tokens.radius.md,
                          alignItems: 'center' as const,
                          justifyContent: 'center' as const,
                          backgroundColor: fill ? tokens.color[fill] : undefined,
                          ...(mark.tone === 'unmarked'
                            ? { borderWidth: 1, borderColor: tokens.color.borderStrong }
                            : {}),
                        };
                        return canOpenCell(cell) ? (
                          <Pressable
                            key={d}
                            accessibilityRole="button"
                            accessibilityLabel={cellSpoken(date, cell)}
                            onPress={() => navigation.navigate('StaffDay', { employeeId, date })}
                            style={({ pressed }) => ({ ...box, opacity: pressed ? PRESSED : 1 })}
                            testID={`person-month-day-${date}`}
                          >
                            {inside}
                          </Pressable>
                        ) : (
                          <View
                            key={d}
                            accessible
                            accessibilityRole="text"
                            accessibilityLabel={cellSpoken(date, cell)}
                            style={box}
                            testID={`person-month-day-${date}`}
                          >
                            {inside}
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </Card>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  columnGap: tokens.space.md,
                  rowGap: tokens.space.sm,
                }}
                testID="person-month-legend"
              >
                {LEGEND.map((status: DayStatus) => {
                  const mark = statusMark(status);
                  return (
                    <View
                      key={status}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs }}
                    >
                      <MarkBox mark={mark} size={LEGEND_BOX} />
                      <AppText variant="secondary" color="textSecondary">
                        {mark.word}
                      </AppText>
                    </View>
                  );
                })}
                <AppText variant="secondary" color="textSecondary">
                  {dotJoin(t('staffAttMonth.legendLate'), t('staffAttMonth.legendHalfLeave'))}
                </AppText>
              </View>
              <AppText variant="secondary" color="textSecondary">
                {t('staffAttMonth.tapDay')}
              </AppText>
            </>
          ) : null}

          <BottomSheet
            visible={more}
            closeLabel={t('common.cancel')}
            onClose={() => setMore(false)}
            title={t('common.moreActions')}
            testID="person-month-more-sheet"
          >
            <ListCard>
              {mayMark ? (
                <ListRow
                  icon="calendar"
                  label={t('staffRequests.recordLeave')}
                  onPress={() => {
                    setMore(false);
                    navigation.navigate('StaffRecordLeave', { employeeId });
                  }}
                  testID="person-month-more-leave"
                />
              ) : null}
              <ListRow
                icon="timer"
                label={t('staffAttBalances.title')}
                onPress={() => {
                  setMore(false);
                  navigation.navigate('StaffLeaveBalances', { employeeId });
                }}
                testID="person-month-more-balances"
              />
              <ListRow
                icon="history"
                label={t('staffAttLeave.title')}
                onPress={() => {
                  setMore(false);
                  navigation.navigate('StaffLeave', { employeeId });
                }}
                last
                testID="person-month-more-requests"
              />
            </ListCard>
          </BottomSheet>
          <ConfirmSheet
            visible={asking === 'mark'}
            question={t('staffAttReg.markAllQuestion', { month: monthText(month) })}
            explanation={t('staffAttMonth.markAllExplain')}
            confirmLabel={t('staffAttReg.markAllConfirm')}
            cancelLabel={t('common.cancel')}
            onConfirm={() => {
              if (register && row && bulkNeedsReason(register.dates, [row])) setAsking('reason');
              else {
                setAsking(null);
                void markAll();
              }
            }}
            onCancel={() => setAsking(null)}
            testID="person-month-mark-confirm"
          />
          <ReasonSheet
            visible={asking === 'reason'}
            onCancel={() => setAsking(null)}
            onDone={(reason) => {
              setAsking(null);
              void markAll(reason);
            }}
            testID="person-month-reason"
          />
        </View>
      )}
    </StaffScreen>
  );
}
