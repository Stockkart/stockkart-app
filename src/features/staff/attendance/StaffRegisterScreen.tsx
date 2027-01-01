/**
 * Month register (the web's Attendance → Month register). The web draws people × days; a phone
 * cannot, so this is one row per person with the server's month totals (days present, half days,
 * leave, absent, not marked, late, hours), chips to narrow the list, and a tap through to that
 * person's month as a calendar. The main button shares the server's Excel file of the month.
 * More: mark every day nobody marked as Present (`POST /hr/attendance/mark-unmarked-present`,
 * insert-only, asks first; under the "Not marked" chip it is the main button), and work the
 * app-punch days out again by today's rules (`POST /hr/attendance/rederive`). A finalised month is
 * read only.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { useServices, useShop } from '../../../app/services';
import {
  BottomSheet,
  ChoiceChips,
  ConfirmSheet,
  EmptyState,
  ListCard,
  ListRow,
  moreAction,
  Notice,
  PrimaryButton,
  SkeletonList,
  type Choice,
} from '../../../components';
import { t, tn, type StringId } from '../../../i18n';
import { todayIst } from '../../../lib/today';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ShareProblem, useReportShare } from '../../reports/ReportParts';
import { ReasonSheet, type MarkReason } from '../ReasonSheet';
import { ActionFailed, LoadFailed, StaffScreen, useStaffGate } from '../staffKit';
import { MonthSwitcher } from './attendanceKit';
import {
  bulkNeedsReason,
  markUnmarkedBody,
  monthText,
  rederiveText,
  REGISTER_FILTERS,
  registerCounts,
  registerFileName,
  rowMatches,
  startMonth,
  totalsLines,
  type RegisterFilter,
} from './register';

const FILTER_TEXT: Record<RegisterFilter, StringId> = {
  ALL: 'staffAttReg.all',
  UNMARKED: 'staffAttReg.filterUnmarked',
  LATE: 'staffAttReg.filterLate',
  ABSENT: 'staffAttReg.filterAbsent',
  LEAVE: 'staffAttReg.filterLeave',
  HAND: 'staffAttReg.filterHand',
  APP: 'staffAttReg.filterApp',
};

type Asking = 'mark' | 'reason' | 'rederive' | null;

export function StaffRegisterScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffRegister'>>();
  const { tokens } = useTheme();
  const access = useStaffGate();
  const current = todayIst().slice(0, 7);
  const [month, setMonth] = useState(() => startMonth(route.params?.month, current));
  const [filter, setFilter] = useState<RegisterFilter>(route.params?.unmarked ? 'UNMARKED' : 'ALL');
  const [more, setMore] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState<'mark' | 'rederive' | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);
  const { share, sharing, problem } = useReportShare();

  const { state, refreshing, reload } = useLoad(
    () => client.attendanceMonth(month),
    [client, shop.shopId, month],
  );
  useFocusReload(reload);
  const register = state.data && state.data.period === month ? state.data : null;
  const rows = register?.rows ?? [];
  const counts = registerCounts(rows);
  const shown = rows.filter((row) => rowMatches(row, filter));
  const locked = register?.locked ?? false;
  const canMark = access.status === 'ready' && access.gate.can('MARK_ATTENDANCE') && !locked;
  const markBody = register ? markUnmarkedBody(register.dates, rows) : null;

  function changeMonth(next: string) {
    setFailure(null);
    setDoneLine(null);
    setMonth(next);
  }

  async function markAll(reason?: MarkReason) {
    if (busy || !markBody) return;
    setBusy('mark');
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
      setBusy(null);
    }
  }

  async function rederive() {
    if (busy) return;
    setBusy('rederive');
    setFailure(null);
    setDoneLine(null);
    try {
      setDoneLine(rederiveText(await client.rederiveAttendance(month)));
      reload();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  const chips: readonly Choice<RegisterFilter>[] = [
    { value: 'ALL', label: t(FILTER_TEXT.ALL, { count: counts.ALL }) },
    ...REGISTER_FILTERS.map((f) => ({ value: f, label: t(FILTER_TEXT[f], { count: counts[f] }) })),
  ];
  const markIsMain = filter === 'UNMARKED' && canMark && markBody !== null;

  return (
    <StaffScreen
      title={t('staffAttReg.title')}
      area="today"
      testID="register"
      refreshing={refreshing}
      onRefresh={reload}
      action={canMark ? moreAction(() => setMore(true), 'register-more') : undefined}
      footer={() =>
        markIsMain ? (
          <PrimaryButton
            label={t('staffAttReg.markRest')}
            icon="check"
            loading={busy === 'mark'}
            disabled={busy !== null}
            onPress={() => setAsking('mark')}
            testID="register-mark-all"
          />
        ) : rows.length > 0 ? (
          <PrimaryButton
            label={t('staffAttReg.share')}
            icon="share"
            loading={sharing}
            disabled={sharing}
            onPress={() =>
              void share(client.attendanceMonthFile(month), registerFileName(month), 'xlsx')
            }
            testID="register-share"
          />
        ) : null
      }
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          <MonthSwitcher
            month={month}
            current={current}
            onChange={changeMonth}
            testID="register-month"
          />
          {locked ? (
            <Notice
              tone="info"
              title={t('staffAttReg.locked', { month: monthText(month) })}
              testID="register-locked"
            />
          ) : null}
          {state.status === 'failed' ? (
            <LoadFailed error={state.error} onRetry={reload} testID="register-error" />
          ) : null}
          <ActionFailed error={failure} testID="register-action-error" />
          <ShareProblem problem={problem} testID="register-share-problem" />
          {busy === 'rederive' ? (
            <Notice tone="info" title={t('staffAttReg.working')} testID="register-working" />
          ) : null}
          {doneLine ? <Notice tone="success" title={doneLine} testID="register-done" /> : null}
          {rows.length > 0 ? (
            <ChoiceChips
              choices={chips}
              value={filter}
              onChange={setFilter}
              label={t('staffAttReg.title')}
              layout="scroll"
              testID="register-filter"
            />
          ) : null}
          {!register && state.status === 'loading' ? (
            <SkeletonList rows={5} testID="register-loading" />
          ) : register && shown.length === 0 ? (
            <EmptyState
              sentence={
                rows.length === 0
                  ? t('staffAttReg.nobody', { month: monthText(month) })
                  : t('staffToday.noneHere')
              }
              testID="register-none"
            />
          ) : register ? (
            <ListCard testID="register-rows">
              {shown.map((row, i) => {
                const lines = totalsLines(row.totals);
                return (
                  <ListRow
                    key={row.employeeId}
                    label={row.name || row.code}
                    line={lines.rest ? `${lines.days}\n${lines.rest}` : lines.days}
                    onPress={() =>
                      navigation.navigate('StaffPersonMonth', {
                        employeeId: row.employeeId,
                        month,
                      })
                    }
                    last={i === shown.length - 1}
                    testID={`register-row-${row.employeeId}`}
                  />
                );
              })}
            </ListCard>
          ) : null}

          <BottomSheet
            visible={more}
            closeLabel={t('common.cancel')}
            onClose={() => setMore(false)}
            title={t('common.moreActions')}
            testID="register-more-sheet"
          >
            <ListCard>
              {markBody ? (
                <ListRow
                  icon="check"
                  label={t('staffAttReg.markAll')}
                  line={t('staffAttReg.markAllLine')}
                  onPress={() => {
                    setMore(false);
                    setAsking('mark');
                  }}
                  testID="register-more-mark"
                />
              ) : null}
              <ListRow
                icon="refresh"
                label={t('staffAttReg.rederive')}
                line={t('staffAttReg.rederiveLine')}
                onPress={() => {
                  setMore(false);
                  setAsking('rederive');
                }}
                last
                testID="register-more-rederive"
              />
            </ListCard>
          </BottomSheet>
          <ConfirmSheet
            visible={asking === 'mark'}
            question={t('staffAttReg.markAllQuestion', { month: monthText(month) })}
            explanation={t('staffAttReg.markAllExplain')}
            confirmLabel={t('staffAttReg.markAllConfirm')}
            cancelLabel={t('common.cancel')}
            onConfirm={() => {
              if (register && bulkNeedsReason(register.dates, rows)) setAsking('reason');
              else {
                setAsking(null);
                void markAll();
              }
            }}
            onCancel={() => setAsking(null)}
            testID="register-mark-confirm"
          />
          <ReasonSheet
            visible={asking === 'reason'}
            onCancel={() => setAsking(null)}
            onDone={(reason) => {
              setAsking(null);
              void markAll(reason);
            }}
            testID="register-reason"
          />
          <ConfirmSheet
            visible={asking === 'rederive'}
            question={t('staffAttReg.rederiveQuestion', { month: monthText(month) })}
            explanation={t('staffAttReg.rederiveExplain')}
            confirmLabel={t('staffAttReg.rederiveConfirm')}
            cancelLabel={t('common.cancel')}
            onConfirm={() => {
              setAsking(null);
              void rederive();
            }}
            onCancel={() => setAsking(null)}
            testID="register-rederive-confirm"
          />
        </View>
      )}
    </StaffScreen>
  );
}
