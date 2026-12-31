/**
 * A row of pills to pick one of a few options (payment method, theme). The chosen one is filled
 * `brand` with `textInverse`; the others are outlined. Each pill is at least 48 dp tall.
 */
import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { MIN_TOUCH } from './layout';

export interface Choice<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

export interface ChoiceChipsProps<T extends string> {
  choices: readonly Choice<T>[];
  value: T | null;
  onChange: (value: T) => void;
  /** TalkBack name of the group ("Payment"). */
  label: string;
  testID?: string;
}

const CHOICE_ICON = 18;

export function ChoiceChips<T extends string>({
  choices,
  value,
  onChange,
  label,
  testID,
}: ChoiceChipsProps<T>) {
  const { tokens } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}
      testID={testID}
    >
      {choices.map((choice) => {
        const selected = choice.value === value;
        return (
          <Pressable
            key={choice.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={choice.label}
            onPress={() => onChange(choice.value)}
            style={({ pressed }) => ({
              minHeight: MIN_TOUCH,
              flexGrow: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: tokens.space.xs,
              paddingHorizontal: tokens.space.md,
              borderRadius: tokens.radius.pill,
              borderWidth: 1,
              borderColor: selected ? tokens.color.brand : tokens.color.borderStrong,
              backgroundColor: selected ? tokens.color.brand : tokens.color.bgElevated,
              opacity: pressed ? 0.85 : 1,
            })}
            testID={testID ? `${testID}-${choice.value}` : undefined}
          >
            {choice.icon ? (
              <Icon
                name={choice.icon}
                size={CHOICE_ICON}
                color={selected ? 'textInverse' : 'textPrimary'}
              />
            ) : null}
            <AppText color={selected ? 'textInverse' : 'textPrimary'}>{choice.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
