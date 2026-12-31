/**
 * Shop profile (the web's Profile page, Shop tab): name, tagline, type, contact, tax ids and
 * address from `GET /shops/active-shop`, with Edit for the owner (tagline and address only; name,
 * contact and tax ids are read-only, as on the web). The other Profile tabs are layout editors,
 * invoice numbering and rate rules: one "Open on computer" row.
 *
 * The server lets any member save the profile; the phone shows Edit to the owner only.
 */
import { useNavigation } from '@react-navigation/native';

import { useServices, useShop } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  ListCard,
  ListRow,
  Notice,
  RefreshScroll,
  Screen,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { webLink } from '../featureMap';
import { detailRows, shopKindLine } from './profileView';

/** Whether this user may edit the profile on the phone. */
export function canEditProfile(owner: boolean | undefined, role: string): boolean {
  return owner ?? role.toUpperCase() === 'OWNER';
}

export function ShopProfileScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client, openUrl, webUrl } = useServices();
  const shop = useShop();
  const shopData = useShopData();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(() => client.activeShop(), [client, shop.shopId]);
  useFocusReload(reload);
  const owner = shopData.state.status === 'ready' ? shopData.state.data.access.owner : undefined;
  const canEdit = canEditProfile(owner, shop.role);
  const detail = state.data;
  const failure = state.status === 'failed' ? errorText(state.error) : null;

  return (
    <Screen
      title={t('profile.title')}
      onBack={() => navigation.goBack()}
      backTestID="profile-back"
      testID="profile"
      action={
        canEdit && detail
          ? {
              icon: 'edit',
              label: t('profile.edit'),
              onPress: () => navigation.navigate('EditShopProfile'),
              testID: 'profile-edit',
            }
          : undefined
      }
    >
      <RefreshScroll refreshing={refreshing} onRefresh={reload} testID="profile-list">
        {failure ? (
          <Notice
            tone="danger"
            title={failure.title}
            line={failure.line}
            action={
              failure.retry
                ? { label: t('common.retry'), icon: 'refresh', onPress: reload }
                : undefined
            }
            testID="profile-error"
          />
        ) : null}
        {!detail ? (
          failure ? null : (
            <SkeletonList rows={5} testID="profile-loading" />
          )
        ) : (
          <>
            <Card testID="profile-head">
              <AppText variant="heading">{detail.name}</AppText>
              {detail.tagline?.trim() ? (
                <AppText color="textSecondary" testID="profile-tagline">
                  {detail.tagline.trim()}
                </AppText>
              ) : null}
              {shopKindLine(detail) ? (
                <AppText
                  variant="secondary"
                  color="textSecondary"
                  style={{ marginTop: tokens.space.xs }}
                >
                  {shopKindLine(detail)}
                </AppText>
              ) : null}
            </Card>
            <ListCard>
              {detailRows(detail).map((row, i, rows) => (
                <ListRow
                  key={row.key}
                  label={row.label}
                  line={row.value}
                  last={i === rows.length - 1}
                  testID={`profile-row-${row.key}`}
                />
              ))}
            </ListCard>
            {!canEdit ? (
              <AppText variant="secondary" color="textSecondary">
                {t('profile.ownerEdits')}
              </AppText>
            ) : null}
            <ListCard>
              <ListRow
                icon="document"
                label={t('profile.printSettings')}
                line={t('profile.printSettingsLine')}
                onPress={() => navigation.navigate('InvoiceSettings')}
                testID="profile-print-settings"
              />
              <ListRow
                icon="computer"
                label={t('profile.onComputer')}
                line={t('profile.onComputerLine')}
                onPress={() => openUrl(webLink(webUrl, { path: '/dashboard/profile' }))}
                last
                testID="profile-web"
              />
            </ListCard>
          </>
        )}
      </RefreshScroll>
    </Screen>
  );
}
