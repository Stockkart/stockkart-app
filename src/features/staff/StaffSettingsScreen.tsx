/**
 * HR settings (the web's HR settings page), the parts a phone does well: holidays by year (add,
 * change, remove; a date already a holiday is refused by the server, word for word) and leave
 * types (switch on or off, and change the name, paid or unpaid, and days a year). The rest of the
 * page shows read only, with "Open on computer" rows: shifts, the payslip template, the role grid,
 * pay rules, PF/ESI and attendance app pairing change every payslip or need a big screen. Without
 * MANAGE_SETTINGS everything is read only.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { Holiday, LeaveType } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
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
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { count } from '../../lib/money';
import { todayIst } from '../../lib/today';
import { useLoad } from '../../lib/useLoad';
import { useTheme } from '../../theme';
import { ActionFailed, ComputerRows, LoadFailed, StaffScreen, useStaffGate } from './staffKit';

/** "Paid · 12 days a year · On" for a leave type. */
export function leaveTypeLine(lt: LeaveType): string {
  return [
    lt.paid === false ? t('staffSettings.unpaid') : t('staffSettings.paid'),
    lt.yearlyQuotaDays != null
      ? t('staffSettings.daysAYear', { days: count(lt.yearlyQuotaDays) })
      : t('staffSettings.noLimit'),
    lt.active === false ? t('staffSettings.off') : t('staffSettings.on'),
  ].join(' · ');
}

/** Days a year as typed: blank = no limit; else 0–366 in half days. Undefined = not a number. */
export function quotaOf(text: string): number | null | undefined {
  const clean = text.trim();
  if (!clean) return null;
  if (!/^\d+(\.5|\.0)?$/.test(clean)) return undefined;
  const n = Number(clean);
  return n <= 366 ? n : undefined;
}

type HolidayEdit = { holiday: Holiday | null; name: string; date: string } | null;
type TypeEdit = {
  type: LeaveType;
  name: string;
  paid: 'YES' | 'NO';
  quota: string;
  active: 'ON' | 'OFF';
} | null;

