/**
 * More: the shop and role in use, Switch shop, Theme, then the whole web menu in the web's groups
 * (`featureMap.ts`, minus what the tabs do): a page the phone has opens its screen, the rest open
 * the website. Sign out and the app version are at the bottom.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useServices, useSession, useShop } from '../../app/services';
import { useShopDataIfAny } from '../../app/shopData';
import {
  AppText,
  ChoiceChips,
  ConfirmSheet,
  ListCard,
  ListRow,
  SCREEN_PADDING,
  type Choice,
  type IconName,
} from '../../components';
import { t } from '../../i18n';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme, type ThemeOverride } from '../../theme';
import { menuGroups, webLink, type PhoneScreen } from '../featureMap';
import { pageOpens } from '../reports/reportAccess';
import { roleLabel } from './roles';

const SCREEN_ICON: Record<PhoneScreen, IconName> = {
  // wave 3: contacts and reminders
  Customers: 'person',
  Vendors: 'vendor',
  Reminders: 'bell',
  LowStock: 'warning',
  // wave 1: stock
  StockEntry: 'addStock',
  EntryEstimates: 'document',
  StockCorrections: 'count',
  Barcodes: 'barcode',
  Restock: 'sell',
  // wave 6
  Team: 'team',
  MyInvitations: 'mail',
  MyPlan: 'plan',
  Referrals: 'gift',
  ShopProfile: 'store',
  // --- wave 2: sales ---
  History: 'history',
  ReturnToCustomer: 'returns',
  ReturnToVendor: 'returns',
  SellEstimates: 'document',
  Pricing: 'price',
  // --- wave 4: reports and accounting ---
  Analytics: 'trend',
  VendorMoney: 'vendor',
  CustomerMoney: 'person',
  StockValue: 'products',
  Books: 'document',
  Journal: 'document',
  Ledger: 'receipt',
  TrialBalance: 'count',
  GstReturns: 'receipt',
  // wave 5: staff
  StaffPeople: 'staff',
  StaffToday: 'clock',
  StaffRequests: 'inbox',
  StaffSalaries: 'salary',
  StaffAdvances: 'payment',
  StaffNotices: 'notice',
  StaffSettings: 'settings',
  // --- wave 7: cafe ---
  CafeSoldOut: 'dish',
  CafeTables: 'table',
  CafeCount: 'count',
  CafeThrowAway: 'waste',
};

const THEMES: readonly Choice<ThemeOverride>[] = [
  { value: 'system', label: t('more.themeSystem') },
  { value: 'light', label: t('more.themeLight') },
  { value: 'dark', label: t('more.themeDark') },
];

export function MoreScreen() {
  const { session, openUrl, webUrl, appVersion, invoices, client } = useServices();
  const state = useSession();
  const shop = useShop();
  const { tokens, override, setOverride } = useTheme();
  const insets = useSafeAreaInsets();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const user = state.phase === 'ready' ? state.user : null;
  const navigation = useNavigation<RootNavigation>();
  // A menu page opens its screen, with the start params the map gives (Team's tab).
  const openScreen = (target: { screen: PhoneScreen; params?: Record<string, string> }) => {
    const go = navigation.navigate as (screen: PhoneScreen, params?: object) => void;
    if (target.params) go(target.screen, target.params);
    else go(target.screen);
  };
  // --- wave 4: pages the server would refuse this user (module off, plan without it) are left
  // out, like the web; a gated page waits hidden until the access has loaded. ---
  const shopData = useShopDataIfAny();
  const access = shopData?.state.status === 'ready' ? shopData.state.data.access : null;
  const plan = useLoad(() => client.planEntitlements(), [client, shop.shopId]);
  const entitlements =
    plan.state.status === 'ready'
      ? plan.state.data
      : plan.state.status === 'failed'
      ? null
      : undefined;
  const groups = menuGroups(shop.verticalId, (page) => pageOpens(page, access, entitlements));

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: tokens.color.bgCanvas }}
      contentContainerStyle={{
        paddingTop: insets.top + SCREEN_PADDING,
        paddingHorizontal: SCREEN_PADDING,
        paddingBottom: SCREEN_PADDING,
        gap: tokens.space.md,
      }}
      testID="more"
    >
      <AppText variant="title" accessibilityRole="header">
        {t('more.title')}
      </AppText>

      <ListCard>
        <ListRow
          icon="store"
          label={shop.shopName}
          line={t('more.shopLine', { role: roleLabel(shop.role) })}
          onPress={() => void session.showShops()}
          accessibilityLabel={t('more.switchShopLabel', { shop: shop.shopName })}
          testID="more-shop"
        />
        <ListRow
          icon="person"
          label={user?.name || user?.email || t('common.unnamed')}
          line={user?.name ? user.email : undefined}
          last
          testID="more-user"
        />
      </ListCard>

      <AppText variant="heading" accessibilityRole="header">
        {t('more.theme')}
      </AppText>
      <ChoiceChips
        choices={THEMES}
        value={override}
        onChange={setOverride}
        label={t('more.theme')}
        testID="more-theme"
      />

      {/* wave 5: one entry for all of HR */}
      <ListCard>
        <ListRow
          icon="staff"
          label={t('staff.title')}
          line={t('staff.moreLine')}
          onPress={() => navigation.navigate('StaffHome')}
          last
          testID="more-staff"
        />
      </ListCard>

      {groups.map((group) => (
        <View
          key={group.group}
          style={{ gap: tokens.space.sm }}
          testID={`more-group-${group.group}`}
        >
          <AppText variant="secondary" color="textSecondary">
            {t(group.group)}
          </AppText>
          <ListCard>
            {group.pages.map((page, i) =>
              page.target.kind === 'screen' ? (
                <ListRow
                  key={page.path}
                  icon={SCREEN_ICON[page.target.screen]}
                  label={t(page.label)}
                  onPress={() => page.target.kind === 'screen' && openScreen(page.target)}
                  last={i === group.pages.length - 1}
                  testID={`more-page-${page.path}`}
                />
              ) : (
                <ListRow
                  key={page.path}
                  icon="computer"
                  label={t(page.label)}
                  line={t('more.opensWebsite')}
                  onPress={() => openUrl(webLink(webUrl, page))}
                  accessibilityLabel={t('more.openPage', { page: t(page.label) })}
                  last={i === group.pages.length - 1}
                  testID={`more-page-${page.path}`}
                />
              ),
            )}
          </ListCard>
        </View>
      ))}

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
    </ScrollView>
  );
}
