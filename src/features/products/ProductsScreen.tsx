/**
 * Products: the desktop's Product Search on a phone. The shop's batches in stock show as soon as
 * the tab opens, a page at a time; typing a name, company, barcode, HSN or batch narrows them, and
 * the barcode button searches for a scanned code. Under the search box is one row: Filter (every
 * filter the shop's catalog offers, in a sheet, with the server's counts), the sort, and a chip
 * for each filter that was added. Each row is one batch with the desktop card's fields in one
 * line; tap for everything about it.
 *
 * A cafe sees the same screen as Ingredients (the web shows Ingredient Search instead of Product
 * Search there): its own wording and the cafe's own filters (ingredient type, sell directly).
 */
import { useNavigation } from '@react-navigation/native';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { InventoryItem } from '../../api/contracts';
import type { ProductSearchSurface } from '../../api/searchCalls';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  EmptyState,
  ListRow,
  Notice,
  OptionSheet,
  SCREEN_PADDING,
  ScanCodeSheet,
  SearchField,
  SecondaryButton,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { GroupedList } from '../sales/GroupedList';
import { useDebounced } from '../sales/useDebounced';
import { usePaged } from '../sales/usePaged';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { FilterBar, type FilterPill } from './FilterBar';
import { FilterSheet } from './FilterSheet';
import { outOfStock, rowLine, rowMrp, sellingPrice } from './productView';
import {
  criteriaKey,
  emptySearchState,
  filterableFields,
  hasCriteria,
  PRODUCT_PAGE_SIZE,
  removeGroup,
  toSearchRequest,
  type SearchState,
} from './searchState';
import { DEFAULT_SORT, describeSort, filterChipText, resultsLine, sortChoices } from './searchText';

type Sheet =
  | { kind: 'filters'; field: string | null }
  | { kind: 'sort' }
  | { kind: 'match' }
  | null;

