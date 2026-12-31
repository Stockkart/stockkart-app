/**
 * The search box of Sell and Products: a search glyph, the input, a clear button while there is
 * text, and an optional trailing action (the barcode scanner).
 */
import { Pressable, TextInput, View } from 'react-native';

import { TEXT_SCALING, typeScale, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { IconButton } from './IconButton';
import { INPUT_HEIGHT } from './layout';

export interface SearchFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit?: () => void;
  placeholder: string;
  /** TalkBack name of the input. */
  label: string;
  clearLabel: string;
  action?: { icon: IconName; label: string; onPress: () => void; testID?: string };
  autoFocus?: boolean;
  testID?: string;
}

const SEARCH_ICON = 20;

export function SearchField({
  value,
  onChangeText,
  onSubmit,
  placeholder,
  label,
  clearLabel,
  action,
  autoFocus,
  testID,
}: SearchFieldProps) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: INPUT_HEIGHT,
        borderRadius: tokens.radius.field,
        borderWidth: 1,
        borderColor: tokens.color.borderStrong,
        backgroundColor: tokens.color.bgElevated,
        paddingLeft: tokens.space.md,
      }}
    >
      <Icon name="search" size={SEARCH_ICON} color="textSecondary" />
      <TextInput
        {...TEXT_SCALING}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={tokens.color.textMuted}
        accessibilityLabel={label}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus={autoFocus}
        style={{
          flex: 1,
          paddingHorizontal: tokens.space.sm,
          fontSize: typeScale.body.fontSize,
          fontFamily: typeScale.body.fontFamily,
          color: tokens.color.textPrimary,
        }}
        testID={testID}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          onPress={() => onChangeText('')}
          style={{
            width: 44,
            height: INPUT_HEIGHT,
            alignItems: 'center',
            justifyContent: 'center',
          }}
          testID={testID ? `${testID}-clear` : undefined}
        >
          <Icon name="close" size={SEARCH_ICON} color="textSecondary" />
        </Pressable>
      ) : null}
      {action ? (
        <IconButton
          icon={action.icon}
          size={24}
          color="brand"
          label={action.label}
          onPress={action.onPress}
          testID={action.testID}
        />
      ) : null}
    </View>
  );
}
