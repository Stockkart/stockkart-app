/**
 * Record leave (the web's "Record leave"): leave the owner already agreed, saved as approved.
 * Person, leave type, dates on the calendar, half day (one day only) and an optional reason. After
 * each change the server previews it (`GET /hr/leave-requests/preview`): how many days, how many
 * are left this leave year, and whether it is refused (the server's sentence, word for word, and
 * Save stays off). The person list is the active employees (the web's picker reads the daily
 * register, which needs the attendance plan; leave does not). One request per tap: a second tap
 * would be refused as "overlaps".
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { LeavePreview } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  ChoiceChips,
  DateSheet,
  dayLabel,
  FieldRow,
  FormField,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  SkeletonList,
  useFormErrors,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { count } from '../../lib/money';
import { todayIst } from '../../lib/today';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { dotJoin } from '../../lib/text';
import { useTheme } from '../../theme';
import { ActionFailed, LoadFailed, StaffScreen } from './staffKit';

const PREVIEW_DEBOUNCE_MS = 300;

type DayPart = 'FULL' | 'HALF';

/** The preview in words: "2 days · 4 left in 2026", or the server's refusal. */
export function previewText(preview: LeavePreview): {
  text: string;
  tone: 'info' | 'warning' | 'danger';
} {
  if (preview.blocked) {
    return { text: preview.blockedMessage ?? t('staffLeave.blocked'), tone: 'danger' };
  }
  const days = t('staffLeave.days', { days: count(preview.days) });
  if (preview.available == null) return { text: days, tone: 'info' };
  const left = t('staffLeave.left', { left: count(preview.available), year: preview.leaveYear });
  return {
    text: preview.exceedsBalance
      ? t('staffLeave.overBalance', { days, left })
      : dotJoin(days, left),
    tone: preview.exceedsBalance ? 'warning' : 'info',
  };
}

