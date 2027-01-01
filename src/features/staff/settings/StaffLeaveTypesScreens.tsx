/**
 * Leave (the desktop's Leave tab of HR settings): when the leave year starts, and the leave types.
 * A type opens its own screen with everything the server stores on it: name, paid or unpaid, days
 * a year, how someone who joins during the year gets them, the most days in a row, and On / Off
 * (a type is switched off, never deleted). Changing the start of the leave year asks first: it
 * moves every balance to the new year.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { LeaveType } from '../../../api/contracts';
import type { LeaveYearStartMonth } from '../../../api/staffSettingsCalls';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  ChoiceChips,
  ConfirmSheet,
  FormField,
  ListCard,
  ListRow,
  Notice,
  OptionSheet,
  PrimaryButton,
  SkeletonList,
  useFormErrors,
} from '../../../components';
import { t } from '../../../i18n';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ActionFailed, LoadFailed, StaffScreen } from '../staffKit';
import {
  JOIN_RULES,
  joinRuleHint,
  joinRuleLabel,
  leaveTypeBody,
  leaveTypeDraftOf,
  leaveTypeLine,
  leaveTypeProblems,
  MAX_IN_ROW,
  MAX_TYPE_NAME,
  NEW_LEAVE_TYPE,
  type LeaveTypeDraft,
} from './leaveTypeForm';
import { LEAVE_YEAR_STARTS, leaveYearLabel } from './settingsRules';
import { Hint, SwitchCard, SwitchRow, useSettingsDoc } from './settingsKit';

export function StaffLeaveTypesScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const settings = useSettingsDoc();
  const types = useLoad(() => client.leaveTypes(), [client, shop.shopId]);
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState<LeaveYearStartMonth | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useFocusReload(types.reload);
  const { doc, canEdit } = settings;
  const stored = doc?.leaveYearStartMonth ?? 'JANUARY';

  function saveYear(month: LeaveYearStartMonth) {
    setAsking(null);
    void settings.save({ leaveYearStartMonth: month }).then((saved) => {
      if (saved) setDone(t('staffLeaveTypes.yearSaved', { month: leaveYearLabel(month) }));
    });
  }

  return (
    <StaffScreen
      title={t('staffLeaveTypes.title')}
      area="settings"
      testID="leave-types"
      refreshing={types.refreshing || settings.refreshing}
      onRefresh={() => {
        types.reload();
        settings.reload();
      }}
      footer={() =>
        canEdit ? (
          <PrimaryButton
            label={t('staffLeaveTypes.add')}
            onPress={() => navigation.navigate('StaffLeaveType', {})}
            testID="leave-types-add"
          />
        ) : null
      }
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          {done ? <Notice tone="success" title={done} testID="leave-types-done" /> : null}
          <ActionFailed error={settings.failure} testID="leave-types-year-error" />
          {settings.stale ? (
            <Notice tone="info" title={t('staffSettings.stale')} testID="leave-types-stale" />
          ) : null}
          {settings.loadError && !doc ? (
            <LoadFailed
              error={settings.loadError}
              onRetry={settings.reload}
              testID="leave-types-settings-error"
            />
          ) : !doc ? (
            <SkeletonList rows={1} testID="leave-types-year-loading" />
          ) : (
            <ListCard>
              <ListRow
                icon="calendar"
                label={t('staffLeaveTypes.yearStarts')}
                line={leaveYearLabel(stored)}
                onPress={
                  canEdit
                    ? () => {
                        setDone(null);
                        setPicking(true);
                      }
                    : undefined
                }
                loading={settings.saving}
                last
                testID="leave-types-year"
              />
            </ListCard>
          )}

          <AppText variant="heading">{t('staffSettings.leaveTypes')}</AppText>
          <Hint>{t('staffLeaveTypes.lead')}</Hint>
          {types.state.status === 'failed' ? (
            <LoadFailed
              error={types.state.error}
              onRetry={types.reload}
              testID="leave-types-error"
            />
          ) : !types.state.data ? (
            <SkeletonList rows={3} testID="leave-types-loading" />
          ) : (
            <ListCard testID="leave-types-list">
              {types.state.data.map((lt, i, all) => (
                <ListRow
                  key={lt.id}
                  icon="calendar"
                  label={lt.name}
                  line={leaveTypeLine(lt)}
                  onPress={
                    canEdit ? () => navigation.navigate('StaffLeaveType', { id: lt.id }) : undefined
                  }
                  last={i === all.length - 1}
                  testID={`leave-type-${lt.id}`}
                />
              ))}
            </ListCard>
          )}

          <OptionSheet
            visible={picking}
            title={t('staffLeaveTypes.yearStarts')}
            options={LEAVE_YEAR_STARTS.map((value) => ({ value, label: leaveYearLabel(value) }))}
            value={stored}
            onPick={(value) => {
              setPicking(false);
              const month = value as LeaveYearStartMonth;
              if (month === stored) return;
              // Nothing saved yet means no balance has been worked out from the old start.
              if (doc?.saved) setAsking(month);
              else saveYear(month);
            }}
            onCancel={() => setPicking(false)}
            testID="leave-types-year-sheet"
          />
          <ConfirmSheet
            visible={asking !== null}
            question={t('staffLeaveTypes.yearQuestion', {
              month: asking ? leaveYearLabel(asking) : '',
            })}
            explanation={t('staffLeaveTypes.yearExplanation')}
            confirmLabel={t('staffLeaveTypes.yearConfirm')}
            cancelLabel={t('common.cancel')}
            onConfirm={() => asking && saveYear(asking)}
            onCancel={() => setAsking(null)}
            testID="leave-types-year-confirm"
          />
        </View>
      )}
    </StaffScreen>
  );
}

export function StaffLeaveTypeScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StaffLeaveType'>>();
  const id = route.params?.id ?? null;
  const { tokens } = useTheme();
  const form = useFormErrors<'name' | 'quota' | 'maxInRow'>();
  // There is no read of one type: the list is small, so the type is found in it.
  const types = useLoad(
    () => (id ? client.leaveTypes() : Promise.resolve<LeaveType[]>([])),
    [client, shop.shopId, id],
  );
  const [draft, setDraft] = useState<LeaveTypeDraft | null>(id ? null : NEW_LEAVE_TYPE);
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!id || started.current || types.state.status !== 'ready') return;
    started.current = true;
    const stored = types.state.data.find((lt) => lt.id === id);
    if (stored) setDraft(leaveTypeDraftOf(stored));
    else setMissing(true);
  }, [id, types.state]);

  const set =
    <K extends keyof LeaveTypeDraft>(key: K) =>
    (value: LeaveTypeDraft[K]) =>
      setDraft((d) => (d ? { ...d, [key]: value } : d));

  async function save() {
    if (saving || !draft) return;
    if (!form.show(leaveTypeProblems(draft))) return;
    setSaving(true);
    setFailure(null);
    try {
      const body = leaveTypeBody(draft);
      if (id) await client.updateLeaveType(id, body);
      else await client.addLeaveType(body);
      navigation.goBack();
    } catch (error) {
      setFailure(error);
      setSaving(false);
    }
  }

  return (
    <StaffScreen
      title={id ? t('staffLeaveType.editTitle') : t('staffLeaveType.addTitle')}
      area="settings"
      testID="leave-type"
      scrollRef={form.scrollRef}
      footer={(gate) =>
        gate.can('MANAGE_SETTINGS') && draft ? (
          <PrimaryButton
            label={id ? t('staffSettings.saveType') : t('staffLeaveTypes.add')}
            onPress={() => void save()}
            loading={saving}
            disabled={saving}
            testID="leave-type-save"
          />
        ) : null
      }
    >
      {(gate) =>
        !gate.can('MANAGE_SETTINGS') ? (
          <Notice tone="info" title={t('staffSettings.readOnly')} testID="leave-type-read-only" />
        ) : types.state.status === 'failed' ? (
          <LoadFailed error={types.state.error} onRetry={types.reload} testID="leave-type-error" />
        ) : missing ? (
          <Notice tone="warning" title={t('staffLeaveType.gone')} testID="leave-type-gone" />
        ) : !draft ? (
          <SkeletonList rows={4} testID="leave-type-loading" />
        ) : (
          <View style={{ gap: tokens.space.md }}>
            <ActionFailed error={failure} testID="leave-type-save-error" />
            <FormField
              label={t('staffSettings.typeName')}
              value={draft.name}
              onChangeText={form.changing('name', set('name'))}
              placeholder={t('staffLeaveType.namePlaceholder')}
              maxLength={MAX_TYPE_NAME}
              {...form.field('name')}
              testID="leave-type-name"
            />
            <SwitchCard>
              <SwitchRow
                label={t('staffLeaveType.paid')}
                line={draft.paid ? t('staffLeaveType.paidHint') : t('staffLeaveType.unpaidHint')}
                value={draft.paid}
                onChange={set('paid')}
                last={!id}
                testID="leave-type-paid"
              />
              {id ? (
                <SwitchRow
                  label={t('staffLeaveType.inUse')}
                  line={draft.active ? null : t('staffLeaveType.offHint')}
                  value={draft.active}
                  onChange={set('active')}
                  last
                  testID="leave-type-active"
                />
              ) : null}
            </SwitchCard>
            <FormField
              label={t('staffSettings.quota')}
              value={draft.quota}
              onChangeText={form.changing('quota', set('quota'))}
              numeric="decimal"
              helper={t('staffSettings.quotaHelper')}
              maxLength={5}
              {...form.field('quota')}
              testID="leave-type-quota"
            />
            {draft.quota.trim() ? (
              <View style={{ gap: tokens.space.sm }}>
                <AppText variant="heading">{t('staffLeaveType.joinRule')}</AppText>
                <ChoiceChips
                  choices={JOIN_RULES.map((value) => ({ value, label: joinRuleLabel(value) }))}
                  value={draft.joinRule}
                  onChange={set('joinRule')}
                  label={t('staffLeaveType.joinRule')}
                  testID="leave-type-rule"
                />
                <Hint>{joinRuleHint(draft.joinRule)}</Hint>
              </View>
            ) : null}
            <FormField
              label={t('staffLeaveType.inRow')}
              value={draft.maxInRow}
              onChangeText={form.changing('maxInRow', set('maxInRow'))}
              numeric="whole"
              suffix={t('staffSalaryMonth.days')}
              helper={t('staffLeaveType.inRowHint', { max: MAX_IN_ROW })}
              maxLength={2}
              {...form.field('maxInRow')}
              testID="leave-type-in-row"
            />
          </View>
        )
      }
    </StaffScreen>
  );
}
