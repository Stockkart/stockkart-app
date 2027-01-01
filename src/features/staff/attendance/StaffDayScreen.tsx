/**
 * One person's day (the web's daily row with its times and note, and the month register's day
 * drawer): the mark, the check-in → check-out sessions (add, change, remove; the server's rules,
 * `dayEdit.ts`), a note, then what the server knows about the day: worked time, the app's punches
 * under a hand mark, away stretches, every punch with its distance and flags, and who changed the
 * day. Save sends the one row (`PUT /hr/attendance/days`, absolute); a person who uses the
 * Attendance app needs a reason first. More: Clear the mark (asks first), Record leave, This
 * month. A finalised month, a full-day leave and a login without MARK_ATTENDANCE read only.
 * Opened from Today's person sheet and from a day of the month calendar.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { AttendanceRow, SaveDayStatus } from '../../../api/contracts';
import type { AttendanceRowMore } from '../../../api/staffAttendanceCalls';
import { isServerRefusal } from '../../../api/transport';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  ChoiceChips,
  Collapsible,
  ConfirmSheet,
  FormField,
  ListCard,
  ListRow,
  moreAction,
  Notice,
  PrimaryButton,
  SkeletonList,
  type Choice,
} from '../../../components';
import { t, tn } from '../../../i18n';
import { dotJoin } from '../../../lib/text';
import { todayIst } from '../../../lib/today';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ReasonSheet, type MarkReason } from '../ReasonSheet';
import { ActionFailed, LoadFailed, StaffScreen, useStaffGate } from '../staffKit';
import { dayFlags } from '../today';
import { FlagChips, SessionsEditor } from './attendanceKit';
import {
  awayLines,
  canEditDay,
  dayHeadline,
  draftChanged,
  draftOf,
  historyLines,
  isFullDayLeave,
  MAX_NOTE,
  punchLines,
  saveBody,
  sessionsLine,
  sessionsProblem,
  storedSessions,
  takesTimes,
  toSaveStatus,
  workedLine,
  type DayDraft,
  type SessionProblem,
} from './dayEdit';
import { weekdayDayText } from './register';

type Mark = 'PRESENT' | 'ABSENT' | 'HALF_DAY';

const MARKS: readonly Choice<Mark>[] = [
  { value: 'PRESENT', label: t('staffToday.present') },
  { value: 'ABSENT', label: t('staffToday.absent') },
  { value: 'HALF_DAY', label: t('staffToday.halfDay') },
];

function pickedMark(draft: DayDraft): Mark | null {
  return draft.status === 'PRESENT' || draft.status === 'ABSENT' || draft.status === 'HALF_DAY'
    ? draft.status
    : null;
}

type Pending = { kind: 'save' } | { kind: 'clear' } | null;

export function StaffDayScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffDay'>>();
  const { employeeId, date } = route.params;
  const { tokens } = useTheme();
  const access = useStaffGate();
  const mayMark = access.status === 'ready' && access.gate.can('MARK_ATTENDANCE');

  const { state, refreshing, reload } = useLoad(async () => {
    // The punches and the history are extras: the day still shows when one of them fails.
    const [register, punches, history] = await Promise.all([
      client.attendanceDaily(date),
      client.attendancePunches(employeeId, date).catch(() => null),
      mayMark ? client.attendanceHistory(employeeId, date).catch(() => null) : null,
    ]);
    return { register, punches, history };
  }, [client, shop.shopId, employeeId, date, mayMark]);
  useFocusReload(reload);

  /** The server's answer to the last save, shown until the next read replaces it. */
  const [saved, setSaved] = useState<AttendanceRow | null>(null);
  useEffect(() => setSaved(null), [state.data]);
  const loaded = state.data?.register.rows.find((r) => r.employeeId === employeeId) ?? null;
  const row: AttendanceRowMore | null = saved ?? loaded;
  const dayLocked = state.data?.register.locked ?? false;

  const [draft, setDraft] = useState<DayDraft | null>(null);
  const [base, setBase] = useState<AttendanceRow | null>(null);
  useEffect(() => {
    // A fresh read replaces the draft only while nothing was typed over the last one.
    if (row && row !== base && (!draft || !base || !draftChanged(base, draft))) {
      setBase(row);
      setDraft(draftOf(row));
    }
  }, [row, base, draft]);

  const [problem, setProblem] = useState<SessionProblem | null>(null);
  const [markNeeded, setMarkNeeded] = useState(false);
  const [nothing, setNothing] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);

  const editable = !!row && !!draft && mayMark && canEditDay(row, dayLocked) && date <= todayIst();
  const dirty = !!row && !!draft && !!base && draftChanged(base, draft);

  function change(next: DayDraft) {
    setDraft(next);
    setProblem(null);
    setMarkNeeded(false);
    setNothing(false);
    setDoneLine(null);
  }

  async function send(status: SaveDayStatus, reason?: MarkReason) {
    if (busy || !row || !draft) return;
    setBusy(true);
    setFailure(null);
    setDoneLine(null);
    try {
      const answer = await client.saveAttendance([saveBody(row, draft, status, reason ?? null)]);
      const fresh = answer.find((r) => r.employeeId === employeeId) ?? null;
      if (fresh) {
        setSaved(fresh);
        setBase(fresh);
        setDraft(draftOf(fresh));
      }
      setDoneLine(status === 'UNMARKED' ? t('staffAttDay.cleared') : t('staffAttDay.saved'));
      reload();
    } catch (error) {
      setFailure(error);
      // "A reason is required…" when the app pairing changed since the read: read the day again.
      if (isServerRefusal(error) && error.status === 400) reload();
    } finally {
      setBusy(false);
    }
  }

  /** The main button: says what is missing, asks for a reason when the server will, then saves. */
  function press() {
    if (busy || !row || !draft) return;
    if (!dirty) {
      setNothing(true);
      return;
    }
    const status = toSaveStatus(draft.status);
    if (!status || status === 'UNMARKED') {
      setMarkNeeded(true);
      return;
    }
    const wrong = takesTimes(draft.status)
      ? sessionsProblem(draft.sessions, {
          nextMorningBefore: row.nextMorningBefore,
          outOnly: true,
        })
      : null;
    if (wrong) {
      setProblem(wrong);
      return;
    }
    if (row.markReasonRequired) setPending({ kind: 'save' });
    else void send(status);
  }

  function clear() {
    setConfirmClear(false);
    if (!row) return;
    if (row.markReasonRequired) setPending({ kind: 'clear' });
    else void send('UNMARKED');
  }

  const punches = state.data?.punches ?? [];
  const history = state.data?.history ?? null;
  const historyRows = history ? historyLines(history) : [];
  const appPunches =
    row && row.source === 'MARK' ? sessionsLine(row.punchSessions, row.nextMorningBefore) : '';
  const away = row ? awayLines(row) : [];
  const worked = row ? workedLine(row) : null;
  const facts = [
    !dirty ? worked : null,
    appPunches ? t('staffAttDay.appPunches', { times: appPunches }) : null,
    ...away,
  ].filter((line): line is string => !!line);

  return (
    <StaffScreen
      title={t('staffAttDay.title')}
      area="today"
      testID="day"
      refreshing={refreshing}
      onRefresh={reload}
      action={row ? moreAction(() => setMore(true), 'day-more') : undefined}
      footer={() =>
        editable ? (
          <PrimaryButton
            label={t('staffAttDay.save')}
            loading={busy}
            disabled={busy}
            onPress={press}
            testID="day-save"
          />
        ) : null
      }
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          {state.status === 'failed' ? (
            <LoadFailed error={state.error} onRetry={reload} testID="day-error" />
          ) : null}
          {!state.data && state.status === 'loading' ? (
            <SkeletonList rows={4} testID="day-loading" />
          ) : state.data && !row ? (
            <Notice
              tone="info"
              title={t('staffAttDay.notHere', { day: weekdayDayText(date) })}
              testID="day-not-here"
            />
          ) : row && draft ? (
            <>
              <View style={{ gap: tokens.space.xs }}>
                <AppText variant="heading" testID="day-name">
                  {row.name || row.code}
                </AppText>
                <AppText color="textSecondary" testID="day-headline">
                  {dotJoin(weekdayDayText(date), dayHeadline(row))}
                </AppText>
              </View>
              <FlagChips flags={dayFlags(row)} testID="day-flags" />
              {dayLocked || row.locked ? (
                <Notice tone="info" title={t('staffToday.locked')} testID="day-locked" />
              ) : isFullDayLeave(row) ? (
                <Notice
                  tone="info"
                  title={t('staffAttDay.onLeave')}
                  action={{
                    label: t('staffAttDay.seeLeave'),
                    onPress: () => navigation.navigate('StaffLeave', { employeeId }),
                  }}
                  testID="day-on-leave"
                />
              ) : null}
              <ActionFailed error={failure} testID="day-save-error" />
              {doneLine ? <Notice tone="success" title={doneLine} testID="day-done" /> : null}
              {nothing ? (
                <Notice tone="info" title={t('staffAttDay.nothingChanged')} testID="day-nothing" />
              ) : null}

              {editable ? (
                <Card testID="day-editor">
                  <View style={{ gap: tokens.space.md }}>
                    <View style={{ gap: tokens.space.xs }}>
                      <ChoiceChips
                        choices={MARKS}
                        value={pickedMark(draft)}
                        onChange={(status) => change({ ...draft, status })}
                        label={t('staffToday.markFor', { name: row.name })}
                        layout="fill"
                        testID="day-mark"
                      />
                      {markNeeded ? (
                        <AppText
                          variant="secondary"
                          color="danger"
                          accessibilityLiveRegion="polite"
                          testID="day-mark-error"
                        >
                          {t('staffAttDay.markNeeded')}
                        </AppText>
                      ) : null}
                    </View>
                    {takesTimes(draft.status) ? (
                      <SessionsEditor
                        sessions={draft.sessions}
                        onChange={(sessions) => change({ ...draft, sessions })}
                        problem={problem}
                        nextMorningBefore={row.nextMorningBefore}
                        testID="day-sessions"
                      />
                    ) : null}
                    <FormField
                      label={t('staffAttDay.note')}
                      value={draft.note}
                      onChangeText={(note) => change({ ...draft, note })}
                      maxLength={MAX_NOTE}
                      helper={t('staff.charsLeft', { left: MAX_NOTE - draft.note.length })}
                      testID="day-note"
                    />
                  </View>
                </Card>
              ) : storedSessions(row).length > 0 || row.note ? (
                <Card testID="day-read">
                  {storedSessions(row).length > 0 ? (
                    <AppText>{sessionsLine(storedSessions(row), row.nextMorningBefore)}</AppText>
                  ) : null}
                  {row.note ? (
                    <AppText color="textSecondary">
                      {t('staffAttDay.noteRead', { note: row.note })}
                    </AppText>
                  ) : null}
                </Card>
              ) : null}

              {facts.length > 0 ? (
                <View style={{ gap: tokens.space.xs }} testID="day-facts">
                  {facts.map((line) => (
                    <AppText key={line} color="textSecondary">
                      {line}
                    </AppText>
                  ))}
                </View>
              ) : null}

              {punches.length > 0 ? (
                <Collapsible
                  title={t('staffAttDay.punches')}
                  summary={tn('staffAttDay.punchCount', punches.length)}
                  testID="day-punches"
                >
                  <ListCard>
                    {punches.map((punch, i) => {
                      const lines = punchLines(punch);
                      return (
                        <ListRow
                          key={punch.id || i}
                          label={lines.label}
                          line={lines.line || undefined}
                          last={i === punches.length - 1}
                          testID={`day-punch-${i}`}
                        />
                      );
                    })}
                  </ListCard>
                </Collapsible>
              ) : null}
              {history ? (
                <Collapsible
                  title={t('staffAttDay.history')}
                  summary={
                    historyRows.length > 0
                      ? tn('staffAttDay.historyCount', historyRows.length)
                      : t('staffAttDay.historyNone')
                  }
                  testID="day-history"
                >
                  {history.shiftName ? (
                    <AppText color="textSecondary">
                      {t('staffAttDay.shift', { shift: history.shiftName })}
                    </AppText>
                  ) : null}
                  {historyRows.length > 0 ? (
                    <ListCard>
                      {historyRows.map((entry, i) => (
                        <ListRow
                          key={i}
                          label={entry.label}
                          line={entry.line}
                          last={i === historyRows.length - 1}
                          testID={`day-history-${i}`}
                        />
                      ))}
                    </ListCard>
                  ) : (
                    <AppText color="textSecondary">{t('staffAttDay.historyNobody')}</AppText>
                  )}
                </Collapsible>
              ) : null}
            </>
          ) : null}

          <BottomSheet
            visible={more}
            closeLabel={t('common.cancel')}
            onClose={() => setMore(false)}
            title={t('common.moreActions')}
            testID="day-more-sheet"
          >
            <ListCard>
              {editable && row?.source === 'MARK' ? (
                <ListRow
                  icon="close"
                  label={t('staffToday.clearMark')}
                  line={t('staffToday.clearMarkLine')}
                  onPress={() => {
                    setMore(false);
                    setConfirmClear(true);
                  }}
                  testID="day-more-clear"
                />
              ) : null}
              {mayMark ? (
                <ListRow
                  icon="calendar"
                  label={t('staffToday.recordLeave')}
                  onPress={() => {
                    setMore(false);
                    navigation.navigate('StaffRecordLeave', { employeeId, date });
                  }}
                  testID="day-more-leave"
                />
              ) : null}
              <ListRow
                icon="sheet"
                label={t('staffAttDay.thisMonth')}
                onPress={() => {
                  setMore(false);
                  navigation.navigate('StaffPersonMonth', { employeeId, month: date.slice(0, 7) });
                }}
                last
                testID="day-more-month"
              />
            </ListCard>
          </BottomSheet>
          <ConfirmSheet
            visible={confirmClear}
            question={t('staffAttDay.clearQuestion')}
            explanation={t('staffToday.clearMarkLine')}
            confirmLabel={t('staffToday.clearMark')}
            cancelLabel={t('common.cancel')}
            onConfirm={clear}
            onCancel={() => setConfirmClear(false)}
            testID="day-clear-confirm"
          />
          <ReasonSheet
            visible={pending !== null}
            onCancel={() => setPending(null)}
            onDone={(reason) => {
              const what = pending;
              setPending(null);
              const status = draft ? toSaveStatus(draft.status) : null;
              if (what?.kind === 'clear') void send('UNMARKED', reason);
              else if (what?.kind === 'save' && status) void send(status, reason);
            }}
            testID="day-reason"
          />
        </View>
      )}
    </StaffScreen>
  );
}
