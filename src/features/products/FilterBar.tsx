/**
 * The one row under the search box: "Filter", the sort, then a chip for each filter the user
 * added (the web's rule: the row starts with nothing but Add filter and Sort). A chip opens its
 * filter when tapped and has its own × to remove it. The row scrolls sideways; nothing wraps.
 */
import { Pressable, ScrollView, View } from 'react-native';

import { AppText, Icon, MIN_TOUCH, type IconName } from '../../components';
import { useTheme } from '../../theme';

export interface FilterPill {
  key: string;
  label: string;
  icon?: IconName;
  /** An added filter: drawn with the brand outline. */
  active?: boolean;
  onPress: () => void;
  /** Shows the × that removes the filter. */
  onRemove?: () => void;
  removeLabel?: string;
  testID?: string;
}

const PILL_ICON = 18;
const REMOVE_ICON = 16;

export function FilterBar({
  pills,
  label,
  testID,
}: {
  pills: readonly FilterPill[];
  /** TalkBack name of the row. */
  label: string;
  testID?: string;
}) {
  const { tokens } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityLabel={label}
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ flexDirection: 'row', alignItems: 'stretch', gap: tokens.space.sm }}
      testID={testID}
    >
      {pills.map((pill) => (
        <View
          key={pill.key}
          style={{
            minHeight: MIN_TOUCH,
            flexDirection: 'row',
            alignItems: 'stretch',
            borderRadius: tokens.radius.pill,
            borderWidth: 1,
            borderColor: pill.active ? tokens.color.brand : tokens.color.borderStrong,
            backgroundColor: tokens.color.bgElevated,
            overflow: 'hidden',
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={pill.label}
            onPress={pill.onPress}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: tokens.space.xs,
              paddingLeft: tokens.space.md,
              paddingRight: pill.onRemove ? tokens.space.xs : tokens.space.md,
              opacity: pressed ? 0.7 : 1,
            })}
            testID={pill.testID}
          >
            {pill.icon ? <Icon name={pill.icon} size={PILL_ICON} color="textPrimary" /> : null}
            <AppText>{pill.label}</AppText>
          </Pressable>
          {pill.onRemove ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={pill.removeLabel ?? pill.label}
              onPress={pill.onRemove}
              style={({ pressed }) => ({
                minWidth: MIN_TOUCH - tokens.space.sm,
                alignItems: 'center',
                justifyContent: 'center',
                paddingRight: tokens.space.xs,
                opacity: pressed ? 0.7 : 1,
              })}
              testID={pill.testID ? `${pill.testID}-remove` : undefined}
            >
              <Icon name="close" size={REMOVE_ICON} color="textSecondary" />
            </Pressable>
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

/** One tick-able row of a filter list: a box, the value, and the server's count at the right. */
export function CheckRow({
  label,
  count,
  checked,
  onPress,
  last = false,
  testID,
}: {
  label: string;
  /** The server's count text; absent when it sent none. */
  count?: string;
  checked: boolean;
  onPress: () => void;
  last?: boolean;
  testID?: string;
}) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={count ? `${label}, ${count}` : label}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: MIN_TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        gap: tokens.space.md,
        paddingVertical: tokens.space.sm,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: tokens.color.borderDefault,
        opacity: pressed ? 0.7 : 1,
      })}
      testID={testID}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 6,
          borderWidth: checked ? 0 : 2,
          borderColor: tokens.color.borderStrong,
          backgroundColor: checked ? tokens.color.brand : tokens.color.bgElevated,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <Icon name="check" size={18} color="textInverse" /> : null}
      </View>
      <AppText style={{ flex: 1, minWidth: 0 }}>{label}</AppText>
      {count ? (
        <AppText variant="secondary" color="textSecondary">
          {count}
        </AppText>
      ) : null}
    </Pressable>
  );
}
