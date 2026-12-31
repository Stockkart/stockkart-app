/**
 * Which shop to work in, for an account in several shops (`GET /users/me/shops`). Shown after
 * sign in, and from More → Switch shop (then a back arrow returns to the shop that was open).
 * Also the place a failed shop load shows its error with Retry.
 */
import { View } from 'react-native';

import { useServices, useSession } from '../../app/services';
import {
  AppText,
  ListCard,
  ListRow,
  Notice,
  Screen,
  SecondaryButton,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useTheme } from '../../theme';
import { roleLabel } from '../more/roles';
import { InvitationsForYou } from '../team/MyInvitationsScreen';

export function ShopPickerScreen() {
  const { session } = useServices();
  const state = useSession();
  const { tokens } = useTheme();

  if (state.phase !== 'pickShop') {
    return (
      <Screen title={t('shops.title')} testID="shops-loading">
        <SkeletonList rows={3} testID="shops-skeleton" />
      </Screen>
    );
  }

  const failure = state.error ? errorText(state.error) : null;
  const back = state.current ? () => session.keepCurrentShop() : undefined;

  return (
    <Screen
      title={t('shops.title')}
      onBack={back}
      backTestID="shops-back"
      scroll
      testID="shops"
      footer={
        state.current ? null : (
          <SecondaryButton
            label={t('common.signOut')}
            icon="logout"
            onPress={() => void session.signOut()}
            testID="shops-sign-out"
          />
        )
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <AppText color="textSecondary">{t('shops.pick')}</AppText>
        {failure ? (
          <Notice
            tone="danger"
            title={failure.title}
            line={failure.line}
            action={{
              label: t('common.retry'),
              icon: 'refresh',
              onPress: () => void session.showShops(),
            }}
            testID="shops-error"
          />
        ) : null}
        {state.shops.length > 0 ? (
          <ListCard>
            {state.shops.map((shop, i) => (
              <ListRow
                key={shop.shopId}
                icon="store"
                label={shop.shopName}
                line={
                  state.current?.shopId === shop.shopId
                    ? t('shops.current', { role: roleLabel(shop.role) })
                    : roleLabel(shop.role)
                }
                onPress={() => void session.chooseShop(shop)}
                last={i === state.shops.length - 1}
                testID={`shops-row-${shop.shopId}`}
              />
            ))}
          </ListCard>
        ) : null}
        <InvitationsForYou />
      </View>
    </Screen>
  );
}

/** Signed in, but the account belongs to no shop yet. */
export function NoShopScreen() {
  const { session, openUrl, webUrl } = useServices();
  const { tokens } = useTheme();
  return (
    <Screen title={t('noShop.title')} testID="no-shop">
      <View style={{ gap: tokens.space.md }}>
        <Notice
          tone="info"
          title={t('noShop.line')}
          action={{
            label: t('noShop.openWeb'),
            icon: 'external',
            onPress: () => openUrl(`${webUrl}/dashboard/shops`),
          }}
          testID="no-shop-notice"
        />
        <InvitationsForYou />
        <SecondaryButton
          label={t('common.retry')}
          icon="refresh"
          onPress={() => void session.showShops()}
          testID="no-shop-retry"
        />
        <SecondaryButton
          label={t('common.signOut')}
          icon="logout"
          onPress={() => void session.signOut()}
          testID="no-shop-sign-out"
        />
      </View>
    </Screen>
  );
}

/** The first frame while the stored session is read, and while shops load. */
export function StartingScreen() {
  return (
    <Screen testID="starting">
      <SkeletonList rows={3} testID="starting-skeleton" />
    </Screen>
  );
}
