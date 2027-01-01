/**
 * The shift choice both "give a shift" screens share: the shop's shifts and "Shop hours" as rows
 * (the chosen one ticked), and the day the change starts from, picked on the calendar.
 */
import { useState } from 'react';
import { View } from 'react-native';

import { AppText, DateSheet, dayLabel, ListCard, ListRow, PickerField } from '../../../components';
import { t } from '../../../i18n';
import { todayIst } from '../../../lib/today';
import { useTheme } from '../../../theme';
import type { ShiftOption } from './hours';

export function ShiftPicker({
  options,
  shiftId,
  onShift,
  from,
  onFrom,
  testID,
}: {
  options: readonly ShiftOption[];
  /** '' = the shop's hours. */
  shiftId: string;
  onShift: (id: string) => void;
  from: string;
  onFrom: (day: string) => void;
  testID: string;
}) {
  const { tokens } = useTheme();
  const [picking, setPicking] = useState(false);
  return (
    <View style={{ gap: tokens.space.sm }}>
      <ListCard testID={`${testID}-options`}>
        {options.map((option, i) => (
          <ListRow
            key={option.id}
            icon={option.id === shiftId ? 'check' : 'clock'}
            label={option.label}
            line={option.line || undefined}
            onPress={() => onShift(option.id)}
            accessibilityLabel={
              option.id === shiftId
                ? t('staffPersonShift.chosen', { shift: option.label })
                : option.label
            }
            last={i === options.length - 1}
            testID={`${testID}-option-${option.id || 'shop'}`}
          />
        ))}
      </ListCard>
      {options.length === 1 ? (
        <AppText color="textSecondary" testID={`${testID}-no-shifts`}>
          {t('staffPersonShift.noShifts')}
        </AppText>
      ) : null}
      <PickerField
        label={t('staffPersonShift.from')}
        value={dayLabel(from)}
        placeholder={t('staffPersonShift.from')}
        icon="calendar"
        helper={t('staffPersonShift.fromHelper')}
        onPress={() => setPicking(true)}
        testID={`${testID}-from`}
      />
      <DateSheet
        visible={picking}
        title={t('staffPersonShift.from')}
        value={from}
        today={todayIst()}
        onDone={(day) => {
          onFrom(day);
          setPicking(false);
        }}
        onCancel={() => setPicking(false)}
        testID={`${testID}-from-sheet`}
      />
    </View>
  );
}
