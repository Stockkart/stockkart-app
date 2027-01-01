/**
 * The switch for the new-order sound, for the screen that calls `useNewOrderSound` (the desktop
 * keeps it on the board): one row that says whether it is on and flips it.
 */
import { Pressable, View } from 'react-native';

import { AppText, Icon, MIN_TOUCH } from '../../../components';
import { t } from '../../../i18n';
import { useTheme } from '../../../theme';

export interface NewOrderSoundToggleProps {
  soundOn: boolean;
  onChange: (on: boolean) => void;
  testID?: string;
}

export function NewOrderSoundToggle({
  soundOn,
  onChange,
  testID = 'new-order-sound',
}: NewOrderSoundToggleProps) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: soundOn }}
      accessibilityLabel={soundOn ? t('cafeSound.on') : t('cafeSound.off')}
      accessibilityHint={t('cafeSound.hint')}
      onPress={() => onChange(!soundOn)}
      style={({ pressed }) => ({
        minHeight: MIN_TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        gap: tokens.space.sm,
        opacity: pressed ? 0.7 : 1,
      })}
      testID={testID}
    >
      <Icon name="bell" size={20} color={soundOn ? 'brand' : 'textSecondary'} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText color={soundOn ? 'textPrimary' : 'textSecondary'}>
          {soundOn ? t('cafeSound.on') : t('cafeSound.off')}
        </AppText>
      </View>
    </Pressable>
  );
}
