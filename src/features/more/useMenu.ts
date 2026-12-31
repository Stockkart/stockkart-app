/**
 * The phone's menu for the shop in use and this user: `featureMap.phoneMenu` with the pages the
 * server would refuse left out (a module that is off, a plan without the feature), like the web. A
 * gated page waits hidden until the access has loaded. The Menu tab, Home's shortcuts and the
 * shortcut chooser all read this, so they never disagree about what can be opened.
 */
import { useMemo } from 'react';

import { useServices, useShop } from '../../app/services';
import { useShopDataIfAny } from '../../app/shopData';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { phoneMenu, type EntryScreen, type PhoneEntry, type PhoneMenu } from '../featureMap';
import { pageOpens } from '../reports/reportAccess';

export function useMenu(): PhoneMenu {
  const { client } = useServices();
  const shop = useShop();
  const shopData = useShopDataIfAny();
  const access = shopData?.state.status === 'ready' ? shopData.state.data.access : null;
  const plan = useLoad(() => client.planEntitlements(), [client, shop.shopId]);
  const entitlements =
    plan.state.status === 'ready'
      ? plan.state.data
      : plan.state.status === 'failed'
      ? null
      : undefined;
  return useMemo(
    () => phoneMenu(shop.verticalId, (page) => pageOpens(page, access, entitlements)),
    [shop.verticalId, access, entitlements],
  );
}

/** Opens a menu entry: its screen (with the params the map gives), or its tab. */
export function openEntry(navigation: RootNavigation, entry: PhoneEntry): void {
  if (entry.target.kind === 'tab') {
    navigation.navigate('Main', { screen: entry.target.tab });
    return;
  }
  const go = navigation.navigate as (screen: EntryScreen, params?: object) => void;
  if (entry.target.params) go(entry.target.screen, entry.target.params);
  else go(entry.target.screen);
}