export function StaffSettingsScreen() {
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const today = todayIst();
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const access = useStaffGate();
  const canEdit = access.status === 'ready' && access.gate.can('MANAGE_SETTINGS');
  const settings = useLoad(() => client.hrSettings(), [client, shop.shopId]);
  const holidays = useLoad(() => client.holidays(year), [client, shop.shopId, year]);
  const types = useLoad(() => client.leaveTypes(), [client, shop.shopId]);
  const [holidayEdit, setHolidayEdit] = useState<HolidayEdit>(null);
  const [pickDate, setPickDate] = useState(false);
  const [typeEdit, setTypeEdit] = useState<TypeEdit>(null);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<unknown>(null);
  const [doneLine, setDoneLine] = useState<string | null>(null);
  // The name's message in whichever sheet is open; gone when a sheet opens or closes.
  const [nameError, setNameError] = useState<string | undefined>();
  const holidayOpen = holidayEdit !== null;
  const typeOpen = typeEdit !== null;
  useEffect(() => setNameError(undefined), [holidayOpen, typeOpen]);
  useEffect(() => setDoneLine(null), [year]);

  function reloadAll() {
    settings.reload();
    holidays.reload();
    types.reload();
  }

  async function act(action: () => Promise<unknown>, done: string, after: () => void) {
    if (busy) return;
    setBusy(true);
    setSheetError(null);
    try {
      await action();
      setDoneLine(done);
      after();
    } catch (error) {
      setSheetError(error);
    } finally {
      setBusy(false);
    }
  }

  function saveHoliday() {
    if (!holidayEdit) return;
    if (!holidayEdit.name.trim()) {
      setNameError(t('staffSettings.holidayNameNeeded'));
      return;
    }
    const body = { date: holidayEdit.date, name: holidayEdit.name.trim() };
    const h = holidayEdit.holiday;
    void act(
      () => (h ? client.updateHoliday(h.id, body) : client.addHoliday(body)),
      h ? t('staffSettings.holidayChanged') : t('staffSettings.holidayAdded'),
      () => {
        setHolidayEdit(null);
        holidays.reload();
      },
    );
  }

  function removeHoliday() {
    const h = holidayEdit?.holiday;
    if (!h) return;
    void act(
      () => client.deleteHoliday(h.id),
      t('staffSettings.holidayRemoved'),
      () => {
        setHolidayEdit(null);
        holidays.reload();
      },
    );
  }

  function saveType() {
    if (!typeEdit) return;
    if (!typeEdit.name.trim()) {
      setNameError(t('staffSettings.typeNameNeeded'));
      return;
    }
    const quota = quotaOf(typeEdit.quota);
    if (quota === undefined) return;
    void act(
      () =>
        client.updateLeaveType(typeEdit.type.id, {
          name: typeEdit.name.trim(),
          paid: typeEdit.paid === 'YES',
          yearlyQuotaDays: quota,
          // PUT is a full update: send the stored days-in-a-row limit back; joinRule null keeps it.
          maxConsecutiveDays: typeEdit.type.maxConsecutiveDays,
          joinRule: null,
          active: typeEdit.active === 'ON',
        }),
      t('staffSettings.typeSaved'),
      () => {
        setTypeEdit(null);
        types.reload();
      },
    );
  }

  const years: readonly Choice<string>[] = [thisYear, thisYear + 1].map((y) => ({
    value: String(y),
    label: String(y),
  }));
  const s = settings.state.data;
  const shifts = s?.shifts ?? [];

  return (
    <StaffScreen
      title={t('staffSettings.title')}
      area="settings"
      testID="hr-settings"
      refreshing={settings.refreshing || holidays.refreshing || types.refreshing}
      onRefresh={reloadAll}
      footer={() =>
        canEdit ? (
          <PrimaryButton
            label={t('staffSettings.addHoliday')}
            onPress={() => {
              setSheetError(null);
              setHolidayEdit({
                holiday: null,
                name: '',
                date: `${year}-01-01` < today ? today : `${year}-01-01`,
              });
            }}
            testID="hr-settings-add-holiday"
          />
        ) : null
      }
    >
      {() => (
        <View style={{ gap: tokens.space.md }}>
          {!canEdit ? (
            <Notice
              tone="info"
              title={t('staffSettings.readOnly')}
              testID="hr-settings-read-only"
            />
          ) : null}
          {doneLine ? <Notice tone="success" title={doneLine} testID="hr-settings-done" /> : null}

          <AppText variant="heading">{t('staffSettings.holidays')}</AppText>
          <ChoiceChips
            choices={years}
            value={String(year)}
            onChange={(y) => setYear(Number(y))}
            label={t('staffSettings.holidays')}
            testID="hr-settings-year"
          />
          {holidays.state.status === 'failed' ? (
            <LoadFailed
              error={holidays.state.error}
              onRetry={holidays.reload}
              testID="hr-settings-holidays-error"
            />
          ) : !holidays.state.data ? (
            <SkeletonList rows={3} testID="hr-settings-holidays-loading" />
          ) : holidays.state.data.length === 0 ? (
            <EmptyState sentence={t('staffSettings.noHolidays')} testID="hr-settings-no-holidays" />
          ) : (
            <ListCard testID="hr-settings-holidays">
              {holidays.state.data.map((h, i, all) => (
                <ListRow
                  key={h.id}
                  icon="calendar"
                  label={h.name}
                  line={dayLabel(h.date)}
                  onPress={
                    canEdit
                      ? () => {
                          setSheetError(null);
                          setHolidayEdit({ holiday: h, name: h.name, date: h.date });
                        }
                      : undefined
                  }
                  last={i === all.length - 1}
                  testID={`hr-settings-holiday-${h.id}`}
                />
              ))}
            </ListCard>
          )}

          <AppText variant="heading">{t('staffSettings.leaveTypes')}</AppText>
          {types.state.status === 'failed' ? (
            <LoadFailed
              error={types.state.error}
              onRetry={types.reload}
              testID="hr-settings-types-error"
            />
          ) : !types.state.data ? (
            <SkeletonList rows={3} testID="hr-settings-types-loading" />
          ) : (
            <ListCard testID="hr-settings-types">
              {types.state.data.map((lt, i, all) => (
                <ListRow
                  key={lt.id}
                  icon="calendar"
                  label={lt.name}
                  line={leaveTypeLine(lt)}
                  onPress={
                    canEdit
                      ? () => {
                          setSheetError(null);
                          setTypeEdit({
                            type: lt,
                            name: lt.name,
                            paid: lt.paid === false ? 'NO' : 'YES',
                            quota: lt.yearlyQuotaDays != null ? String(lt.yearlyQuotaDays) : '',
                            active: lt.active === false ? 'OFF' : 'ON',
                          });
                        }
                      : undefined
                  }
                  last={i === all.length - 1}
                  testID={`hr-settings-type-${lt.id}`}
                />
              ))}
            </ListCard>
          )}

          <AppText variant="heading">{t('staffSettings.shopRules')}</AppText>
          {settings.state.status === 'failed' ? (
            <LoadFailed
              error={settings.state.error}
              onRetry={settings.reload}
              testID="hr-settings-error"
            />
          ) : !s ? (
            <SkeletonList rows={3} testID="hr-settings-loading" />
          ) : (
            <Card testID="hr-settings-summary">
              <AppText color="textSecondary">
                {t('staffSettings.hours', { from: s.workStart ?? '', to: s.workEnd ?? '' })}
              </AppText>
              <AppText color="textSecondary">
                {t('staffSettings.weeklyOff', {
                  days:
                    (s.currentWeeklyOffDays ?? []).map(dayName).join(', ') ||
                    t('staffSettings.none'),
                })}
              </AppText>
              {s.graceMinutes != null ? (
                <AppText color="textSecondary">
                  {t('staffSettings.grace', { minutes: s.graceMinutes })}
                </AppText>
              ) : null}
              {s.payCycleStartDay != null ? (
                <AppText color="textSecondary">
                  {t('staffSettings.salaryStart', { day: s.payCycleStartDay })}
                </AppText>
              ) : null}
              <AppText color="textSecondary">
                {t('staffSettings.statutory', {
                  pf: s.statutory?.pfEnabled ? t('staffSettings.on') : t('staffSettings.off'),
                  esi: s.statutory?.esiEnabled ? t('staffSettings.on') : t('staffSettings.off'),
                  pt: s.statutory?.ptEnabled ? t('staffSettings.on') : t('staffSettings.off'),
                })}
              </AppText>
              {shifts.length > 0 ? (
                <AppText color="textSecondary">
                  {shifts
                    .map((sh) =>
                      t('staffSettings.shift', {
                        name: sh.name ?? t('common.unnamed'),
                        count: sh.activeEmployees,
                      }),
                    )
                    .join(' · ')}
                </AppText>
              ) : null}
              <AppText variant="secondary" color="textMuted">
                {t('staffSettings.changeOnComputer')}
              </AppText>
            </Card>
          )}
          <ComputerRows
            rows={[
              { label: 'staffSettings.computerShifts', path: '/dashboard/hr/settings' },
              { label: 'staffSettings.computerPayslip', path: '/dashboard/hr/settings' },
              { label: 'staffSettings.computerRoles', path: '/dashboard/hr/settings' },
              { label: 'staffSettings.computerPayRules', path: '/dashboard/hr/settings' },
              { label: 'staffSettings.computerStatutory', path: '/dashboard/hr/settings' },
              { label: 'staffSettings.computerPairing', path: '/dashboard/hr/settings' },
            ]}
            testID="hr-settings-computer"
          />

          <BottomSheet
            visible={holidayEdit !== null}
            closeLabel={t('common.cancel')}
            onClose={() => setHolidayEdit(null)}
            title={
              holidayEdit?.holiday
                ? t('staffSettings.changeHoliday')
                : t('staffSettings.addHoliday')
            }
            testID="holiday-sheet"
          >
            {holidayEdit ? (
              <View style={{ gap: tokens.space.sm }}>
                <FormField
                  label={t('staffSettings.holidayName')}
                  value={holidayEdit.name}
                  onChangeText={(name) => {
                    setNameError(undefined);
                    setHolidayEdit((e) => (e ? { ...e, name } : e));
                  }}
                  maxLength={100}
                  error={nameError}
                  testID="holiday-sheet-name"
                />
                <PickerField
                  label={t('staffSettings.holidayDate')}
                  value={dayLabel(holidayEdit.date)}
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
                {holidayEdit.holiday ? (
                  <DangerButton
                    label={t('staffSettings.removeHoliday')}
                    question={t('staffSettings.removeQuestion', { name: holidayEdit.holiday.name })}
                    cancelLabel={t('common.cancel')}
                    onConfirm={removeHoliday}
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
            value={holidayEdit?.date ?? today}
            today={today}
            onDone={(date) => {
              setHolidayEdit((e) => (e ? { ...e, date } : e));
              setPickDate(false);
            }}
            onCancel={() => setPickDate(false)}
            testID="holiday-calendar"
          />
          <BottomSheet
            visible={typeEdit !== null}
            closeLabel={t('common.cancel')}
            onClose={() => setTypeEdit(null)}
            title={typeEdit?.type.name}
            testID="type-sheet"
          >
            {typeEdit ? (
              <View style={{ gap: tokens.space.sm }}>
                <ChoiceChips
                  choices={[
                    { value: 'ON', label: t('staffSettings.on') },
                    { value: 'OFF', label: t('staffSettings.off') },
                  ]}
                  value={typeEdit.active}
                  onChange={(active) => setTypeEdit((e) => (e ? { ...e, active } : e))}
                  label={t('staffSettings.onOff')}
                  layout="fill"
                  testID="type-sheet-active"
                />
                <FormField
                  label={t('staffSettings.typeName')}
                  value={typeEdit.name}
                  onChangeText={(name) => {
                    setNameError(undefined);
                    setTypeEdit((e) => (e ? { ...e, name } : e));
                  }}
                  maxLength={50}
                  error={nameError}
                  testID="type-sheet-name"
                />
                <ChoiceChips
                  choices={[
                    { value: 'YES', label: t('staffSettings.paid') },
                    { value: 'NO', label: t('staffSettings.unpaid') },
                  ]}
                  value={typeEdit.paid}
                  onChange={(paid) => setTypeEdit((e) => (e ? { ...e, paid } : e))}
                  label={t('staffSettings.paid')}
                  layout="fill"
                  testID="type-sheet-paid"
                />
                <FormField
                  label={t('staffSettings.quota')}
                  value={typeEdit.quota}
                  onChangeText={(quota) => setTypeEdit((e) => (e ? { ...e, quota } : e))}
                  numeric="decimal"
                  helper={t('staffSettings.quotaHelper')}
                  error={
                    quotaOf(typeEdit.quota) === undefined
                      ? t('staffSettings.quotaWrong')
                      : undefined
                  }
                  testID="type-sheet-quota"
                />
                <ActionFailed error={sheetError} testID="type-sheet-error" />
                <PrimaryButton
                  label={t('staffSettings.saveType')}
                  onPress={saveType}
                  loading={busy}
                  disabled={busy}
                  testID="type-sheet-save"
                />
              </View>
            ) : null}
          </BottomSheet>
        </View>
      )}
    </StaffScreen>
  );
}

const DAY_NAMES: Record<string, Parameters<typeof t>[0]> = {
  MONDAY: 'staffSettings.monday',
  TUESDAY: 'staffSettings.tuesday',
  WEDNESDAY: 'staffSettings.wednesday',
  THURSDAY: 'staffSettings.thursday',
  FRIDAY: 'staffSettings.friday',
  SATURDAY: 'staffSettings.saturday',
  SUNDAY: 'staffSettings.sunday',
};

function dayName(day: string): string {
  const id = DAY_NAMES[day];
  return id ? t(id) : day;
}
