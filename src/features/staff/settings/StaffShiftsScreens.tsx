/**
 * Shifts (the desktop's Shifts card): the list, each shift in one plain line with the people on it
 * today, and a guided form to add or change one (name → hours → break → late rule → review). A
 * shift is deleted from its sheet; one that people are on says so instead, in the server's words.
 * Shifts are saved as one list with the HR settings and its revision. Giving a shift to people is
 * done on the person's screen.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';

import type { ShiftRow } from '../../../api/staffSettingsCalls';
import {
  AppText,
  BottomSheet,
  Card,
  ChoiceChips,
  DangerButton,
  EmptyState,
  FieldRow,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  SkeletonList,
  useFormErrors,
} from '../../../components';
import { t, tn } from '../../../i18n';
import { useFocusReload } from '../../../lib/useFocusReload';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ActionFailed, LoadFailed, StaffScreen } from '../staffKit';
import { TimeField } from '../TimeField';
import { minutesOf } from '../timeInput';
import {
  breakText,
  hoursText,
  MAX_BREAK_BUFFER_MINUTES,
  MAX_BREAK_MINUTES,
  MIN_BREAK_MINUTES,
} from './settingsRules';
import { Hint, SettingsForm, useSettingsDoc } from './settingsKit';
import {
  breakEndText,
  draftLine,
  EMPTY_SHIFT,
  firstBadStep,
  MAX_SHIFT_GRACE,
  MAX_SHIFT_NAME,
  MAX_SHIFTS,
  SHIFT_STEPS,
  shiftBreakText,
  shiftDraftOf,
  shiftLateText,
  shiftLine,
  shiftOf,
  shiftStepProblems,
  shiftsWith,
  shiftsWithout,
  type ShiftDraft,
  type ShiftField,
  type ShiftStep,
} from './shiftForm';

export function StaffShiftsScreen() {
  const navigation = useNavigation<RootNavigation>();
  const settings = useSettingsDoc();
  const { tokens } = useTheme();
  const [open, setOpen] = useState<ShiftRow | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useFocusReload(settings.reload);
  const { doc, canEdit } = settings;
  const shifts = doc?.shifts ?? [];

  function remove(shift: ShiftRow) {
    void settings.save({ shifts: shiftsWithout(shifts, shift.id) }).then((saved) => {
      if (!saved) return;
      setOpen(null);
      setDone(t('staffShift.deleted', { name: shift.name }));
    });
  }

  return (
    <StaffScreen
      title={t('staffShift.listTitle')}
      area="settings"
      testID="shifts"
      refreshing={settings.refreshing}
      onRefresh={settings.reload}
      footer={() =>
        canEdit && doc && shifts.length < MAX_SHIFTS ? (
          <PrimaryButton
            label={t('staffShift.add')}
            onPress={() => navigation.navigate('StaffShiftForm', {})}
            testID="shifts-add"
          />
        ) : null
      }
    >
      {() =>
        settings.loadError && !doc ? (
          <LoadFailed error={settings.loadError} onRetry={settings.reload} testID="shifts-error" />
        ) : !doc ? (
          <SkeletonList rows={3} testID="shifts-loading" />
        ) : (
          <View style={{ gap: tokens.space.md }}>
            {done ? <Notice tone="success" title={done} testID="shifts-done" /> : null}
            <Hint>{t('staffShift.lead', { hours: hoursText(doc.workStart, doc.workEnd) })}</Hint>
            {shifts.length === 0 ? (
              <EmptyState
                icon="shift"
                title={t('staffShift.none')}
                sentence={t('staffShift.noneLine')}
                testID="shifts-empty"
              />
            ) : (
              <ListCard testID="shifts-list">
                {shifts.map((s, i) => (
                  <ListRow
                    key={s.id}
                    icon="shift"
                    label={s.name}
                    line={shiftLine(s, doc, s.activeEmployees)}
                    onPress={
                      canEdit
                        ? () => {
                            setDone(null);
                            setOpen(s);
                          }
                        : undefined
                    }
                    last={i === shifts.length - 1}
                    testID={`shift-${s.id}`}
                  />
                ))}
              </ListCard>
            )}
            {canEdit && shifts.length >= MAX_SHIFTS ? (
              <Hint>{t('staffShift.max', { max: MAX_SHIFTS })}</Hint>
            ) : null}
            <BottomSheet
              visible={open !== null}
              closeLabel={t('common.cancel')}
              onClose={() => setOpen(null)}
              title={open?.name}
              testID="shift-sheet"
            >
              {open ? (
                <View style={{ gap: tokens.space.sm }}>
                  <AppText>{hoursText(open.workStart, open.workEnd)}</AppText>
                  <AppText color="textSecondary">{shiftBreakText(open, doc)}</AppText>
                  <AppText color="textSecondary">{shiftLateText(open, doc)}</AppText>
                  <AppText color="textSecondary">
                    {tn('staffShift.peopleToday', open.activeEmployees)}
                  </AppText>
                  <ActionFailed error={settings.failure} testID="shift-sheet-error" />
                  <PrimaryButton
                    label={t('staffShift.change')}
                    onPress={() => {
                      const id = open.id;
                      setOpen(null);
                      navigation.navigate('StaffShiftForm', { id });
                    }}
                    disabled={settings.saving}
                    testID="shift-sheet-change"
                  />
                  {open.activeEmployees > 0 ? (
                    <Notice
                      tone="info"
                      title={tn('staffShift.inUse', open.activeEmployees, { name: open.name })}
                      testID="shift-sheet-in-use"
                    />
                  ) : (
                    <DangerButton
                      label={t('staffShift.delete')}
                      question={t('staffShift.deleteQuestion', { name: open.name })}
                      explanation={t('staffShift.deleteExplanation')}
                      cancelLabel={t('staffShift.keep')}
                      onConfirm={() => remove(open)}
                      loading={settings.saving}
                      disabled={settings.saving}
                      testID="shift-sheet-delete"
                    />
                  )}
                </View>
              ) : null}
            </BottomSheet>
          </View>
        )
      }
    </StaffScreen>
  );
}

const STEP_TITLES: Record<ShiftStep, Parameters<typeof t>[0]> = {
  name: 'staffShift.stepName',
  hours: 'staffShift.stepHours',
  break: 'staffShift.stepBreak',
  late: 'staffShift.stepLate',
  review: 'staffShift.stepReview',
};

export function StaffShiftFormScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffShiftForm'>>();
  const id = route.params?.id ?? null;
  const settings = useSettingsDoc();
  const form = useFormErrors<ShiftField>();
  const { tokens } = useTheme();
  const [draft, setDraft] = useState<ShiftDraft | null>(null);
  const [missing, setMissing] = useState(false);
  const [at, setAt] = useState(0);
  const started = useRef(false);
  const { doc } = settings;
  const step = SHIFT_STEPS[at];
  const last = at === SHIFT_STEPS.length - 1;

  // The typed shift starts from the stored one once; a re-read after "someone else saved" keeps it.
  useEffect(() => {
    if (!doc || started.current) return;
    started.current = true;
    if (!id) {
      setDraft(EMPTY_SHIFT);
      return;
    }
    const stored = (doc.shifts ?? []).find((s) => s.id === id);
    if (stored) setDraft(shiftDraftOf(stored));
    else setMissing(true);
  }, [doc, id]);

  const goBack = () => {
    if (at > 0) {
      form.clearAll();
      setAt(at - 1);
      return true;
    }
    navigation.goBack();
    return true;
  };
  const back = useRef(goBack);
  back.current = goBack;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => back.current());
    return () => sub.remove();
  }, []);

  const set =
    <K extends keyof ShiftDraft>(key: K) =>
    (value: ShiftDraft[K]) =>
      setDraft((d) => (d ? { ...d, [key]: value } : d));

  function next() {
    if (!doc || !draft) return;
    const others = doc.shifts ?? [];
    if (!last) {
      if (form.show(shiftStepProblems(step, draft, others, doc))) setAt(at + 1);
      return;
    }
    const bad = firstBadStep(draft, others, doc);
    if (bad) {
      setAt(SHIFT_STEPS.indexOf(bad.step));
      form.show(bad.problems);
      return;
    }
    void settings.save({ shifts: shiftsWith(others, draft) }).then((saved) => {
      if (saved) navigation.goBack();
    });
  }

  const sent = draft ? shiftOf(draft) : null;
  const nightShift =
    sent !== null &&
    minutesOf(sent.workStart) !== null &&
    minutesOf(sent.workEnd) !== null &&
    (minutesOf(sent.workEnd) ?? 0) < (minutesOf(sent.workStart) ?? 0);

  return (
    <SettingsForm
      title={id ? t('staffShift.editTitle') : t('staffShift.addTitle')}
      testID="shift-form"
      settings={missing ? { ...settings, canEdit: false } : settings}
      saveLabel={!last ? t('staffShift.next') : id ? t('staffShift.save') : t('staffShift.add')}
      onSave={next}
      ready={draft !== null}
      scrollRef={form.scrollRef}
      onBack={goBack}
    >
      {(shop) =>
        missing ? (
          <Notice tone="warning" title={t('staffShift.gone')} testID="shift-form-gone" />
        ) : draft ? (
          <>
            <Card testID="shift-form-summary">
              <View style={{ gap: tokens.space.xs }}>
                <AppText variant="secondary" color="textSecondary">
                  {t('staffShift.stepOf', { step: at + 1, steps: SHIFT_STEPS.length })}
                </AppText>
                <AppText variant="heading">{draft.name.trim() || t('staffShift.newShift')}</AppText>
                <AppText color="textSecondary">{draftLine(draft, shop)}</AppText>
              </View>
            </Card>
            <AppText variant="heading">{t(STEP_TITLES[step])}</AppText>

            {step === 'name' ? (
              <View style={{ gap: tokens.space.sm }}>
                <FormField
                  label={t('staffShift.name')}
                  value={draft.name}
                  onChangeText={form.changing('name', set('name'))}
                  placeholder={t('staffShift.namePlaceholder')}
                  maxLength={MAX_SHIFT_NAME}
                  {...form.field('name')}
                  testID="shift-form-name"
                />
                {id ? <Notice tone="info" title={t('staffShift.editNote')} /> : null}
              </View>
            ) : null}

            {step === 'hours' ? (
              <View style={{ gap: tokens.space.sm }}>
                <FieldRow>
                  <TimeField
                    label={t('staffShift.starts')}
                    value={draft.workStart}
                    onChangeText={form.changing('workStart', set('workStart'))}
                    {...form.field('workStart')}
                    testID="shift-form-start"
                  />
                  <TimeField
                    label={t('staffShift.ends')}
                    value={draft.workEnd}
                    onChangeText={form.changing('workEnd', set('workEnd'))}
                    {...form.field('workEnd')}
                    testID="shift-form-end"
                  />
                </FieldRow>
                {nightShift ? (
                  <Notice tone="info" title={t('staffShift.night')} testID="shift-form-night" />
                ) : (
                  <Hint>{t('staffShift.hoursHint')}</Hint>
                )}
              </View>
            ) : null}

            {step === 'break' ? (
              <View style={{ gap: tokens.space.sm }}>
                <ChoiceChips
                  choices={[
                    { value: 'SHOP', label: t('staffShift.breakShop') },
                    { value: 'OWN', label: t('staffShift.breakOwn') },
                  ]}
                  value={draft.ownBreak ? 'OWN' : 'SHOP'}
                  onChange={(v) => {
                    form.clearAll();
                    set('ownBreak')(v === 'OWN');
                  }}
                  label={t('staffShift.stepBreak')}
                  layout="fill"
                  testID="shift-form-break"
                />
                <Hint>
                  {t('staffShift.shopBreak', {
                    line: breakText(shop.breakStart, shop.breakMinutes),
                  })}
                </Hint>
                {draft.ownBreak ? (
                  <View style={{ gap: tokens.space.xs }}>
                    <TimeField
                      label={t('staffHours.breakStart')}
                      value={draft.breakStart}
                      onChangeText={form.changing('breakStart', set('breakStart'))}
                      helper={t('staffShift.emptyIsShop')}
                      {...form.field('breakStart')}
                      testID="shift-form-break-start"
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
                        {...form.field('breakMinutes')}
                        testID="shift-form-break-length"
                      />
                      <FormField
                        label={t('staffHours.breakBuffer')}
                        value={draft.breakBuffer}
                        onChangeText={form.changing('breakBuffer', set('breakBuffer'))}
                        numeric="whole"
                        suffix={t('staffHours.min')}
                        helper={t('staffHours.breakBufferHint', { max: MAX_BREAK_BUFFER_MINUTES })}
                        maxLength={2}
                        {...form.field('breakBuffer')}
                        testID="shift-form-break-buffer"
                      />
                    </FieldRow>
                  </View>
                ) : null}
                {breakEndText(draft, shop) ? (
                  <AppText color="textSecondary" testID="shift-form-break-ends">
                    {breakEndText(draft, shop)}
                  </AppText>
                ) : null}
              </View>
            ) : null}

            {step === 'late' ? (
              <View style={{ gap: tokens.space.sm }}>
                <FormField
                  label={t('staffHours.grace')}
                  value={draft.grace}
                  onChangeText={form.changing('grace', set('grace'))}
                  numeric="whole"
                  suffix={t('staffHours.min')}
                  helper={tn('staffShift.graceHint', shop.graceMinutes ?? 0, {
                    max: MAX_SHIFT_GRACE,
                  })}
                  maxLength={3}
                  {...form.field('grace')}
                  testID="shift-form-grace"
                />
                <Hint>{t('staffShift.lateHint')}</Hint>
              </View>
            ) : null}

            {step === 'review' && sent ? (
              <View style={{ gap: tokens.space.sm }}>
                <ListCard testID="shift-form-review">
                  <ListRow
                    label={t('staffShift.name')}
                    line={sent.name}
                    onPress={() => setAt(0)}
                    testID="shift-form-review-name"
                  />
                  <ListRow
                    label={t('staffShift.stepHours')}
                    line={hoursText(sent.workStart, sent.workEnd)}
                    onPress={() => setAt(1)}
                    testID="shift-form-review-hours"
                  />
                  <ListRow
                    label={t('staffShift.stepBreak')}
                    line={shiftBreakText(sent, shop)}
                    onPress={() => setAt(2)}
                    testID="shift-form-review-break"
                  />
                  <ListRow
                    label={t('staffShift.stepLate')}
                    line={shiftLateText(sent, shop)}
                    onPress={() => setAt(3)}
                    last
                    testID="shift-form-review-late"
                  />
                </ListCard>
                <Hint>{t('staffShift.reviewHint')}</Hint>
              </View>
            ) : null}
          </>
        ) : null
      }
    </SettingsForm>
  );
}
