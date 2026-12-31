/**
 * Products: the shop's products with their stock and price, a page at a time, as soon as the tab
 * opens (`surface: product-search` with no text lists every batch, sold-out ones included, the
 * way Pricing does). Typing a name, company or barcode narrows the list. Each row is one batch;
 * tap for all its details. More rows load as the list nears its end.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { InventoryItem } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  EmptyState,
  ListRow,
  Notice,
  SCREEN_PADDING,
  SearchField,
  SecondaryButton,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { GroupedList } from '../sales/GroupedList';
import { useDebounced } from '../sales/useDebounced';
import { usePaged } from '../sales/usePaged';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { stockLine } from './productView';

export function ProductsScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const query = useDebounced(text.trim(), SEARCH_DEBOUNCE_MS);
  const paged = usePaged(
    async (n) => {
      const page = await client.search(query, 'product-search', n);
      return {
        rows: page.data ?? [],
        more: (page.page?.page ?? n) + 1 < (page.page?.totalPages ?? 0),
      };
    },
    (item: InventoryItem) => item.id,
    [client, query],
  );
  // Back from Add stock or a sale: the counts on screen are the server's again.
  useFocusReload(paged.refresh);
  const failure = paged.error ? errorText(paged.error) : null;
  const firstLoad = paged.status === 'loading' && paged.rows.length === 0;
  // A keystroke not yet searched: the old rows stay until the answer comes.
  const waiting = text.trim() !== query;

  return (
    <View style={{ flex: 1, backgroundColor: tokens.color.bgCanvas }} testID="products">
      <View
        style={{
          paddingTop: insets.top + SCREEN_PADDING,
          paddingHorizontal: SCREEN_PADDING,
          gap: tokens.space.md,
          paddingBottom: tokens.space.md,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: tokens.space.md,
          }}
        >
          <AppText variant="title" accessibilityRole="header" style={{ flexShrink: 1 }}>
            {t('products.title')}
          </AppText>
          <SecondaryButton
            label={t('products.addStock')}
            icon="addStock"
            onPress={() => navigation.navigate('StockEntry')}
            style={{ width: 'auto', paddingHorizontal: 16 }}
            testID="products-add-stock"
          />
        </View>
        <SearchField
          value={text}
          onChangeText={setText}
          placeholder={t('products.searchPlaceholder')}
          label={t('products.searchLabel')}
          clearLabel={t('common.clear')}
          testID="products-search"
        />
      </View>
      {firstLoad || (waiting && paged.rows.length === 0) ? (
        <View style={{ paddingHorizontal: SCREEN_PADDING }}>
          <SkeletonList rows={6} testID="products-loading" />
        </View>
      ) : (
        <GroupedList
          rows={paged.rows}
          keyOf={(item) => item.id}
          contentPadding={{ horizontal: SCREEN_PADDING, bottom: SCREEN_PADDING }}
          header={
            failure ? (
              <Notice
                tone="danger"
                title={failure.title}
                line={failure.line}
                action={{ label: t('common.retry'), icon: 'refresh', onPress: paged.refresh }}
                testID="products-error"
              />
            ) : null
          }
          empty={
            paged.status !== 'ready' ? null : query === '' ? (
              <EmptyState
                icon="products"
                title={t('products.emptyTitle')}
                sentence={t('products.empty')}
                action={{
                  label: t('products.addStock'),
                  icon: 'addStock',
                  onPress: () => navigation.navigate('StockEntry'),
                  testID: 'products-empty-add',
                }}
                testID="products-empty"
              />
            ) : (
              <EmptyState icon="search" sentence={t('products.none')} testID="products-none" />
            )
          }
          footer={
            paged.loadingMore ? (
              <ActivityIndicator color={tokens.color.brand} style={{ margin: tokens.space.md }} />
            ) : null
          }
          onEndReached={paged.loadMore}
          refreshing={paged.refreshing}
          onRefresh={paged.refresh}
          renderRow={(item, last) => (
            <ListRow
              label={item.name ?? t('common.unnamed')}
              line={dotJoin(item.companyName, stockLine(item))}
              lineTone={outOfStock(item) ? 'danger' : 'secondary'}
              amount={rupees(item.priceToRetail)}
              onPress={() => navigation.navigate('ProductDetail', { item })}
              last={last}
              testID={`products-row-${item.id}`}
            />
          )}
          testID="products-list"
        />
      )}
    </View>
  );
}

function outOfStock(item: Pick<InventoryItem, 'availableCount' | 'currentCount'>): boolean {
  return (item.availableCount ?? item.currentCount ?? 0) <= 0;
}
