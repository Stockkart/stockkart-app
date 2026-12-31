/**
 * Products: look a product up by name, company or barcode (`surface: product-search`, sold-out
 * batches included) and see its stock and price. Each row is one batch; tap for all its details.
 * More results load as the list scrolls to the end.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { InventoryItem } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  EmptyState,
  ListCard,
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
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { stockLine } from './productView';

type Found =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; items: InventoryItem[]; page: number; totalPages: number; more: boolean }
  | { status: 'failed'; error: unknown };

export function ProductsScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found>({ status: 'idle' });
  const run = useRef(0);

  useEffect(() => {
    const text = query.trim();
    const id = ++run.current;
    if (text === '') {
      setFound({ status: 'idle' });
      return;
    }
    setFound({ status: 'loading' });
    const timer = setTimeout(() => {
      client.search(text, 'product-search').then(
        (answer) => {
          if (id !== run.current) return;
          setFound({
            status: 'ready',
            items: answer.data ?? [],
            page: answer.page?.page ?? 0,
            totalPages: answer.page?.totalPages ?? 1,
            more: false,
          });
        },
        (error: unknown) => {
          if (id === run.current) setFound({ status: 'failed', error });
        },
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, client]);

  function loadMore() {
    if (found.status !== 'ready' || found.more || found.page + 1 >= found.totalPages) return;
    const id = run.current;
    const next = found.page + 1;
    setFound({ ...found, more: true });
    client.search(query.trim(), 'product-search', next).then(
      (answer) => {
        if (id !== run.current) return;
        setFound((prev) => {
          if (prev.status !== 'ready') return prev;
          const seen = new Set(prev.items.map((i) => i.id));
          return {
            status: 'ready',
            items: [...prev.items, ...(answer.data ?? []).filter((i) => !seen.has(i.id))],
            page: answer.page?.page ?? next,
            totalPages: answer.page?.totalPages ?? prev.totalPages,
            more: false,
          };
        });
      },
      () => {
        if (id === run.current)
          setFound((prev) => (prev.status === 'ready' ? { ...prev, more: false } : prev));
      },
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: tokens.color.bgCanvas }} testID="products">
      <View
        style={{
          paddingTop: insets.top + SCREEN_PADDING,
          paddingHorizontal: SCREEN_PADDING,
          gap: tokens.space.md,
          paddingBottom: tokens.space.sm,
        }}
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <AppText variant="title" accessibilityRole="header">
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
          value={query}
          onChangeText={setQuery}
          placeholder={t('products.searchPlaceholder')}
          label={t('products.searchLabel')}
          clearLabel={t('common.clear')}
          testID="products-search"
        />
      </View>
      {found.status === 'idle' ? (
        <EmptyState sentence={t('products.hint')} testID="products-hint" />
      ) : found.status === 'loading' ? (
        <View style={{ paddingHorizontal: SCREEN_PADDING }}>
          <SkeletonList rows={5} testID="products-loading" />
        </View>
      ) : found.status === 'failed' ? (
        <View style={{ paddingHorizontal: SCREEN_PADDING }}>
          <Notice tone="danger" title={errorText(found.error).title} testID="products-error" />
        </View>
      ) : found.items.length === 0 ? (
        <EmptyState sentence={t('products.none')} testID="products-none" />
      ) : (
        <FlatList
          data={found.items}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          contentContainerStyle={{
            paddingHorizontal: SCREEN_PADDING,
            paddingBottom: SCREEN_PADDING,
          }}
          ItemSeparatorComponent={() => <View style={{ height: tokens.space.sm }} />}
          ListFooterComponent={
            found.more ? (
              <ActivityIndicator color={tokens.color.brand} style={{ margin: tokens.space.md }} />
            ) : null
          }
          renderItem={({ item }) => (
            <ListCard>
              <ListRow
                icon="products"
                label={item.name ?? t('common.unnamed')}
                line={[item.companyName, stockLine(item)].filter(Boolean).join(' · ')}
                trailing={<AppText>{rupees(item.priceToRetail)}</AppText>}
                onPress={() => navigation.navigate('ProductDetail', { item })}
                last
                testID={`products-row-${item.id}`}
              />
            </ListCard>
          )}
          testID="products-list"
        />
      )}
    </View>
  );
}
