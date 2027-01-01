/**
 * One on / off choice of a settings card: the question, an optional plain line under it, and the
 * state as an On / Off pill at the end. The whole row is the switch (a full-size target). With no
 * `onChange` it only reads (someone who may not change it).
 */
import { Pressable, View } from 'react-native';

import { AppText, Chip } from '../../../components';
import { t } from '../../../i18n';
import { useTheme } from '../../../theme';

export interface SwitchRowProps {
  label: string;
  line?: string;
  value: boolean;
  onChange?: (value: boolean) => void;
  busy?: boolean;
  /** No divider under the last row of a card. */
  last?: boolean;
  testID: string;
}

export function SwitchRow({ label, line, value, onChange, busy, last, testID }: SwitchRowProps) {
  const { tokens } = useTheme();
  const state = value ? t('cafeQr.on') : t('cafeQr.off');
  const body = (
    <>
      <View style={{ flex: 1, minWidth: 0, gap: tokens.space.xs }}>
        <AppText testID={`${testID}-label`}>{label}</AppText>
        {line ? (
          <AppText variant="secondary" color="textSecondary" testID={`${testID}-line`}>
            {line}
          </AppText>
        ) : null}
      </View>
      <Chip
        label={state}
        tone={value ? 'success' : 'neutral'}
        icon={value ? 'check' : 'close'}
        testID={`${testID}-state`}
      />
    </>
  );
  const frame = {
    minHeight: 56,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: tokens.space.md,
    paddingHorizontal: tokens.space.md,
    paddingVertical: tokens.space.sm + tokens.space.xs,
    ...(last ? {} : { borderBottomWidth: 1, borderBottomColor: tokens.color.borderDefault }),
  };
  if (!onChange) {
    return (
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={`${label}: ${state}`}
        style={frame}
        testID={testID}
      >
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, busy: busy === true }}
      accessibilityLabel={t('cafeQr.switch', { name: label, state })}
      disabled={busy === true}
      onPress={() => onChange(!value)}
      style={({ pressed }) => ({ ...frame, opacity: busy ? 0.5 : pressed ? 0.85 : 1 })}
      testID={testID}
    >
      {body}
    </Pressable>
  );
}
