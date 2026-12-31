/**
 * The offer to open My Plan when the shop's plan or trial has ended. The client reports the
 * plan-expired 402 (`planExpiry.ts`); this sheet, mounted once under the signed-in navigator,
 * opens on the first one and not again until another shop is opened (the navigator remounts per
 * shop). The screen whose call failed still shows the server's sentence.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { AppText, BottomSheet, PrimaryButton, TextButton } from '../../components';
import { t } from '../../i18n';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { planExpirySignal, type PlanExpirySignal } from './planExpiry';

export function PlanExpiredSheet({ signal = planExpirySignal }: { signal?: PlanExpirySignal }) {
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [visible, setVisible] = useState(false);
  const shown = useRef(false);

  useEffect(
    () =>
      signal.subscribe(() => {
        if (shown.current) return;
        shown.current = true;
        setVisible(true);
      }),
    [signal],
  );

  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('planExpired.notNow')}
      onClose={() => setVisible(false)}
      testID="plan-expired-sheet"
    >
      <AppText variant="heading" accessibilityRole="header">
        {t('planExpired.title')}
      </AppText>
      <AppText color="textSecondary" style={{ marginTop: tokens.space.sm }}>
        {t('planExpired.line')}
      </AppText>
      <View style={{ marginTop: tokens.space.lg, gap: tokens.space.sm }}>
        <PrimaryButton
          label={t('planExpired.open')}
          onPress={() => {
            setVisible(false);
            navigation.navigate('MyPlan');
          }}
          testID="plan-expired-open"
        />
        <TextButton
          label={t('planExpired.notNow')}
          onPress={() => setVisible(false)}
          testID="plan-expired-later"
        />
      </View>
    </BottomSheet>
  );
}
