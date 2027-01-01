/**
 * Holidays (the desktop's Holidays card): the year's list, one holiday added, changed or removed in
 * a sheet (a date already a holiday is refused by the server, word for word), and "Add a list":
 * the phone's stand-in for the desktop's Excel import. A list is typed or pasted one holiday per
 * line, shown back as rows (new, already a holiday, or a problem said in plain words), and the new
 * rows are added in one request; the server skips dates that are holidays already.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import type { Holiday } from '../../../api/contracts';
import { isNotReachable } from '../../../api/transport';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  Chip,
  ChoiceChips,
  DangerButton,
  DateSheet,
  dayLabel,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PickerField,
  PrimaryButton,
  SkeletonList,
  useFormErrors,
} from '../../../components';
import { t, tn } from '../../../i18n';
import { dotJoin } from '../../../lib/text';
import { todayIst } from '../../../lib/today';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ActionFailed, LoadFailed, StaffScreen } from '../staffKit';
import {
  holidaysToAdd,
  MAX_HOLIDAY_NAME,
  MAX_HOLIDAY_ROWS,
  parseHolidays,
  pasteCounts,
  type PastedHoliday,
} from './holidayPaste';
import { Hint } from './settingsKit';

type HolidayEdit = { holiday: Holiday | null; name: string; date: string } | null;

export function StaffHolidaysScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const today = todayIst();
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const holidays = useLoad(() => client.holidays(year), [client, shop.shopId, year]);
  const [edit, setEdit] = useState<HolidayEdit>(null);
  const [pickDate, setPickDate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<unknown>(null);
  const [nameError, setNameError] = useState<string | undefined>();
  const [done, setDone] = useState<string | null>(null);
  useFocusReload(holidays.reload);
  useEffect(() => setDone(null), [year]);

  function openSheet(next: NonNullable<HolidayEdit>) {
    setSheetError(null);
    setNameError(undefined);
    setDone(null);
    setEdit(next);
  }

  async function act(action: () => Promise<unknown>, message: string, savedDate?: string) {
    if (busy) return;
    setBusy(true);
    setSheetError(null);
    try {
      await action();
      setEdit(null);
      setDone(message);
      // Show the year the holiday is in, so it is on screen.
      const savedYear = savedDate ? Number(savedDate.slice(0, 4)) : year;
      if (savedYear !== year) setYear(savedYear);
      else holidays.reload();
    } catch (error) {
      setSheetError(error);
    } finally {
      setBusy(false);
    }
  }

  function saveHoliday() {
    if (!edit) return;
    const name = edit.name.trim();
    if (!name) {
      setNameError(t('staffSettings.holidayNameNeeded'));
      return;
    }
    const body = { date: edit.date, name };
    const h = edit.holiday;
    void act(
      () => (h ? client.updateHoliday(h.id, body) : client.addHoliday(body)),
      h ? t('staffSettings.holidayChanged') : t('staffSettings.holidayAdded'),
      edit.date,
    );
  }

  const years = [thisYear - 1, thisYear, thisYear + 1].map((y) => ({
    value: String(y),
    label: String(y),
  }));
  const rows = holidays.state.data;

  return (
    <StaffScreen
      title={t('staffSettings.holidays')}
      area="settings"
      testID="holidays"
      refreshing={holidays.refreshing}
      onRefresh={holidays.reload}
      footer={(gate) =>
        gate.can('MANAGE_SETTINGS') ? (
          <PrimaryButton
            label={t('staffSettings.addHoliday')}
            onPress={() =>
              openSheet({
                holiday: null,
                name: '',
                date: `${year}-01-01` < today && year === thisYear ? today : `${year}-01-01`,
              })
            }
            testID="holidays-add"
          />
        ) : null
      }
    >
      {(gate) => {
        const canEdit = gate.can('MANAGE_SETTINGS');
        return (
          <View style={{ gap: tokens.space.md }}>
            {done ? <Notice tone="success" title={done} testID="holidays-done" /> : null}
            <ChoiceChips
              choices={years}
              value={String(year)}
              onChange={(y) => setYear(Number(y))}
              label={t('staffHolidays.year')}
              layout="fill"
              testID="holidays-year"
            />
            <Hint>{t('staffHolidays.lead')}</Hint>
            {holidays.state.status === 'failed' ? (
              <LoadFailed
                error={holidays.state.error}
                onRetry={holidays.reload}
                testID="holidays-error"
              />
            ) : !rows ? (
              <SkeletonList rows={4} testID="holidays-loading" />
            ) : rows.length === 0 ? (
              <EmptyState
                icon="calendar"
                sentence={t('staffSettings.noHolidays')}
                testID="holidays-empty"
              />
            ) : (
              <ListCard testID="holidays-list">
                {rows.map((h, i) => (
                  <ListRow
                    key={h.id}
                    icon="calendar"
                    label={h.name}
                    line={dayLabel(h.date)}
                    onPress={
                      canEdit
                        ? () => openSheet({ holiday: h, name: h.name, date: h.date })
                        : undefined
                    }
                    last={i === rows.length - 1}
                    testID={`holiday-${h.id}`}
                  />
                ))}
              </ListCard>
            )}
            {canEdit ? (
              <ListCard>
                <ListRow
                  icon="sheet"
                  label={t('staffHolidays.addList')}
                  line={t('staffHolidays.addListLine')}
                  onPress={() => navigation.navigate('StaffHolidayPaste', { year })}
                  last
                  testID="holidays-add-list"
                />
              </ListCard>
            ) : null}

            <BottomSheet
              visible={edit !== null}
              closeLabel={t('common.cancel')}
              onClose={() => setEdit(null)}
              title={
                edit?.holiday ? t('staffSettings.changeHoliday') : t('staffSettings.addHoliday')
              }
              testID="holiday-sheet"
            >
              {edit ? (
                <View style={{ gap: tokens.space.sm }}>
                  <FormField
                    label={t('staffSettings.holidayName')}
                    value={edit.name}
                    onChangeText={(name) => {
                      setNameError(undefined);
                      setEdit((e) => (e ? { ...e, name } : e));
                    }}
                    maxLength={MAX_HOLIDAY_NAME}
                    error={nameError}
                    testID="holiday-sheet-name"
                  />
                  <PickerField
                    label={t('staffSettings.holidayDate')}
                    value={dayLabel(edit.date)}
                    placeholder={t('staffSettings.holidayDate')}
                    icon="calendar"
                    onPress={() => setPickDate(true)}
                    testID="holiday-sheet-date"
                  />
                  <ActionFailed error={sheetError} testID="holiday-sheet-error" />
                  <PrimaryButton
                    label={t('staffSettings.saveHoliday')}
                    onPress={saveHoliday}
                    loading={busy}
                    disabled={busy}
                    testID="holiday-sheet-save"
                  />
                  {edit.holiday ? (
                    <DangerButton
                      label={t('staffSettings.removeHoliday')}
                      question={t('staffSettings.removeQuestion', { name: edit.holiday.name })}
                      explanation={t('staffHolidays.removeExplanation')}
                      cancelLabel={t('common.cancel')}
                      onConfirm={() => {
                        const h = edit.holiday;
                        if (h)
                          void act(
                            () => client.deleteHoliday(h.id),
                            t('staffSettings.holidayRemoved'),
                          );
                      }}
                      disabled={busy}
                      testID="holiday-sheet-remove"
                    />
                  ) : null}
                </View>
              ) : null}
            </BottomSheet>
            <DateSheet
              visible={pickDate}
              title={t('staffSettings.holidayDate')}
              value={edit?.date ?? today}
              min="2000-01-01"
              max="2100-12-31"
              today={today}
              onDone={(date) => {
                setEdit((e) => (e ? { ...e, date } : e));
                setPickDate(false);
              }}
              onCancel={() => setPickDate(false)}
              testID="holiday-calendar"
            />
          </View>
        );
      }}
    </StaffScreen>
  );
}

const STATUS_CHIP: Record<
  PastedHoliday['status'],
  { label: Parameters<typeof t>[0]; tone: 'success' | 'neutral' | 'danger' }
> = {
  NEW: { label: 'staffHolidays.statusNew', tone: 'success' },
  EXISTS: { label: 'staffHolidays.statusExists', tone: 'neutral' },
  PROBLEM: { label: 'staffHolidays.statusProblem', tone: 'danger' },
};

export function StaffHolidayPasteScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffHolidayPaste'>>();
  const year = route.params.year;
  const { tokens } = useTheme();
  const form = useFormErrors<'list'>();
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [unsure, setUnsure] = useState(false);
  // The dates that are holidays already, so the preview can say "Already a holiday".
  const existing = useLoad(
    () =>
      Promise.all([year - 1, year, year + 1].map((y) => client.holidays(y))).then(
        (lists) => new Set(lists.flat().map((h) => h.date)),
      ),
    [client, shop.shopId, year],
  );
  const known = existing.state.data;
  const rows = useMemo(
    () => parseHolidays(pasted, year, known ?? new Set<string>()),
    [pasted, year, known],
  );
  const counts = pasteCounts(rows);
  const toAdd = holidaysToAdd(rows);

  async function add() {
    if (busy) return;
    if (rows.length === 0) {
      form.show({ list: t('staffHolidays.pasteEmpty') });
      return;
    }
    if (toAdd.length === 0) {
      form.show({ list: t('staffHolidays.pasteNothingNew') });
      return;
    }
    if (toAdd.length > MAX_HOLIDAY_ROWS) {
      form.show({ list: t('staffHolidays.pasteTooMany', { max: MAX_HOLIDAY_ROWS }) });
      return;
    }
    setBusy(true);
    setFailure(null);
    setUnsure(false);
    try {
      await client.addHolidays(toAdd);
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      // No answer at all: the list may have been saved (the server skips dates it already has,
      // so adding the same list again is safe).
      setUnsure(isNotReachable(error));
      setBusy(false);
    }
  }

  return (
    <StaffScreen
      title={t('staffHolidays.pasteTitle')}
      area="settings"
      testID="holiday-paste"
      scrollRef={form.scrollRef}
      footer={(gate) =>
        gate.can('MANAGE_SETTINGS') ? (
          <PrimaryButton
            label={
              toAdd.length > 0
                ? tn('staffHolidays.addCount', toAdd.length)
                : t('staffHolidays.addNone')
            }
            onPress={() => void add()}
            loading={busy}
            disabled={busy}
            testID="holiday-paste-add"
          />
        ) : null
      }
    >
      {(gate) =>
        !gate.can('MANAGE_SETTINGS') ? (
          <Notice
            tone="info"
            title={t('staffSettings.readOnly')}
            testID="holiday-paste-read-only"
          />
        ) : (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="holiday-paste-error" />
            {unsure ? (
              <Notice
                tone="info"
                title={t('staffHolidays.pasteRetrySafe')}
                testID="holiday-paste-unsure"
              />
            ) : null}
            <FormField
              label={t('staffHolidays.pasteLabel')}
              value={pasted}
              onChangeText={form.changing('list', setPasted)}
              placeholder={t('staffHolidays.pastePlaceholder')}
              helper={t('staffHolidays.pasteHelper', { year })}
              multiline
              autoCapitalize="words"
              autoCorrect={false}
              {...form.field('list')}
              testID="holiday-paste-list"
            />
            {rows.length > 0 ? (
              <>
                <AppText testID="holiday-paste-counts">
                  {dotJoin(
                    t('staffHolidays.countNew', { count: counts.NEW }),
                    counts.EXISTS > 0
                      ? t('staffHolidays.countExists', { count: counts.EXISTS })
                      : null,
                    counts.PROBLEM > 0 ? tn('staffHolidays.countProblem', counts.PROBLEM) : null,
                  )}
                </AppText>
                <ListCard testID="holiday-paste-rows">
                  {rows.map((r, i) => (
                    <ListRow
                      key={r.line}
                      label={r.status === 'PROBLEM' ? r.text : r.name}
                      line={r.status === 'PROBLEM' ? r.problem : dayLabel(r.date ?? '')}
                      lineTone={r.status === 'PROBLEM' ? 'danger' : 'secondary'}
                      trailing={
                        <Chip
                          label={t(STATUS_CHIP[r.status].label)}
                          tone={STATUS_CHIP[r.status].tone}
                        />
                      }
                      trailingBelow
                      last={i === rows.length - 1}
                      testID={`holiday-paste-row-${r.line}`}
                    />
                  ))}
                </ListCard>
              </>
            ) : (
              <Hint>{t('staffHolidays.pasteExamples')}</Hint>
            )}
          </View>
        )
      }
    </StaffScreen>
  );
}