export function ProductsScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const cafe = shop.verticalId === 'cafe';
  const surface: ProductSearchSurface = cafe ? 'ingredient-search' : 'product-search';

  const [text, setText] = useState('');
  const [criteria, setCriteria] = useState(() => emptySearchState());
  const [sheet, setSheet] = useState<Sheet>(null);
  const [scanning, setScanning] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const query = useDebounced(text.trim(), SEARCH_DEBOUNCE_MS);
  const state: SearchState = useMemo(() => ({ ...criteria, text: query }), [criteria, query]);
  const key = criteriaKey(state);

  // What the shop can filter and sort on. Without it the search still works, with no filter row.
  const catalog = useLoad(() => client.searchFields(), [client, shop.shopId]);
  const fields = catalog.state.data?.fields ?? [];
  const defaultSort = catalog.state.data?.defaultSort ?? null;
  const canFilter = filterableFields(fields).length > 0;

  const asked = useRef(state);
  asked.current = state;
  const paged = usePaged(
    async (n) => {
      const page = await client.searchProducts(toSearchRequest(asked.current, surface, n));
      if (n === 0) setTotal(page.page.totalItems);
      return {
        rows: page.data,
        more: page.page.page + 1 < page.page.totalPages && page.data.length >= PRODUCT_PAGE_SIZE,
      };
    },
    (item: InventoryItem) => item.id,
    [client, key, surface, shop.shopId],
  );
  // Back from Add stock, a sale or an edit: the rows on screen are the server's again.
  useFocusReload(paged.refresh);
  const failure = paged.error ? errorText(paged.error) : null;
  const firstLoad = paged.status === 'loading' && paged.rows.length === 0;
  // A keystroke not yet searched: the old rows stay until the answer comes.
  const waiting = text.trim() !== query;
  const narrowed = hasCriteria(state);

  const change = (next: Partial<SearchState>) => setCriteria((now) => ({ ...now, ...next }));

  // Two rows at most: Add filter and the sort, always in view; under them a chip for each filter
  // that was added (none to start with).
  const pills: FilterPill[] = [];
  const chips: FilterPill[] = [];
  if (canFilter) {
    pills.push({
      key: 'add',
      label: t('search.addFilter'),
      icon: 'filter',
      onPress: () => setSheet({ kind: 'filters', field: null }),
      testID: 'products-filter',
    });
  }
  if (fields.some((f) => f.sortable)) {
    const current = criteria.sort ?? defaultSort;
    pills.push({
      key: 'sort',
      // The shop's usual order is named in the sheet; a chosen one is named on the pill.
      label: t('search.sortPill', {
        sort: criteria.sort && current ? describeSort(current, fields) : t('search.sortDefault'),
      }),
      active: criteria.sort !== null,
      onPress: () => setSheet({ kind: 'sort' }),
      testID: 'products-sort',
    });
  }
  if (criteria.filters.length >= 2) {
    chips.push({
      key: 'match',
      label: criteria.match === 'any' ? t('search.matchAny') : t('search.matchAll'),
      active: criteria.match === 'any',
      onPress: () => setSheet({ kind: 'match' }),
      testID: 'products-match',
    });
  }
  criteria.filters.forEach((group, i) => {
    const label = filterChipText(group, fields);
    chips.push({
      key: `filter-${group.field}-${group.op}`,
      label,
      active: true,
      onPress: () => setSheet({ kind: 'filters', field: group.field }),
      onRemove: () => change({ filters: removeGroup(criteria.filters, group) }),
      removeLabel: t('search.removeFilter', { filter: label }),
      testID: `products-chip-${i}`,
    });
  });
  if (criteria.includeZeroStock) {
    chips.push({
      key: 'zero',
      label: t('search.soldOutChip'),
      active: true,
      onPress: () => setSheet({ kind: 'filters', field: null }),
      onRemove: () => change({ includeZeroStock: false }),
      removeLabel: t('search.removeFilter', { filter: t('search.soldOutChip') }),
      testID: 'products-chip-zero',
    });
  }

  const addStock = () => navigation.navigate('StockEntry');
  const startOver = () => {
    setText('');
    setCriteria(emptySearchState());
  };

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
            {cafe ? t('products.ingredientsTitle') : t('products.title')}
          </AppText>
          <SecondaryButton
            label={t('products.addStock')}
            icon="addStock"
            onPress={addStock}
            style={{ width: 'auto', paddingHorizontal: 16 }}
            testID="products-add-stock"
          />
        </View>
        <SearchField
          value={text}
          onChangeText={setText}
          placeholder={
            cafe ? t('products.ingredientsPlaceholder') : t('products.searchPlaceholder')
          }
          label={cafe ? t('products.ingredientsSearchLabel') : t('products.searchLabel')}
          clearLabel={t('common.clear')}
          action={{
            icon: 'scan',
            label: t('products.scan'),
            onPress: () => setScanning(true),
            testID: 'products-scan',
          }}
          testID="products-search"
        />
        {pills.length > 0 ? (
          <FilterBar pills={pills} label={t('search.filtersTitle')} testID="products-filters" />
        ) : null}
        {chips.length > 0 ? (
          <FilterBar pills={chips} label={t('search.activeFilters')} testID="products-chips" />
        ) : null}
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
            <>
              {failure ? (
                <Notice
                  tone="danger"
                  title={failure.title}
                  line={failure.line}
                  action={{ label: t('common.retry'), icon: 'refresh', onPress: paged.refresh }}
                  testID="products-error"
                />
              ) : null}
              {paged.rows.length > 0 && total !== null ? (
                <AppText variant="secondary" color="textSecondary" testID="products-total">
                  {criteria.match === 'any' && criteria.filters.length >= 2
                    ? t('search.totalAny', { total: resultsLine(total) })
                    : resultsLine(total)}
                </AppText>
              ) : null}
            </>
          }
          empty={
            paged.status !== 'ready' ? null : narrowed ? (
              <EmptyState
                icon="search"
                title={t('search.noneTitle')}
                sentence={
                  criteria.includeZeroStock ? t('search.noneLine') : t('search.noneLineSoldOut')
                }
                action={
                  criteria.includeZeroStock
                    ? { label: t('search.startOver'), onPress: startOver, testID: 'products-reset' }
                    : {
                        label: t('search.includeSoldOut'),
                        onPress: () => change({ includeZeroStock: true }),
                        testID: 'products-show-sold-out',
                      }
                }
                testID="products-none"
              />
            ) : criteria.includeZeroStock ? (
              <EmptyState
                icon="products"
                title={cafe ? t('products.ingredientsEmptyTitle') : t('products.emptyTitle')}
                sentence={t('products.empty')}
                action={{
                  label: t('products.addStock'),
                  icon: 'addStock',
                  onPress: addStock,
                  testID: 'products-empty-add',
                }}
                testID="products-empty"
              />
            ) : (
              // Nothing in stock: it may be a new shop, or everything is sold out.
              <EmptyState
                icon="products"
                title={t('products.noStockTitle')}
                sentence={t('products.noStock')}
                action={{
                  label: t('products.addStock'),
                  icon: 'addStock',
                  onPress: addStock,
                  testID: 'products-empty-add',
                }}
                testID="products-empty"
              />
            )
          }
          footer={
            paged.loadingMore ? (
              <ActivityIndicator color={tokens.color.brand} style={{ margin: tokens.space.md }} />
            ) : paged.status === 'ready' &&
              paged.rows.length === 0 &&
              !narrowed &&
              !criteria.includeZeroStock ? (
              <SecondaryButton
                label={t('search.includeSoldOut')}
                onPress={() => change({ includeZeroStock: true })}
                testID="products-show-sold-out"
              />
            ) : null
          }
          onEndReached={paged.loadMore}
          refreshing={paged.refreshing}
          onRefresh={paged.refresh}
          renderRow={(item, last) => (
            <ListRow
              label={item.name ?? t('common.unnamed')}
              line={rowLine(item)}
              lineTone={outOfStock(item) ? 'danger' : 'secondary'}
              amount={rupees(sellingPrice(item))}
              amountLine={rowMrp(item)}
              onPress={() => navigation.navigate('ProductDetail', { item })}
              last={last}
              testID={`products-row-${item.id}`}
            />
          )}
          testID="products-list"
        />
      )}

      <FilterSheet
        visible={sheet?.kind === 'filters'}
        fields={fields}
        state={state}
        startField={sheet?.kind === 'filters' ? sheet.field : null}
        surface={surface}
        onApply={(next) => {
          change(next);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet?.kind === 'sort'}
        title={t('search.sortTitle')}
        options={sortChoices(fields, defaultSort)}
        value={criteria.sort ?? DEFAULT_SORT}
        onPick={(value) => {
          change({ sort: value === DEFAULT_SORT ? null : value });
          setSheet(null);
        }}
        onCancel={() => setSheet(null)}
        testID="products-sort-sheet"
      />
      <OptionSheet
        visible={sheet?.kind === 'match'}
        title={t('search.matchTitle')}
        options={[
          { value: 'all', label: t('search.matchAll'), line: t('search.matchAllLine') },
          { value: 'any', label: t('search.matchAny'), line: t('search.matchAnyLine') },
        ]}
        value={criteria.match}
        onPick={(value) => {
          change({ match: value === 'any' ? 'any' : 'all' });
          setSheet(null);
        }}
        onCancel={() => setSheet(null)}
        testID="products-match-sheet"
      />
      <ScanCodeSheet
        visible={scanning}
        title={t('products.scanTitle')}
        onCode={(code) => {
          setScanning(false);
          setText(code);
        }}
        onCancel={() => setScanning(false)}
        testID="products-scan-sheet"
      />
    </View>
  );
}
