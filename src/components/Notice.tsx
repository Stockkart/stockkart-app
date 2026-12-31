/**
 * A tinted card that tells the user something: a refusal, "can't reach StockKart", "cafe billing is
 * on the computer". Leading icon in the tone colour, title in `textPrimary`, optional second line in
 * `textSecondary`, optional action button.
 */
import { View } from 'react-native';

import { useTheme, type ColorToken } from '../theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { SecondaryButton } from './SecondaryButton';

export type NoticeTone = 'info' | 'warning' | 'danger' | 'success';

export interface NoticeProps {
  title: string;
  line?: string;
  tone?: NoticeTone;
  icon?: IconName;
  action?: { label: string; onPress: () => void; icon?: IconName };
  testID?: string;
}

const TINT: Record<NoticeTone, ColorToken> = {
  info: 'brandSoft',
  warning: 'warningSoft',
  danger: 'dangerSoft',
  success: 'successSoft',
};

const INK: Record<NoticeTone, ColorToken> = {
  info: 'brand',
  warning: 'warning',
  danger: 'danger',
  success: 'success',
};

const GLYPH: Record<NoticeTone, IconName> = {
  info: 'info',
  warning: 'warning',
  danger: 'cross',
  success: 'check',
};

/** The icon's size. */
const NOTICE_ICON = 22;

export function Notice({ title, line, tone = 'info', icon, action, testID }: NoticeProps) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        backgroundColor: tokens.color[TINT[tone]],
        borderRadius: tokens.radius.card,
        padding: tokens.space.md,
        gap: tokens.space.sm,
      }}
      accessibilityRole="alert"
      testID={testID}
    >
      <View style={{ flexDirection: 'row', gap: tokens.space.sm, alignItems: 'flex-start' }}>
        <Icon name={icon ?? GLYPH[tone]} size={NOTICE_ICON} color={INK[tone]} />
        <View style={{ flex: 1, gap: tokens.space.xs }}>
          <AppText>{title}</AppText>
          {line ? (
            <AppText variant="secondary" color="textSecondary">
              {line}
            </AppText>
          ) : null}
        </View>
      </View>
      {action ? (
        <SecondaryButton
          label={action.label}
          onPress={action.onPress}
          icon={action.icon}
          testID={testID ? `${testID}-action` : undefined}
        />
      ) : null}
    </View>
  );
}
