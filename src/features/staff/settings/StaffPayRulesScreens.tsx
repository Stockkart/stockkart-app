/**
 * The desktop's Payroll tab of HR settings as four small screens, one topic each: pay rules
 * (overtime, a day's pay), the salary month (start day, reminder, review, with the dates they
 * give), the salary split (Basic, HRA, fixed allowances) and PF / ESI / professional tax (on or
 * off; the rates are built into the server and shown as the desktop words them). Each saves its
 * own part of the settings document with the revision.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { HrSettingsDoc } from '../../../api/staffSettingsCalls';
import {
  AppText,
  Card,
  ChoiceChips,
  FieldRow,
  FormField,
  IconButton,
  Notice,
  ROW_ICON_SIZE,
  SecondaryButton,
  useFormErrors,
} from '../../../components';
import { t } from '../../../i18n';
import { todayIst } from '../../../lib/today';
import { useTheme } from '../../../theme';
import { periodLabel } from '../payroll';
import { cycleLines, cycleRangeText, cycleState, cycleTimeline, salaryPeriodOf } from './payCycle';
import {
  basisLabel,
  MAX_ALLOWANCE_NAME,
  MAX_ALLOWANCES,
  MAX_LOCK_REMINDER_DAYS,
  MAX_REVIEW_DAYS,
  PER_DAY_BASES,
  payRulesDraftOf,
  payRulesPatch,
  payRulesProblems,
  PT_STATES,
  ptStateLabel,
  ptStateSlabs,
  salaryMonthDraftOf,
  salaryMonthPatch,
  salaryMonthProblems,
  splitDraftOf,
  splitPatch,
  splitProblems,
  statutoryDraftOf,
  statutoryPatch,
  statutoryProblems,
  wholeIn,
  type PayRulesDraft,
  type SalaryMonthDraft,
  type SplitDraft,
  type StatutoryDraft,
} from './settingsRules';
import {
  Hint,
  ProblemText,
  SettingsForm,
  SwitchCard,
  SwitchRow,
  useSaveAndBack,
  useSettingsDoc,
  type SettingsDoc,
} from './settingsKit';

/** The typed copy of one topic: started from the document, and again whenever it is re-read. */
function useDraft<D>(settings: SettingsDoc, from: (doc: HrSettingsDoc) => D) {
  const [draft, setDraft] = useState<D | null>(null);
  const { doc } = settings;
  useEffect(() => {
    if (doc) setDraft(from(doc));
    // `from` is a module function: the draft restarts only when the document changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);
  const set =
    <K extends keyof D>(key: K) =>
    (value: D[K]) =>
      setDraft((d) => (d ? { ...d, [key]: value } : d));
  return { draft, setDraft, set };
}

export function StaffPayRulesScreen() {
  const settings = useSettingsDoc();
  const saveAndBack = useSaveAndBack(settings);
  const form = useFormErrors<'multiplier'>();
  const { tokens } = useTheme();
  const { draft, set } = useDraft<PayRulesDraft>(settings, payRulesDraftOf);

  function save() {
    if (!draft) return;
    if (!form.show(payRulesProblems(draft))) return;
    saveAndBack(payRulesPatch(draft));
  }

  return (
    <SettingsForm
      title={t('staffPayRules.title')}
      testID="pay-rules"
      settings={settings}
      saveLabel={t('staffPayRules.save')}
      onSave={save}
      ready={draft !== null}
      scrollRef={form.scrollRef}
    >
      {(_doc, canEdit) =>
        draft ? (
          <>
            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading">{t('staffPayRules.overtime')}</AppText>
              <SwitchCard>
                <SwitchRow
                  label={t('staffPayRules.payOvertime')}
                  line={t('staffPayRules.payOvertimeHint')}
                  value={draft.overtime}
                  onChange={set('overtime')}
                  disabled={!canEdit}
                  last
                  testID="pay-rules-overtime"
                />
              </SwitchCard>
              {draft.overtime ? (
                <FormField
                  label={t('staffPayRules.multiplier')}
                  value={draft.multiplier}
                  onChangeText={form.changing('multiplier', set('multiplier'))}
                  numeric="decimal"
                  suffix={t('staffPayRules.times')}
                  helper={t('staffPayRules.multiplierHint')}
                  maxLength={4}
                  editable={canEdit}
                  {...form.field('multiplier')}
                  testID="pay-rules-multiplier"
                />
              ) : null}
            </View>
            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading">{t('staffPayRules.dayPay')}</AppText>
              <Hint>{t('staffPayRules.dayPayHint')}</Hint>
              {canEdit ? (
                <ChoiceChips
                  choices={PER_DAY_BASES.map((value) => ({ value, label: basisLabel(value) }))}
                  value={draft.basis}
                  onChange={set('basis')}
                  label={t('staffPayRules.dayPay')}
                  testID="pay-rules-basis"
                />
              ) : (
                <AppText testID="pay-rules-basis-value">{basisLabel(draft.basis)}</AppText>
              )}
            </View>
          </>
        ) : null
      }
    </SettingsForm>
  );
}

export function StaffSalaryMonthRulesScreen() {
  const settings = useSettingsDoc();
  const saveAndBack = useSaveAndBack(settings);
  const form = useFormErrors<keyof SalaryMonthDraft>();
  const { tokens } = useTheme();
  const today = todayIst();
  const { draft, set } = useDraft<SalaryMonthDraft>(settings, salaryMonthDraftOf);

  function save() {
    if (!draft) return;
    if (!form.show(salaryMonthProblems(draft))) return;
    saveAndBack(salaryMonthPatch(draft));
  }

  const startDay = draft ? wholeIn(draft.startDay, 1, 28) : null;
  const remindDays = draft ? wholeIn(draft.remindDays, 0, MAX_LOCK_REMINDER_DAYS) : null;
  const reviewDays = draft ? wholeIn(draft.reviewDays, 1, MAX_REVIEW_DAYS) : null;
  const period = startDay === null ? null : salaryPeriodOf(startDay, today);
  const timeline =
    period === null || startDay === null || remindDays === null || reviewDays === null
      ? null
      : cycleTimeline(period, startDay, remindDays, reviewDays);
  const state = timeline ? cycleState(timeline, today) : null;

  return (
    <SettingsForm
      title={t('staffSalaryMonth.title')}
      testID="salary-month"
      settings={settings}
      saveLabel={t('staffSalaryMonth.save')}
      onSave={save}
      ready={draft !== null}
      scrollRef={form.scrollRef}
    >
      {(_doc, canEdit) =>
        draft ? (
          <>
            <View style={{ gap: tokens.space.xs }}>
              <FormField
                label={t('staffSalaryMonth.startDay')}
                value={draft.startDay}
                onChangeText={form.changing('startDay', set('startDay'))}
                numeric="whole"
                helper={t('staffSalaryMonth.startHint')}
                maxLength={2}
                editable={canEdit}
                {...form.field('startDay')}
                testID="salary-month-start"
              />
              <FieldRow>
                <FormField
                  label={t('staffSalaryMonth.remind')}
                  value={draft.remindDays}
                  onChangeText={form.changing('remindDays', set('remindDays'))}
                  numeric="whole"
                  suffix={t('staffSalaryMonth.days')}
                  helper={t('staffSalaryMonth.remindHint')}
                  labelMinLines={2}
                  maxLength={1}
                  editable={canEdit}
                  {...form.field('remindDays')}
                  testID="salary-month-remind"
                />
                <FormField
                  label={t('staffSalaryMonth.review')}
                  value={draft.reviewDays}
                  onChangeText={form.changing('reviewDays', set('reviewDays'))}
                  numeric="whole"
                  suffix={t('staffSalaryMonth.days')}
                  helper={t('staffSalaryMonth.reviewHint')}
                  labelMinLines={2}
                  maxLength={2}
                  editable={canEdit}
                  {...form.field('reviewDays')}
                  testID="salary-month-review"
                />
              </FieldRow>
            </View>
            {timeline && period ? (
              <Card testID="salary-month-dates">
                <View style={{ gap: tokens.space.xs }}>
                  <AppText variant="heading">{periodLabel(period)}</AppText>
                  <AppText>{cycleRangeText(timeline)}</AppText>
                  {cycleLines(timeline).map((line) => (
                    <AppText key={line} color="textSecondary">
                      {line}
                    </AppText>
                  ))}
                  <Hint>{t('staffSalaryMonth.afterClose')}</Hint>
                </View>
              </Card>
            ) : (
              <Hint>{t('staffSalaryMonth.typeToSee')}</Hint>
            )}
            {state === 'IN_REVIEW' ? (
              <Notice
                tone="info"
                title={t('staffSalaryMonth.inReview')}
                testID="salary-month-state"
              />
            ) : state === 'REVIEW_OVERDUE' ? (
              <Notice
                tone="warning"
                title={t('staffSalaryMonth.overdue')}
                testID="salary-month-state"
              />
            ) : null}
          </>
        ) : null
      }
    </SettingsForm>
  );
}

export function StaffSalarySplitScreen() {
  const settings = useSettingsDoc();
  const saveAndBack = useSaveAndBack(settings);
  const form = useFormErrors<'basic' | 'hra' | 'allowances'>();
  const { tokens } = useTheme();
  const { draft, setDraft, set } = useDraft<SplitDraft>(settings, splitDraftOf);

  function save() {
    if (!draft) return;
    if (!form.show(splitProblems(draft))) return;
    saveAndBack(splitPatch(draft));
  }

  const setAllowance = (index: number, patch: Partial<{ name: string; amount: string }>) => {
    form.clear('allowances');
    setDraft((d) =>
      d
        ? { ...d, allowances: d.allowances.map((a, i) => (i === index ? { ...a, ...patch } : a)) }
        : d,
    );
  };

  return (
    <SettingsForm
      title={t('staffSplit.title')}
      testID="salary-split"
      settings={settings}
      saveLabel={t('staffSplit.save')}
      onSave={save}
      ready={draft !== null}
      scrollRef={form.scrollRef}
    >
      {(_doc, canEdit) =>
        draft ? (
          <>
            <Hint>{t('staffSplit.lead')}</Hint>
            <SwitchCard>
              <SwitchRow
                label={t('staffSplit.enable')}
                line={draft.enabled ? null : t('staffSplit.offHint')}
                value={draft.enabled}
                onChange={set('enabled')}
                disabled={!canEdit}
                last
                testID="salary-split-on"
              />
            </SwitchCard>
            {draft.enabled ? (
              <>
                <FieldRow>
                  <FormField
                    label={t('staffSplit.basic')}
                    value={draft.basic}
                    onChangeText={form.changing('basic', set('basic'))}
                    numeric="whole"
                    suffix={t('staffSplit.percent')}
                    helper={t('staffSplit.basicHint')}
                    labelMinLines={2}
                    maxLength={3}
                    editable={canEdit}
                    {...form.field('basic')}
                    testID="salary-split-basic"
                  />
                  <FormField
                    label={t('staffSplit.hra')}
                    value={draft.hra}
                    onChangeText={form.changing('hra', set('hra'))}
                    numeric="whole"
                    suffix={t('staffSplit.percent')}
                    helper={t('staffSplit.hraHint')}
                    labelMinLines={2}
                    maxLength={3}
                    editable={canEdit}
                    {...form.field('hra')}
                    testID="salary-split-hra"
                  />
                </FieldRow>
                {wholeIn(draft.basic, 1, 49) !== null ? (
                  <Notice
                    tone="info"
                    title={t('staffSplit.belowHalf')}
                    testID="salary-split-below-half"
                  />
                ) : null}
                <View style={{ gap: tokens.space.xs }}>
                  <AppText variant="heading">{t('staffSplit.allowances')}</AppText>
                  {draft.allowances.length === 0 ? (
                    <Hint>{t('staffSplit.noAllowances')}</Hint>
                  ) : null}
                  {draft.allowances.map((a, i) => (
                    <View
                      key={i}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'flex-start',
                        gap: tokens.space.sm,
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <FieldRow shares={[1.3, 1]}>
                          <FormField
                            label={t('staffSplit.allowanceName')}
                            value={a.name}
                            onChangeText={(name) => setAllowance(i, { name })}
                            maxLength={MAX_ALLOWANCE_NAME}
                            editable={canEdit}
                            testID={`salary-split-allowance-${i}-name`}
                          />
                          <FormField
                            label={t('staffSplit.allowanceAmount')}
                            value={a.amount}
                            onChangeText={(amount) => setAllowance(i, { amount })}
                            numeric="decimal"
                            prefix={t('staffAdvances.rupee')}
                            maxLength={11}
                            editable={canEdit}
                            testID={`salary-split-allowance-${i}-amount`}
                          />
                        </FieldRow>
                      </View>
                      {canEdit ? (
                        <View style={{ paddingTop: tokens.space.lg }}>
                          <IconButton
                            icon="trash"
                            size={ROW_ICON_SIZE}
                            color="danger"
                            label={t('staffSplit.removeAllowance', {
                              name: a.name.trim() || t('staffSplit.allowanceName'),
                            })}
                            onPress={() => {
                              form.clear('allowances');
                              setDraft((d) =>
                                d
                                  ? { ...d, allowances: d.allowances.filter((_, j) => j !== i) }
                                  : d,
                              );
                            }}
                            testID={`salary-split-allowance-${i}-remove`}
                          />
                        </View>
                      ) : null}
                    </View>
                  ))}
                  <ProblemText
                    message={form.errors.allowances}
                    anchorRef={form.anchor('allowances')}
                    testID="salary-split-allowances-error"
                  />
                  {canEdit && draft.allowances.length < MAX_ALLOWANCES ? (
                    <SecondaryButton
                      label={t('staffSplit.addAllowance')}
                      icon="plus"
                      onPress={() =>
                        setDraft((d) =>
                          d ? { ...d, allowances: [...d.allowances, { name: '', amount: '' }] } : d,
                        )
                      }
                      testID="salary-split-add-allowance"
                    />
                  ) : null}
                </View>
                <Hint>{t('staffSplit.restHint')}</Hint>
              </>
            ) : null}
          </>
        ) : null
      }
    </SettingsForm>
  );
}

export function StaffStatutoryScreen() {
  const settings = useSettingsDoc();
  const saveAndBack = useSaveAndBack(settings);
  const form = useFormErrors<'state'>();
  const { tokens } = useTheme();
  const { draft, set } = useDraft<StatutoryDraft>(settings, statutoryDraftOf);

  function save() {
    if (!draft) return;
    if (!form.show(statutoryProblems(draft))) return;
    saveAndBack(statutoryPatch(draft));
  }

  return (
    <SettingsForm
      title={t('staffStatutory.title')}
      testID="statutory"
      settings={settings}
      saveLabel={t('staffStatutory.save')}
      onSave={save}
      ready={draft !== null}
      scrollRef={form.scrollRef}
    >
      {(_doc, canEdit) =>
        draft ? (
          <>
            <Hint>{t('staffStatutory.lead')}</Hint>
            <SwitchCard>
              <SwitchRow
                label={t('staffStatutory.pf')}
                line={t('staffStatutory.pfHint')}
                value={draft.pf}
                onChange={set('pf')}
                disabled={!canEdit}
                testID="statutory-pf"
              />
              <SwitchRow
                label={t('staffStatutory.esi')}
                line={t('staffStatutory.esiHint')}
                value={draft.esi}
                onChange={set('esi')}
                disabled={!canEdit}
                testID="statutory-esi"
              />
              <SwitchRow
                label={t('staffStatutory.pt')}
                line={draft.pt ? null : t('staffStatutory.ptOffHint')}
                value={draft.pt}
                onChange={set('pt')}
                disabled={!canEdit}
                last
                testID="statutory-pt"
              />
            </SwitchCard>
            {draft.pt ? (
              <View style={{ gap: tokens.space.sm }}>
                <AppText variant="heading">{t('staffStatutory.state')}</AppText>
                {canEdit ? (
                  <ChoiceChips
                    choices={PT_STATES.map((value) => ({ value, label: ptStateLabel(value) }))}
                    value={draft.state}
                    onChange={(state) => {
                      form.clear('state');
                      set('state')(state);
                    }}
                    label={t('staffStatutory.state')}
                    layout="fill"
                    testID="statutory-state"
                  />
                ) : draft.state ? (
                  <AppText>{ptStateLabel(draft.state)}</AppText>
                ) : null}
                <ProblemText
                  message={form.errors.state}
                  anchorRef={form.anchor('state')}
                  testID="statutory-state-error"
                />
                {draft.state ? <Hint>{ptStateSlabs(draft.state)}</Hint> : null}
                <Hint>{t('staffStatutory.otherState')}</Hint>
              </View>
            ) : null}
            <Hint>{t('staffStatutory.foot')}</Hint>
          </>
        ) : null
      }
    </SettingsForm>
  );
}
