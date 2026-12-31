/**
 * A form row that opens a sheet (a date, a unit, a vendor): label above, the chosen value (or the
 * placeholder) in an outlined box with a trailing icon, an error or helper line under it. The same
 * shell and box as `FormField` (`fieldParts.tsx`), so the two line up side by side.
 *
 * A long value wraps inside the box (the box grows) and always keeps a gap before the icon.
 */
import type { Ref } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { talkbackLabel } from './a11y';
import { AppText } from './AppText';
import { fieldBox, FieldShell } from './fieldParts';
import { Icon, type IconName } from './Icon';

export interface PickerFieldProps {
  label: string;
  value: string;
  placeholder: string;
  onPress: () => void;
  /** The trailing glyph: `chevronDown` by default (it opens a sheet); `calendar` for a date. */
  icon?: IconName;
  error?: string;
  helper?: string;
  /** Room kept for this many label lines, so two fields in a row stay level. */
  labelMinLines?: number;
  /** Taps are ignored and the box dims. */
  disabled?: boolean;
  /** The field's outer view, to scroll to it (`useFormErrors` passes this). */
  anchorRef?: Ref<View>;
  testID?: string;
}

const PICKER_ICON = 18;

export function PickerField({
  label,
  value,
  placeholder,
  onPress,
  icon = 'chevronDown',
  error,
  helper,
  labelMinLines,
  disabled = false,
  anchorRef,
  testID,
}: PickerFieldProps) {
  const { tokens } = useTheme();
  return (
    <FieldShell
      label={label}
      labelMinLines={labelMinLines}
      error={error}
      helper={helper}
      labelHidden
      anchorRef={anchorRef}
      testID={testID}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={talkbackLabel(`${label}: ${value || placeholder}`, error ?? helper)}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => ({
          ...fieldBox(tokens, { error: Boolean(error) }),
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: tokens.space.md,
          paddingVertical: tokens.space.sm,
          opacity: disabled ? 0.6 : pressed ? 0.85 : 1,
        })}
        testID={testID ? `${testID}-button` : undefined}
      >
        <AppText
          style={{ flex: 1, minWidth: 0, marginRight: tokens.space.sm }}
          color={value ? 'textPrimary' : 'textMuted'}
          testID={testID ? `${testID}-value` : undefined}
        >
          {value || placeholder}
        </AppText>
        <Icon name={icon} size={PICKER_ICON} color="textSecondary" />
      </Pressable>
    </FieldShell>
  );
}
