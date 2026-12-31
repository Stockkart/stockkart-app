/**
 * Restock (the web's Restock page): what to buy so stock lasts the chosen days, worked out by
 * inventory-api from the last 90 days of sales (`GET /inventory/purchase-suggestions`). To buy and
 * Out of stock are grouped by vendor, each group with "Send order" (the share sheet: WhatsApp the
 * order to the vendor, no prices, like the web's Copy); New products have too little history.
 * Quantities are in packs when the product has packs.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Share, View } from 'react-native';

import type { RestockItem } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  EmptyState,
  Notice,
  Screen,
  SecondaryButton,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';

const PERIODS: readonly Choice<string>[] = ['7', '15', '30', '60'].map((d) => ({
  value: d,
  label: t('restock.days', { days: d }),
}));

type Tab = 'buy' | 'out' | 'new';

/** What to buy, in words: "3 packs (36 pieces)" or "12 pieces". */
export function buyText(item: RestockItem): string {
  const base = `${count(item.suggestedQuantity)} ${item.baseUnitLabel ?? ''}`.trim();
  if (item.packSize && item.packSize > 1 && item.suggestedPacks) {
    return `${count(item.suggestedPacks)} ${item.packUnitLabel ?? t('restock.packs')} (${base})`;
  }
  return base;
}

export interface VendorGroup {
  vendor: string;
  items: RestockItem[];
  cost: number;
}

/** Rows grouped by vendor in the server's order (most urgent first); no vendor goes last. */
export function byVendor(items: readonly RestockItem[]): VendorGroup[] {
  const groups = new Map<string, VendorGroup>();
  for (const item of items) {
    const name = item.vendorName?.trim() || t('restock.noVendor');
    const group = groups.get(name) ?? { vendor: name, items: [], cost: 0 };
    group.items.push(item);
    group.cost += item.estimatedCost ?? 0;
    groups.set(name, group);
  }
  const noVendor = t('restock.noVendor');
  return [...groups.values()].sort(
    (a, b) => (a.vendor === noVendor ? 1 : 0) - (b.vendor === noVendor ? 1 : 0),
  );
}

/** The order message for one vendor: shop, vendor, numbered lines, no prices. */
export function orderText(shopName: string, group: VendorGroup): string {
  const lines = group.items.map(
    (item, i) =>
      `${i + 1}. ${item.name ?? ''}${item.companyName ? ` (${item.companyName})` : ''} — ${buyText(
        item,
      )}`,
  );
  return [
    t('restock.orderFrom', { shop: shopName }),
    t('restock.orderTo', { vendor: group.vendor }),
    '',
    ...lines,
  ].join('\n');
}

export function RestockScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const [days, setDays] = useState('30');
  const [tab, setTab] = useState<Tab>('buy');
  const { state, reload } = useLoad(() => client.restock(Number(days)), [client, days]);
  const data = state.data;
  const items = (data?.items ?? []).filter((i) =>
    tab === 'new'
      ? i.status === 'TOO_NEW'
      : tab === 'out'
      ? i.status === 'OUT_OF_STOCK'
      : i.status !== 'TOO_NEW',
  );
  const tabs: readonly Choice<Tab>[] = [
    { value: 'buy', label: t('restock.toBuy', { count: data?.counts.toBuy ?? 0 }) },
    { value: 'out', label: t('restock.out', { count: data?.counts.outOfStock ?? 0 }) },
    { value: 'new', label: t('restock.new', { count: data?.counts.tooNew ?? 0 }) },
  ];

  return (
    <Screen
      title={t('restock.title')}
      onBack={() => navigation.goBack()}
      backTestID="restock-back"
      scroll
      testID="restock"
    >
      <View style={{ gap: tokens.space.md }}>
        <AppText variant="secondary" color="textSecondary">
          {t('restock.lastFor')}
        </AppText>
        <ChoiceChips
          choices={PERIODS}
          value={days}
          onChange={setDays}
          label={t('restock.lastFor')}
          testID="restock-days"
        />
        <ChoiceChips
          choices={tabs}
          value={tab}
          onChange={setTab}
          label={t('restock.title')}
          testID="restock-tabs"
        />
        {state.status === 'failed' ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="restock-error"
          />
        ) : state.status === 'loading' && !data ? (
          <SkeletonList rows={4} testID="restock-loading" />
        ) : items.length === 0 ? (
          <EmptyState
            sentence={tab === 'new' ? t('restock.noneNew') : t('restock.none')}
            testID="restock-none"
          />
        ) : tab === 'new' ? (
          items.map((item) => (
            <Card key={item.productId}>
              <AppText>{item.name}</AppText>
              <AppText variant="secondary" color="textSecondary">
                {[item.companyName, t('restock.inStock', { count: count(item.stock) })]
                  .filter(Boolean)
                  .join(' · ')}
              </AppText>
            </Card>
          ))
        ) : (
          byVendor(items).map((group) => (
            <View
              key={group.vendor}
              style={{ gap: tokens.space.sm }}
              testID={`restock-vendor-${group.vendor}`}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <AppText variant="heading">{group.vendor}</AppText>
                <AppText color="textSecondary">{rupees(group.cost)}</AppText>
              </View>
              {group.items.map((item) => (
                <Card key={item.productId} testID={`restock-item-${item.productId}`}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      gap: tokens.space.sm,
                    }}
                  >
                    <AppText style={{ flex: 1 }}>{item.name}</AppText>
                    <AppText>{buyText(item)}</AppText>
                  </View>
                  <AppText
                    variant="secondary"
                    color={
                      item.status === 'OUT_OF_STOCK' || (item.daysLeft ?? 99) <= 3
                        ? 'danger'
                        : 'textSecondary'
                    }
                  >
                    {[
                      item.status === 'OUT_OF_STOCK'
                        ? t('restock.outNow')
                        : t('restock.lasts', { days: item.daysLeft ?? 0 }),
                      t('restock.sells', { perDay: count(item.dailySale) }),
                      t('restock.inStock', { count: count(item.stock) }),
                    ].join(' · ')}
                  </AppText>
                </Card>
              ))}
              <SecondaryButton
                label={t('restock.sendOrder')}
                icon="share"
                onPress={() => void Share.share({ message: orderText(shop.shopName, group) })}
                testID={`restock-share-${group.vendor}`}
              />
            </View>
          ))
        )}
      </View>
    </Screen>
  );
}
