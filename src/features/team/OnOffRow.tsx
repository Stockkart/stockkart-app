/**
 * A row with a switch at its end: the label, a line under it, and on / off. The whole row is the
 * touch target; TalkBack reads it as a switch with its state.
 */
import { Pressable, View } from 'react-native';

import { AppText, MIN_TOUCH } from '../../components';
import { useTheme } from '../../theme';

const TRACK_W = 46;
const TRACK_H = 28;
const KNOB = 22;

export function OnOffRow({
  label,
  line,
  value,
  onChange,
  disabled = false,
  last = false,
  testID,
}: {
  label: string;
  line?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  last?: boolean;
  testID?: string;
}) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={line ? `${label}. ${line}` : label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: tokens.space.md,
        minHeight: MIN_TOUCH + 8,
        paddingHorizontal: tokens.space.md,
        paddingVertical: tokens.space.sm + 2,
        opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        ...(last ? {} : { borderBottomWidth: 1, borderBottomColor: tokens.color.borderDefault }),
      })}
      testID={testID}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText>{label}</AppText>
        {line ? (
          <AppText variant="secondary" color="textSecondary">
            {line}
          </AppText>
        ) : null}
      </View>
      <View
        style={{
          width: TRACK_W,
          height: TRACK_H,
          borderRadius: TRACK_H / 2,
          padding: (TRACK_H - KNOB) / 2,
          alignItems: value ? 'flex-end' : 'flex-start',
          backgroundColor: value ? tokens.color.brand : tokens.color.borderStrong,
        }}
        testID={testID ? `${testID}-track` : undefined}
      >
        <View
          style={{
            width: KNOB,
            height: KNOB,
            borderRadius: KNOB / 2,
            backgroundColor: tokens.color.bgElevated,
          }}
        />
      </View>
    </Pressable>
  );
}
