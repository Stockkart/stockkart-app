/**
 * Shift and hours of one person (the web's Shift card, "Change shift" and the own hours and own
 * break boxes of the employee form). Today's hours and where they come from on top; then one
 * choice: a shift (or the shop's hours) from a day on, or the person's own hours with an own
 * break (start + length + buffer). Giving a shift removes own hours (the server's rule), and the
 * screen says so before saving. The shift history sits under "Shift history".
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  Collapsible,
  FieldRow,
  FormField,
  Notice,
  PrimaryButton,
  useFormErrors,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { todayIst } from '../../../lib/today';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ActionFailed } from '../staffKit';
import { TimeField } from '../TimeField';
import {
  BREAK_MAX,
  BREAK_MIN,
  BUFFER_MAX,
  hasOwnHours,
  ownBreakSummary,
  ownHoursOf,
  ownHoursPatch,
  ownHoursProblems,
  shiftChangeBody,
  shiftHistory,
  shiftOptions,
  todayHoursLine,
  type OwnHoursValues,
} from './hours';
import { PersonTopic, usePerson } from './personKit';
import { ShiftPicker } from './ShiftPicker';

type Mode = 'SHIFT' | 'OWN';

export function StaffPersonShiftScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffPersonShift'>>();
  const { tokens } = useTheme();
  const id = route.params.id;
  const person = usePerson(id);
  const settings = useLoad(() => client.peopleSettings().catch(() => null), [client]);
  const form = useFormErrors<keyof OwnHoursValues>();
  const [mode, setMode] = useState<Mode>('SHIFT');
  const [shiftId, setShiftId] = useState('');
  const [from, setFrom] = useState(todayIst());
  const [own, setOwn] = useState<OwnHoursValues | null>(null);
  const [changing, setChanging] = useState(false);
  const [shiftError, setShiftError] = useState<unknown>(null);
  const inFlight = useRef(false);
  const employee = person.employee;

  useEffect(() => {
    if (!employee || own) return;
    setOwn(ownHoursOf(employee));
    setMode(employee.workStart ? 'OWN' : 'SHIFT');
    setShiftId(employee.shiftToday?.id ?? '');
  }, [employee, own]);

  const set = (field: keyof OwnHoursValues) =>
    form.changing(field, (text: string) => setOwn((v) => (v ? { ...v, [field]: text } : v)));

  async function save() {
    if (!employee || !own || inFlight.current || person.saving) return;
    if (mode === 'OWN') {
      if (!form.show(ownHoursProblems(own))) return;
      if (await person.save(ownHoursPatch(own))) navigation.goBack();
      return;
    }
    inFlight.current = true;
    setChanging(true);
    setShiftError(null);
    try {
      await client.changeShifts(shiftChangeBody([id], shiftId, from));
      navigation.goBack();
    } catch (error) {
      setShiftError(error);
    } finally {
      inFlight.current = false;
      setChanging(false);
    }
  }

  const modes: readonly Choice<Mode>[] = [
    { value: 'SHIFT', label: t('staffPersonShift.modeShift') },
    { value: 'OWN', label: t('staffPersonShift.modeOwn') },
  ];

  return (
    <PersonTopic
      title={t('staffPersonShift.title')}
      testID="person-shift"
      person={person}
      scrollRef={form.scrollRef}
      footer={(e, gate) =>
        gate.can('ADD_EDIT_EMPLOYEES') && e.status === 'ACTIVE' ? (
          <PrimaryButton
            label={mode === 'OWN' ? t('staffPersonShift.saveOwn') : t('staffPersonShift.saveShift')}
            onPress={() => void save()}
            loading={changing || person.saving}
            disabled={changing || person.saving}
            testID="person-shift-save"
          />
        ) : null
      }
    >
      {(e, gate) => {
        const history = shiftHistory(e.shiftChanges);
        const canEdit = gate.can('ADD_EDIT_EMPLOYEES') && e.status === 'ACTIVE';
        return (
          <View style={{ gap: tokens.space.md }}>
            <Card testID="person-shift-today">
              <AppText color="textSecondary">{t('staffPersonShift.today')}</AppText>
              <AppText variant="heading">{todayHoursLine(e, settings.state.data ?? null)}</AppText>
              <AppText color="textSecondary">{t('staffPersonShift.usedFor')}</AppText>
            </Card>
            {canEdit && own ? (
              <>
                <ChoiceChips
                  choices={modes}
                  value={mode}
                  onChange={setMode}
                  layout="fill"
                  label={t('staffPersonShift.title')}
                  testID="person-shift-mode"
                />
                <ActionFailed error={shiftError} testID="person-shift-error" />
                {mode === 'SHIFT' ? (
                  <>
                    <ShiftPicker
                      options={shiftOptions(settings.state.data ?? null)}
                      shiftId={shiftId}
                      onShift={setShiftId}
                      from={from}
                      onFrom={setFrom}
                      testID="person-shift-pick"
                    />
                    {hasOwnHours(e) ? (
                      <Notice
                        tone="warning"
                        title={t('staffPersonShift.removesOwn', { name: e.name })}
                        testID="person-shift-removes-own"
                      />
                    ) : null}
                  </>
                ) : (
                  <View style={{ gap: tokens.space.xs }}>
                    <FieldRow>
                      <TimeField
                        label={t('staffPersonShift.start')}
                        value={own.workStart}
                        onChangeText={set('workStart')}
                        {...form.field('workStart')}
                        testID="person-shift-start"
                      />
                      <TimeField
                        label={t('staffPersonShift.end')}
                        value={own.workEnd}
                        onChangeText={set('workEnd')}
                        {...form.field('workEnd')}
                        testID="person-shift-end"
                      />
                    </FieldRow>
                    <AppText color="textSecondary">{t('staffPersonShift.ownHelper')}</AppText>
                    <Collapsible
                      title={t('staffPersonShift.ownBreak')}
                      summary={ownBreakSummary(own)}
                      defaultOpen={hasOwnHours({ ...e, workStart: null, workEnd: null })}
                      testID="person-shift-break"
                    >
                      <View style={{ gap: tokens.space.xs }}>
                        <TimeField
                          label={t('staffPersonShift.breakStart')}
                          value={own.breakStart}
                          onChangeText={set('breakStart')}
                          helper={t('staffPersonShift.breakHelper')}
                          {...form.field('breakStart')}
                          testID="person-shift-break-start"
                        />
                        <FieldRow>
                          <FormField
                            label={t('staffPersonShift.breakLength')}
                            value={own.breakMinutes}
                            onChangeText={set('breakMinutes')}
                            numeric="whole"
                            maxLength={3}
                            suffix={t('staffPersonShift.min')}
                            helper={t('staffPersonShift.rangeHelper', {
                              min: BREAK_MIN,
                              max: BREAK_MAX,
                            })}
                            labelMinLines={2}
                            {...form.field('breakMinutes')}
                            testID="person-shift-break-length"
                          />
                          <FormField
                            label={t('staffPersonShift.breakBuffer')}
                            value={own.breakBufferMinutes}
                            onChangeText={set('breakBufferMinutes')}
                            numeric="whole"
                            maxLength={2}
                            suffix={t('staffPersonShift.min')}
                            helper={t('staffPersonShift.rangeHelper', { min: 0, max: BUFFER_MAX })}
                            labelMinLines={2}
                            {...form.field('breakBufferMinutes')}
                            testID="person-shift-break-buffer"
                          />
                        </FieldRow>
                        <AppText color="textSecondary">
                          {t('staffPersonShift.bufferHelper')}
                        </AppText>
                      </View>
                    </Collapsible>
                  </View>
                )}
              </>
            ) : null}
            <Collapsible
              title={t('staffPersonShift.history')}
              summary={history.length ? String(history.length) : t('staffPersonShift.historyNone')}
              testID="person-shift-history"
            >
              <View style={{ gap: tokens.space.xs }}>
                {history.length === 0 ? (
                  <AppText color="textSecondary">{t('staffPersonShift.historyEmpty')}</AppText>
                ) : (
                  history.map((line) => (
                    <AppText key={line} color="textSecondary">
                      {line}
                    </AppText>
                  ))
                )}
              </View>
            </Collapsible>
          </View>
        );
      }}
    </PersonTopic>
  );
}