export function StaffRecordLeaveScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffRecordLeave'>>();
  const { tokens } = useTheme();
  const today = todayIst();
  const [employeeId, setEmployeeId] = useState<string | null>(route.params?.employeeId ?? null);
  const [typeId, setTypeId] = useState<string | null>(null);
  const [from, setFrom] = useState(route.params?.date ?? today);
  const [to, setTo] = useState(route.params?.date ?? today);
  const [part, setPart] = useState<DayPart>('FULL');
  const [reason, setReason] = useState('');
  const [picking, setPicking] = useState<'person' | 'from' | 'to' | null>(null);
  const [preview, setPreview] = useState<LeavePreview | null>(null);
  const [previewError, setPreviewError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  const { state, reload } = useLoad(
    () => Promise.all([client.employees({ status: 'ACTIVE', size: 100 }), client.leaveTypes()]),
    [client, shop.shopId],
  );
  const people = state.data?.[0].items ?? [];
  const types = (state.data?.[1] ?? []).filter((lt) => lt.active !== false);
  const person = people.find((p) => p.id === employeeId) ?? null;
  const halfDay = part === 'HALF' && from === to;

  useEffect(() => {
    if (!typeId && types.length > 0) setTypeId(types[0].id);
  }, [typeId, types]);

  useEffect(() => {
    setPreview(null);
    setPreviewError(null);
    if (!employeeId || !typeId || to < from) return;
    let live = true;
    const timer = setTimeout(() => {
      client.previewLeave({ employeeId, leaveTypeId: typeId, from, to, halfDay }).then(
        (p) => live && setPreview(p),
        (e: unknown) => live && setPreviewError(e),
      );
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, employeeId, typeId, from, to, halfDay]);

  const form = useFormErrors<'person' | 'type'>();
  const [wanted, setWanted] = useState(false);

  /** The main button: says what is missing, waits for the server's day count, then saves. */
  function press() {
    if (saving) return;
    const ok = form.show({
      person: employeeId ? undefined : t('staffLeave.personNeeded'),
      type: typeId ? undefined : t('staffLeave.typeNeeded'),
    });
    if (!ok || previewError) return;
    if (!preview) {
      setWanted(true);
      return;
    }
    if (!preview.blocked) void save();
  }

  useEffect(() => {
    if (!wanted || !preview) return;
    setWanted(false);
    if (!preview.blocked) void save();
    // `save` reads the same fields the preview was made for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, preview]);
  useEffect(() => {
    if (previewError) setWanted(false);
  }, [previewError]);

  async function save() {
    if (saving || !employeeId || !typeId) return;
    setSaving(true);
    setFailure(null);
    try {
      await client.recordLeave({
        employeeId,
        leaveTypeId: typeId,
        fromDate: from,
        toDate: to,
        halfDay,
        reason: reason.trim() || null,
      });
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      setSaving(false);
    }
  }

  const typeChoices: readonly Choice<string>[] = types.map((lt) => ({
    value: lt.id,
    label: lt.name,
  }));
  const parts: readonly Choice<DayPart>[] = [
    { value: 'FULL', label: t('staffLeave.fullDay') },
    { value: 'HALF', label: t('staffLeave.halfDay') },
  ];
  const shown = preview ? previewText(preview) : null;

  return (
    <StaffScreen
      title={t('staffLeave.title')}
      area={null}
      testID="record-leave"
      scrollRef={form.scrollRef}
      footer={(gate) =>
        gate.can('MARK_ATTENDANCE') ? (
          <PrimaryButton
            label={t('staffLeave.save')}
            onPress={press}
            loading={saving || wanted}
            disabled={saving}
            testID="record-leave-save"
          />
        ) : null
      }
    >
      {(gate) =>
        !gate.can('MARK_ATTENDANCE') ? (
          <Notice tone="info" title={t('staff.notAllowed')} testID="record-leave-not-allowed" />
        ) : state.status === 'failed' ? (
          <LoadFailed error={state.error} onRetry={reload} testID="record-leave-error" />
        ) : !state.data ? (
          <SkeletonList rows={4} testID="record-leave-loading" />
        ) : (
          <View style={{ gap: tokens.space.sm }}>
            <PickerField
              label={t('staffLeave.person')}
              value={person ? dotJoin(person.name, person.code) : ''}
              placeholder={t('staffLeave.pickPerson')}
              onPress={() => setPicking('person')}
              {...form.field('person')}
              testID="record-leave-person"
            />
            <View ref={form.anchor('type')} style={{ gap: tokens.space.xs }}>
              <AppText variant="secondary" color="textSecondary">
                {t('staffLeave.type')}
              </AppText>
              <ChoiceChips
                choices={typeChoices}
                value={typeId}
                onChange={form.changing('type', setTypeId)}
                label={t('staffLeave.type')}
                layout="scroll"
                testID="record-leave-type"
              />
              {form.errors.type ? (
                <AppText
                  variant="secondary"
                  color="danger"
                  accessibilityLiveRegion="polite"
                  testID="record-leave-type-error"
                >
                  {form.errors.type}
                </AppText>
              ) : null}
            </View>
            <FieldRow>
              <PickerField
                label={t('staffLeave.from')}
                value={dayLabel(from)}
                placeholder={t('staffLeave.from')}
                onPress={() => setPicking('from')}
                testID="record-leave-from"
              />
              <PickerField
                label={t('staffLeave.to')}
                value={dayLabel(to)}
                placeholder={t('staffLeave.to')}
                onPress={() => setPicking('to')}
                testID="record-leave-to"
              />
            </FieldRow>
            {from === to ? (
              <ChoiceChips
                choices={parts}
                value={part}
                onChange={setPart}
                label={t('staffLeave.halfDay')}
                layout="fill"
                testID="record-leave-part"
              />
            ) : null}
            <FormField
              label={t('staffLeave.reason')}
              value={reason}
              onChangeText={setReason}
              maxLength={500}
              testID="record-leave-reason"
            />
            {shown ? (
              <Notice tone={shown.tone} title={shown.text} testID="record-leave-preview" />
            ) : previewError ? (
              <ActionFailed error={previewError} testID="record-leave-preview-error" />
            ) : null}
            <ActionFailed error={failure} testID="record-leave-save-error" />

            <OptionSheet
              visible={picking === 'person'}
              title={t('staffLeave.pickPerson')}
              options={people.map((p) => ({
                value: p.id,
                label: p.name,
                line: dotJoin(p.code, p.designation),
              }))}
              value={employeeId}
              onPick={(id) => {
                form.clear('person');
                setEmployeeId(id);
                setPicking(null);
              }}
              onCancel={() => setPicking(null)}
              testID="record-leave-person-sheet"
            />
            <DateSheet
              visible={picking === 'from' || picking === 'to'}
              title={picking === 'to' ? t('staffLeave.to') : t('staffLeave.from')}
              value={picking === 'to' ? to : from}
              min={picking === 'to' ? from : undefined}
              today={today}
              onDone={(d) => {
                if (picking === 'to') setTo(d);
                else {
                  setFrom(d);
                  if (to < d) setTo(d);
                }
                setPicking(null);
              }}
              onCancel={() => setPicking(null)}
              testID="record-leave-date"
            />
          </View>
        )
      }
    </StaffScreen>
  );
}
