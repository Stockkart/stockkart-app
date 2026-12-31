/**
 * A form row that opens a sheet (a date, a unit, a vendor): label above, the chosen value (or the
 * placeholder) in an outlined box with a chevron, an error line under it. 56 dp tall like a field.
 */
import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { INPUT_HEIGHT } from './layout';

export interface PickerFieldProps {
  label: string;
  value: string;
  placeholder: string;
  onPress: () => void;
  icon?: IconName;
  error?: string;
  helper?: string;
  testID?: string;
}

export function PickerField({
  label,
  value,
  placeholder,
  onPress,
  icon = 'chevron',
  error,
  helper,
  testID,
}: PickerFieldProps) {
  const { tokens } = useTheme();
  return (
    <View style={{ marginBottom: tokens.space.md, gap: tokens.space.xs }} testID={testID}>
      <AppText variant="secondary" color="textSecondary">
        {label}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || placeholder}`}
        onPress={onPress}
        style={({ pressed }) => ({
          minHeight: INPUT_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: tokens.space.md,
          borderRadius: tokens.radius.field,
          borderWidth: error ? 2 : 1,
          borderColor: error ? tokens.color.danger : tokens.color.borderStrong,
          backgroundColor: tokens.color.bgElevated,
          opacity: pressed ? 0.85 : 1,
        })}
        testID={testID ? `${testID}-button` : undefined}
      >
        <AppText
          style={{ flex: 1 }}
          color={value ? 'textPrimary' : 'textMuted'}
          testID={testID ? `${testID}-value` : undefined}
        >
          {value || placeholder}
        </AppText>
        <Icon name={icon} size={18} color="textSecondary" />
      </Pressable>
      {error ? (
        <AppText variant="secondary" color="danger" testID={testID ? `${testID}-error` : undefined}>
          {error}
        </AppText>
      ) : helper ? (
        <AppText variant="secondary" color="textSecondary">
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}
