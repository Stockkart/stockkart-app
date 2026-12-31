/**
 * Profile: the account actions in one place, opened from the icon at the top of Home and from the
 * Menu's Shop group. The shop in use and the user's role in it, Switch shop, Shop profile, My
 * Plan, the Theme (System / Light / Dark), Sign out (after a confirm) and the app version. These
 * were loose rows of the old More tab; their test ids (`more-shop`, `more-theme`, `more-sign-out`)
 * moved here with them.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { useServices, useSession, useShop } from '../../app/services';
import {
  AppText,
  ChoiceChips,
  ConfirmSheet,
  ListCard,
  ListRow,
  Screen,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme, type ThemeOverride } from '../../theme';
import { roleLabel } from '../more/roles';

const THEMES: readonly Choice<ThemeOverride>[] = [
  { value: 'system', label: t('more.themeSystem') },
  { value: 'light', label: t('more.themeLight') },
  { value: 'dark', label: t('more.themeDark') },
];

export function ProfileScreen() {
  const { session, appVersion, invoices } = useServices();
  const state = useSession();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens, override, setOverride } = useTheme();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const user = state.phase === 'ready' ? state.user : null;

  return (
    <Screen
      title={t('account.title')}
      scroll
      onBack={() => navigation.goBack()}
      backTestID="account-back"
      testID="account"
    >
      <View style={{ gap: tokens.space.md }}>
        <ListCard>
          <ListRow
            icon="store"
            label={shop.shopName}
            line={roleLabel(shop.role)}
            testID="account-shop"
          />
          <ListRow
            icon="person"
            label={user?.name || user?.email || t('common.unnamed')}
            line={user?.name ? user.email : undefined}
            testID="more-user"
          />
          <ListRow
            icon="edit"
            label={t('account.myAccount')}
            line={t('account.myAccountLine')}
            onPress={() => navigation.navigate('MyAccount')}
            last
            testID="account-my-account"
          />
        </ListCard>

        <ListCard>
          <ListRow
            icon="refresh"
            label={t('account.switchShop')}
            onPress={() => void session.showShops()}
            testID="more-shop"
          />
          <ListRow
            icon="edit"
            label={t('profile.title')}
            onPress={() => navigation.navigate('ShopProfile')}
            testID="account-shop-profile"
          />
          <ListRow
            icon="plan"
            label={t('plan.title')}
            onPress={() => navigation.navigate('MyPlan')}
            last
            testID="account-plan"
          />
        </ListCard>

        <View style={{ gap: tokens.space.sm }}>
          <AppText variant="heading" accessibilityRole="header">
            {t('more.theme')}
          </AppText>
          <ChoiceChips
            choices={THEMES}
            value={override}
            onChange={setOverride}
            label={t('more.theme')}
            layout="fill"
            testID="more-theme"
          />
        </View>

        <ListCard>
          <ListRow
            icon="logout"
            label={t('common.signOut')}
            onPress={() => setConfirmSignOut(true)}
            last
            testID="more-sign-out"
          />
        </ListCard>
        <AppText variant="secondary" color="textMuted" align="center" testID="more-version">
          {t('more.version', { version: appVersion })}
        </AppText>
      </View>

      <ConfirmSheet
        visible={confirmSignOut}
        question={t('more.signOutQuestion')}
        explanation={t('more.signOutExplanation')}
        confirmLabel={t('common.signOut')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setConfirmSignOut(false);
          void invoices.clear().catch(() => undefined);
          void session.signOut();
        }}
        onCancel={() => setConfirmSignOut(false)}
        testID="more-sign-out-sheet"
      />
    </Screen>
  );
}
