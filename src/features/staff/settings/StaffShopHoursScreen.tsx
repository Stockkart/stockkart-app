/**
 * Shop days and hours (the desktop's "Shop days and hours" card): weekly off days, opening and
 * closing time, the late mark, the half-day rule and the break (start + length + buffer). A change
 * of the weekly off days asks which month it starts in, because earlier months keep the old days.
 * Saved as one partial settings change; the weekly off and the break are sent only when changed.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AppText, ChoiceChips, FieldRow, FormField, useFormErrors } from '../../../components';
import { t } from '../../../i18n';
import { todayIst } from '../../../lib/today';
import { useTheme } from '../../../theme';
import { periodLabel } from '../payroll';
import { TimeField } from '../TimeField';
import {
  DAYS,
  dayName,
  hoursDraftOf,
  hoursPatch,
  hoursProblems,
  MAX_BREAK_BUFFER_MINUTES,
  MAX_BREAK_MINUTES,
  MIN_BREAK_MINUTES,
  nextMonth,
  toggleDay,
  weeklyOffChanged,
  type HoursDraft,
  type HoursField,
} from './settingsRules';
import {
  Hint,
  ProblemText,
  SettingsForm,
  SwitchCard,
  SwitchRow,
  ToggleChips,
  useSaveAndBack,
  useSettingsDoc,
} from './settingsKit';

export function StaffShopHoursScreen() {
  const settings = useSettingsDoc();
  const saveAndBack = useSaveAndBack(settings);
  const form = useFormErrors<HoursField>();
  const { tokens } = useTheme();
  const thisMonth = todayIst().slice(0, 7);
  const [draft, setDraft] = useState<HoursDraft | null>(null);
  const { doc } = settings;

  useEffect(() => {
    if (doc) setDraft(hoursDraftOf(doc, thisMonth));
  }, [doc, thisMonth]);

  const set =
    <K extends keyof HoursDraft>(key: K) =>
    (value: HoursDraft[K]) =>
      setDraft((d) => (d ? { ...d, [key]: value } : d));

  function save() {
    if (!doc || !draft) return;
    if (!form.show(hoursProblems(draft))) return;
    saveAndBack(hoursPatch(draft, doc));
  }

  return (
    <SettingsForm
      title={t('staffHours.title')}
      testID="shop-hours"
      settings={settings}
      saveLabel={t('staffHours.save')}
      onSave={save}
      ready={draft !== null}
      scrollRef={form.scrollRef}
    >
      {(stored, canEdit) =>
        draft ? (
          <>
            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading">{t('staffHours.weeklyOff')}</AppText>
              <ToggleChips
                choices={DAYS.map((day) => ({
                  value: day,
                  label: dayName(day).slice(0, 3),
                  accessibilityLabel: dayName(day),
                }))}
                values={draft.weeklyOff}
                onToggle={(day) => {
                  form.clear('weeklyOff');
                  set('weeklyOff')(toggleDay(draft.weeklyOff, day));
                }}
                label={t('staffHours.weeklyOff')}
                disabled={!canEdit}
                testID="shop-hours-off"
              />
              <ProblemText
                message={form.errors.weeklyOff}
                anchorRef={form.anchor('weeklyOff')}
                testID="shop-hours-off-error"
              />
              {weeklyOffChanged(draft, stored) ? (
                <>
                  <AppText>{t('staffHours.offFrom')}</AppText>
                  <ChoiceChips
                    choices={[thisMonth, nextMonth(thisMonth)].map((month) => ({
                      value: month,
                      label: periodLabel(month),
                    }))}
                    value={draft.weeklyOffFrom}
                    onChange={set('weeklyOffFrom')}
                    label={t('staffHours.offFrom')}
                    layout="fill"
                    testID="shop-hours-off-from"
                  />
                  <Hint>
                    {t('staffHours.offFromHint', { month: periodLabel(draft.weeklyOffFrom) })}
                  </Hint>
                </>
              ) : null}
            </View>

            <View style={{ gap: tokens.space.xs }}>
              <AppText variant="heading">{t('staffHours.hours')}</AppText>
              <FieldRow>
                <TimeField
                  label={t('staffHours.opens')}
                  value={draft.workStart}
                  onChangeText={form.changing('workStart', set('workStart'))}
                  editable={canEdit}
                  {...form.field('workStart')}
                  testID="shop-hours-start"
                />
                <TimeField
                  label={t('staffHours.closes')}
                  value={draft.workEnd}
                  onChangeText={form.changing('workEnd', set('workEnd'))}
                  editable={canEdit}
                  {...form.field('workEnd')}
                  testID="shop-hours-end"
                />
              </FieldRow>
              <FormField
                label={t('staffHours.grace')}
                value={draft.grace}
                onChangeText={form.changing('grace', set('grace'))}
                numeric="whole"
                suffix={t('staffHours.min')}
                helper={t('staffHours.graceHint')}
                maxLength={3}
                editable={canEdit}
                {...form.field('grace')}
                testID="shop-hours-grace"
              />
              <FormField
                label={t('staffHours.halfDay')}
                value={draft.halfDay}
                onChangeText={form.changing('halfDay', set('halfDay'))}
                numeric="decimal"
                suffix={t('staffHours.hoursUnit')}
                helper={t('staffHours.halfDayHint')}
                maxLength={5}
                editable={canEdit}
                {...form.field('halfDay')}
                testID="shop-hours-half-day"
              />
            </View>

            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading">{t('staffHours.break')}</AppText>
              <SwitchCard>
                <SwitchRow
                  label={t('staffHours.hasBreak')}
                  line={t('staffHours.breakHint')}
                  value={draft.hasBreak}
                  onChange={set('hasBreak')}
                  disabled={!canEdit}
                  last
                  testID="shop-hours-break"
                />
              </SwitchCard>
              {draft.hasBreak ? (
                <View style={{ gap: tokens.space.xs }}>
                  <TimeField
                    label={t('staffHours.breakStart')}
                    value={draft.breakStart}
                    onChangeText={form.changing('breakStart', set('breakStart'))}
                    editable={canEdit}
                    {...form.field('breakStart')}
                    testID="shop-hours-break-start"
                  />
                  <FieldRow>
                    <FormField
                      label={t('staffHours.breakLength')}
                      value={draft.breakMinutes}
                      onChangeText={form.changing('breakMinutes', set('breakMinutes'))}
                      numeric="whole"
                      suffix={t('staffHours.min')}
                      helper={t('staffHours.breakLengthHint', {
                        min: MIN_BREAK_MINUTES,
                        max: MAX_BREAK_MINUTES,
                      })}
                      maxLength={3}
                      editable={canEdit}
                      {...form.field('breakMinutes')}
                      testID="shop-hours-break-length"
                    />
                    <FormField
                      label={t('staffHours.breakBuffer')}
                      value={draft.breakBuffer}
                      onChangeText={form.changing('breakBuffer', set('breakBuffer'))}
                      numeric="whole"
                      suffix={t('staffHours.min')}
                      helper={t('staffHours.breakBufferHint', { max: MAX_BREAK_BUFFER_MINUTES })}
                      maxLength={2}
                      editable={canEdit}
                      {...form.field('breakBuffer')}
                      testID="shop-hours-break-buffer"
                    />
                  </FieldRow>
                  <Hint>{t('staffHours.breakLateHint')}</Hint>
                </View>
              ) : null}
            </View>
          </>
        ) : null
      }
    </SettingsForm>
  );
}
