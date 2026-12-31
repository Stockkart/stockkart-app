/**
 * Restock (the web's Restock page): what to buy so stock lasts the chosen days, worked out by
 * inventory-api from the last 90 days of sales (`GET /inventory/purchase-suggestions`). To buy and
 * Out of stock are grouped by vendor, each group with "Send order" (the share sheet: WhatsApp the
 * order to the vendor, no prices, like the web's Copy); New products have too little history.
 * Quantities are in packs when the product has packs. The three lists are one row of chips that
 * scrolls sideways, the days one row of four, and the list starts right under them.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Share, View } from 'react-native';

import type { RestockItem } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  ChoiceChips,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  Screen,
  SecondaryButton,
  SkeletonList,
  type Choice,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';

/** The chips are the number alone ("30"); the line above them says they are days. */
const PERIODS: readonly Choice<string>[] = ['7', '15', '30', '60'].map((d) => ({
  value: d,
  label: d,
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

/**
 * The same for a list row, in everyday lower case: "3 box" with "36 pieces" under it, or
 * "12 pieces" with "to buy" under it.
 */
export function buyShort(item: RestockItem): { amount: string; line: string } {
  const unit = (label: string | null | undefined) => (label ?? '').toLowerCase();
  const base = nb(`${count(item.suggestedQuantity)} ${unit(item.baseUnitLabel)}`.trim());
  if (item.packSize && item.packSize > 1 && item.suggestedPacks) {
    const pack = unit(item.packUnitLabel) || t('restock.packs');
    return { amount: nb(`${count(item.suggestedPacks)} ${pack}`), line: base };
  }
  return { amount: base, line: t('restock.buy') };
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
        <ChoiceChips
          choices={tabs}
          value={tab}
          onChange={setTab}
          label={t('restock.title')}
          layout="scroll"
          testID="restock-tabs"
        />
        {tab === 'new' ? null : (
          <View style={{ gap: tokens.space.xs }}>
            <AppText variant="secondary" color="textSecondary">
              {t('restock.lastFor')}
            </AppText>
            <ChoiceChips
              choices={PERIODS}
              value={days}
              onChange={setDays}
              label={t('restock.lastFor')}
              layout="fill"
              testID="restock-days"
            />
          </View>
        )}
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
            icon={tab === 'new' ? 'products' : 'approved'}
            sentence={
              tab === 'new'
                ? t('restock.noneNew')
                : tab === 'out'
                ? t('restock.noneOut')
                : t('restock.none')
            }
            testID="restock-none"
          />
        ) : tab === 'new' ? (
          <>
            <AppText variant="secondary" color="textSecondary">
              {t('restock.newHint')}
            </AppText>
            <ListCard testID="restock-new-list">
              {items.map((item, i) => (
                <ListRow
                  key={item.productId}
                  label={item.name ?? t('common.unnamed')}
                  line={dotJoin(
                    item.companyName,
                    nb(t('restock.inStock', { count: count(item.stock) })),
                  )}
                  last={i === items.length - 1}
                  testID={`restock-item-${item.productId}`}
                />
              ))}
            </ListCard>
          </>
        ) : (
          byVendor(items).map((group) => (
            <View
              key={group.vendor}
              style={{ gap: tokens.space.sm }}
              testID={`restock-vendor-${group.vendor}`}
            >
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  columnGap: tokens.space.md,
                }}
              >
                <AppText variant="heading" accessibilityRole="header" style={{ flexShrink: 1 }}>
                  {group.vendor}
                </AppText>
                <AppText color="textSecondary" style={{ marginLeft: 'auto' }}>
                  {t('restock.about', { amount: rupees(group.cost) })}
                </AppText>
              </View>
              <ListCard>
                {group.items.map((item, i) => (
                  <ListRow
                    key={item.productId}
                    label={item.name ?? t('common.unnamed')}
                    line={dotJoin(
                      nb(
                        item.status === 'OUT_OF_STOCK'
                          ? t('restock.outNow')
                          : tn('restock.lasts', item.daysLeft ?? 0),
                      ),
                      nb(t('restock.sells', { perDay: count(item.dailySale) })),
                      nb(t('restock.inStock', { count: count(item.stock) })),
                    )}
                    lineTone={
                      item.status === 'OUT_OF_STOCK' || (item.daysLeft ?? 99) <= 3
                        ? 'danger'
                        : 'secondary'
                    }
                    amount={buyShort(item).amount}
                    amountLine={buyShort(item).line}
                    last={i === group.items.length - 1}
                    testID={`restock-item-${item.productId}`}
                  />
                ))}
              </ListCard>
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
