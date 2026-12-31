/**
 * New reminder or edit one: what it is about (the note, first, and needed unless the reminder
 * watches a product), the day (calendar) and time (half-hour list), and an optional end. Times are the phone's own, read and written in its time zone. A new reminder is always
 * CUSTOM (`POST /reminders`); an edit is `PUT /reminders/{id}` with the status (see
 * `updateReminderBody`). The server cannot remove an end date once set, so editing keeps it.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../app/services';
import {
  AppText,
  DateSheet,
  FieldRow,
  FormField,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  Screen,
  TextButton,
  useFormErrors,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  createReminderBody,
  dayLabelShort,
  localDay,
  NOTES_MAX,
  reminderFormErrors,
  reminderFormOf,
  timeChoices,
  timeLabel,
  updateReminderBody,
  type ReminderForm,
} from './reminderView';

type Sheet = 'day' | 'time' | 'endDay' | 'endTime' | null;

export function ReminderFormScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'ReminderForm'>>();
  const { tokens } = useTheme();
  const original = route.params?.reminder ?? null;
  const [form, setForm] = useState<ReminderForm>(() => reminderFormOf(original));
  const errors = useFormErrors<'day' | 'endDay' | 'notes'>();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const set = (patch: Partial<ReminderForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    if ('notes' in patch) errors.clear('notes');
    if ('day' in patch) errors.clear('day');
    // Any change to the day, time or end can put the end after the start again.
    if (Object.keys(patch).some((key) => key !== 'notes')) errors.clear('endDay');
  };
  // A reminder for a product is titled by the product; any other is only its note.
  const needsNote = !original?.inventory?.name?.trim();
  const today = localDay(new Date());
  // An end date the server already has cannot be taken off again.
  const endLocked = Boolean(original?.endDate);
  const failureText = failure ? errorText(failure) : null;

  async function save() {
    if (saving) return;
    if (!errors.show(reminderFormErrors(form, { needsNote }))) return;
    setSaving(true);
    setFailure(null);
    try {
      if (original) await client.updateReminder(original.id, updateReminderBody(original, form));
      else await client.createReminder(createReminderBody(form));
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      setSaving(false);
    }
  }

  const timeSheet = sheet === 'time' || sheet === 'endTime';
  const daySheet = sheet === 'day' || sheet === 'endDay';

  return (
    <Screen
      title={original ? t('reminders.editTitle') : t('reminders.newTitle')}
      onBack={() => navigation.goBack()}
      backTestID="reminder-form-back"
      scroll
      scrollRef={errors.scrollRef}
      testID="reminder-form"
      footer={
        <PrimaryButton
          label={t('reminders.save')}
          onPress={() => void save()}
          loading={saving}
          testID="reminder-form-save"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="reminder-form-error"
          />
        ) : null}
        <FormField
          label={needsNote ? t('reminders.about') : t('reminders.notesOptional')}
          value={form.notes}
          onChangeText={(v) => set({ notes: v })}
          maxLength={NOTES_MAX}
          helper={needsNote ? t('reminders.aboutHelper') : undefined}
          {...errors.field('notes')}
          testID="reminder-form-notes"
        />
        <FieldRow shares={[1.3, 1]}>
          <PickerField
            label={t('reminders.day')}
            value={form.day ? dayLabelShort(form.day) : ''}
            placeholder={t('reminders.pickDay')}
            icon="calendar"
            {...errors.field('day')}
            onPress={() => setSheet('day')}
            testID="reminder-form-day"
          />
          <PickerField
            label={t('reminders.time')}
            value={timeLabel(form.time)}
            placeholder={t('reminders.pickTime')}
            onPress={() => setSheet('time')}
            testID="reminder-form-time"
          />
        </FieldRow>
        {form.hasEnd ? (
          <FieldRow shares={[1.3, 1]}>
            <PickerField
              label={t('reminders.endDay')}
              value={dayLabelShort(form.endDay)}
              placeholder={t('reminders.pickDay')}
              icon="calendar"
              {...errors.field('endDay')}
              onPress={() => setSheet('endDay')}
              testID="reminder-form-end-day"
            />
            <PickerField
              label={t('reminders.endTime')}
              value={timeLabel(form.endTime)}
              placeholder={t('reminders.pickTime')}
              onPress={() => setSheet('endTime')}
              testID="reminder-form-end-time"
            />
          </FieldRow>
        ) : null}
        {endLocked ? null : (
          <TextButton
            label={form.hasEnd ? t('reminders.noEnd') : t('reminders.addEnd')}
            icon={form.hasEnd ? 'minus' : 'plus'}
            onPress={() =>
              set(form.hasEnd ? { hasEnd: false } : { hasEnd: true, endDay: form.day || today })
            }
            link
            testID="reminder-form-end"
          />
        )}
        <AppText variant="secondary" color="textSecondary">
          {t('reminders.ringsOnComputer')}
        </AppText>
      </View>
      <DateSheet
        visible={daySheet}
        title={sheet === 'endDay' ? t('reminders.endDay') : t('reminders.day')}
        value={sheet === 'endDay' ? form.endDay : form.day}
        min={original ? undefined : today}
        today={today}
        onDone={(day) => {
          if (sheet === 'endDay') set({ endDay: day });
          else set({ day, ...(form.hasEnd && form.endDay < day ? { endDay: day } : {}) });
          setSheet(null);
        }}
        onCancel={() => setSheet(null)}
        testID="reminder-form-day-sheet"
      />
      <OptionSheet
        visible={timeSheet}
        title={sheet === 'endTime' ? t('reminders.endTime') : t('reminders.time')}
        options={timeChoices(sheet === 'endTime' ? form.endTime : form.time).map((value) => ({
          value,
          label: timeLabel(value),
        }))}
        value={sheet === 'endTime' ? form.endTime : form.time}
        onPick={(value) => {
          if (sheet === 'endTime') set({ endTime: value });
          else set({ time: value });
          setSheet(null);
        }}
        onCancel={() => setSheet(null)}
        testID="reminder-form-time-sheet"
      />
    </Screen>
  );
}
