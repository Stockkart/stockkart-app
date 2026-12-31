/**
 * A time of day typed as 24-hour `09:30` (the Team app's way): the number keyboard, the colon put
 * in while typing, and the same time in words under the box ("9:30 am") so a wrong hour is seen
 * before saving. The value is the text in the box; the screen checks it with `normaliseTime`
 * (`timeInput.ts`) when it saves and shows its message through `error`.
 */
import type { Ref } from 'react';
import type { View } from 'react-native';

import { FormField } from '../../components';
import { t } from '../../i18n';
import { timeOfDayText } from '../../lib/dateText';
import { normaliseTime, typedTime } from './timeInput';

export interface TimeFieldProps {
  label: string;
  /** The text in the box (`09:30`, or half typed). */
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
  /** Shown under the box when the box is empty (for example "Leave empty if still at work"). */
  helper?: string;
  labelMinLines?: number;
  editable?: boolean;
  anchorRef?: Ref<View>;
  testID?: string;
}

export function TimeField({
  label,
  value,
  onChangeText,
  error,
  helper,
  labelMinLines,
  editable,
  anchorRef,
  testID,
}: TimeFieldProps) {
  const time = normaliseTime(value);
  return (
    <FormField
      label={label}
      value={value}
      onChangeText={(text) => onChangeText(typedTime(text))}
      onBlur={() => {
        if (time && time !== value) onChangeText(time);
      }}
      placeholder={t('staffTime.placeholder')}
      inputMode="numeric"
      keyboardType="number-pad"
      maxLength={5}
      selectTextOnFocus
      error={error}
      helper={time ? timeOfDayText(time) : helper ?? t('staffTime.helper')}
      labelMinLines={labelMinLines}
      editable={editable}
      anchorRef={anchorRef}
      testID={testID}
    />
  );
}

/** The message for a time box: nothing when it holds a time (or is empty and may be). */
export function timeProblem(value: string, required = false): string | undefined {
  const time = normaliseTime(value);
  if (time === null || (required && time === '')) return t('staffTime.bad');
  return undefined;
}
