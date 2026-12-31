/**
 * A group of pills to pick one of a few options (payment method, GST rate, a list filter). The
 * chosen one is filled `brand` with `textInverse`; the others are outlined. Every pill is at least
 * 48 dp tall and all pills of a group are the same height.
 *
 * Layouts:
 * - `wrap` (default): pills keep their own width and wrap onto more rows, left-aligned. No pill
 *   stretches, so a last pill alone on its row looks like the others.
 * - `scroll`: one row that scrolls sideways; for a filter row above a list.
 * - `fill`: one row, every pill the same width across the whole row; for two or three short
 *   options ("Cash", "Online"). Do not use it for more than three.
 */
import { Pressable, ScrollView, View } from 'react-native';

import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { MIN_TOUCH } from './layout';

export interface Choice<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

export type ChoiceChipsLayout = 'wrap' | 'scroll' | 'fill';

export interface ChoiceChipsProps<T extends string> {
  choices: readonly Choice<T>[];
  value: T | null;
  onChange: (value: T) => void;
  /** TalkBack name of the group ("Payment"). */
  label: string;
  /** `wrap` (default), `scroll` (one row that scrolls sideways) or `fill` (equal widths). */
  layout?: ChoiceChipsLayout;
  testID?: string;
}

const CHOICE_ICON = 18;

export function ChoiceChips<T extends string>({
  choices,
  value,
  onChange,
  label,
  layout = 'wrap',
  testID,
}: ChoiceChipsProps<T>) {
  const { tokens } = useTheme();
  const pills = choices.map((choice) => {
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
          ...(layout === 'fill' ? { flex: 1, minWidth: 0 } : { flexGrow: 0, flexShrink: 0 }),
          ...(layout === 'wrap' ? { maxWidth: '100%' as const, flexShrink: 1 } : {}),
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: tokens.space.xs,
          paddingHorizontal: layout === 'fill' ? tokens.space.sm : tokens.space.md,
          paddingVertical: tokens.space.xs,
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
        <AppText
          color={selected ? 'textInverse' : 'textPrimary'}
          align="center"
          style={{ flexShrink: 1 }}
        >
          {choice.label}
        </AppText>
      </Pressable>
    );
  });

  if (layout === 'scroll') {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{
          flexDirection: 'row',
          alignItems: 'stretch',
          gap: tokens.space.sm,
        }}
        testID={testID}
      >
        {pills}
      </ScrollView>
    );
  }

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        flexWrap: layout === 'wrap' ? 'wrap' : 'nowrap',
        alignItems: 'stretch',
        gap: tokens.space.sm,
      }}
      testID={testID}
    >
      {pills}
    </View>
  );
}
