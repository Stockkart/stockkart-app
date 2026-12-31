/**
 * Pick one day on a month calendar, in a bottom sheet (the owner's rule: dates are picked on a
 * calendar, never with earlier / later steps). Month arrows move a month; the year arrows move a
 * year, for an expiry date two years out. Days outside `min`..`max` are greyed and cannot be
 * tapped; today has a ring; the picked day is a filled circle. Done hands it back.
 */
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { t, type StringId } from '../i18n';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { addMonths, monthGrid, monthNumber, monthOf, yearOf } from './calendarGrid';
import { IconButton } from './IconButton';
import { MIN_TOUCH } from './layout';
import { PrimaryButton } from './PrimaryButton';
import { TextButton } from './TextButton';

const MONTHS: readonly StringId[] = [
  'month.jan',
  'month.feb',
  'month.mar',
  'month.apr',
  'month.may',
  'month.jun',
  'month.jul',
  'month.aug',
  'month.sep',
  'month.oct',
  'month.nov',
  'month.dec',
];

const WEEKDAYS: readonly StringId[] = [
  'weekday.mon',
  'weekday.tue',
  'weekday.wed',
  'weekday.thu',
  'weekday.fri',
  'weekday.sat',
  'weekday.sun',
];

/** `2027-03-31` → `31 Mar 2027`. */
export function dayLabel(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(day)) return day;
  return `${Number(day.slice(8, 10))} ${t(MONTHS[monthNumber(day) - 1])} ${day.slice(0, 4)}`;
}

export interface DateSheetProps {
  visible: boolean;
  title: string;
  /** `yyyy-MM-dd`, or empty for none yet (the calendar opens on `today`). */
  value: string;
  min?: string;
  max?: string;
  today: string;
  onDone: (day: string) => void;
  onCancel: () => void;
  /** Offers "No date" (an optional field). */
  onClear?: () => void;
  testID?: string;
}

const NAV_ICON = 20;

export function DateSheet({
  visible,
  title,
  value,
  min,
  max,
  today,
  onDone,
  onCancel,
  onClear,
  testID,
}: DateSheetProps) {
  const { tokens } = useTheme();
  const [picked, setPicked] = useState(value || today);
  const [month, setMonth] = useState(monthOf(value || today));

  useEffect(() => {
    if (visible) {
      setPicked(value || today);
      setMonth(monthOf(value || today));
    }
  }, [visible, value, today]);

  const inRange = (day: string) => (!min || day >= min) && (!max || day <= max);
  const title2 = `${t(MONTHS[monthNumber(month) - 1])} ${yearOf(month)}`;

  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      testID={testID}
    >
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: tokens.space.sm }}>
        <IconButton
          icon="yearBack"
          size={NAV_ICON}
          label={t('date.previousYear')}
          onPress={() => setMonth(addMonths(month, -12))}
          testID={testID ? `${testID}-year-back` : undefined}
        />
        <IconButton
          icon="monthBack"
          size={NAV_ICON}
          label={t('date.previousMonth')}
          onPress={() => setMonth(addMonths(month, -1))}
          testID={testID ? `${testID}-month-back` : undefined}
        />
        <AppText style={{ flex: 1 }} align="center" testID={testID ? `${testID}-month` : undefined}>
          {title2}
        </AppText>
        <IconButton
          icon="monthNext"
          size={NAV_ICON}
          label={t('date.nextMonth')}
          onPress={() => setMonth(addMonths(month, 1))}
          testID={testID ? `${testID}-month-next` : undefined}
        />
        <IconButton
          icon="yearNext"
          size={NAV_ICON}
          label={t('date.nextYear')}
          onPress={() => setMonth(addMonths(month, 12))}
          testID={testID ? `${testID}-year-next` : undefined}
        />
      </View>
      <View style={{ flexDirection: 'row', marginTop: tokens.space.sm }}>
        {WEEKDAYS.map((id) => (
          <AppText
            key={id}
            variant="secondary"
            color="textSecondary"
            align="center"
            style={{ flex: 1 }}
          >
            {t(id)}
          </AppText>
        ))}
      </View>
      {monthGrid(month).map((week, w) => (
        <View key={w} style={{ flexDirection: 'row' }}>
          {week.map((day, d) => {
            if (!day) return <View key={d} style={{ flex: 1, height: MIN_TOUCH }} />;
            const enabled = inRange(day);
            const selected = day === picked;
            return (
              <Pressable
                key={day}
                accessibilityRole="button"
                accessibilityLabel={dayLabel(day)}
                accessibilityState={{ selected, disabled: !enabled }}
                disabled={!enabled}
                onPress={() => setPicked(day)}
                style={{
                  flex: 1,
                  height: MIN_TOUCH,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                testID={testID ? `${testID}-day-${day}` : undefined}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: selected ? tokens.color.brand : 'transparent',
                    borderWidth: day === today && !selected ? 1 : 0,
                    borderColor: tokens.color.brand,
                  }}
                >
                  <AppText color={selected ? 'textInverse' : enabled ? 'textPrimary' : 'textMuted'}>
                    {String(Number(day.slice(8, 10)))}
                  </AppText>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
      <View style={{ marginTop: tokens.space.md, gap: tokens.space.sm }}>
        <PrimaryButton
          label={t('date.done', { day: dayLabel(picked) })}
          onPress={() => onDone(picked)}
          disabled={!inRange(picked)}
          testID={testID ? `${testID}-done` : undefined}
        />
        {onClear ? (
          <TextButton
            label={t('date.clear')}
            onPress={onClear}
            testID={testID ? `${testID}-clear` : undefined}
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}
