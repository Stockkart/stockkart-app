/**
 * The cafe menu to add from: a name filter with the food-type filter beside it (a sheet, only when
 * the menu uses two or more types; the chosen type shows on the button), one sideways row of
 * section chips, and dishes as tiles two to a row, equal in height. A plain dish goes on the bill with one tap; a
 * dish with portions or extras opens the choice sheet. A tile shows how many are on the bill. The
 * bottom button shows the server's bill total and opens the order.
 *
 * Used as the Orders tab of a cafe without tables (`CafeOrdersTab`) and pushed from an order's
 * "Add items" (`CafeMenuScreen`); the bill is whichever `useBill()` gives (the counter bill or a
 * table's, through `BillScope`).
 */
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import type { InventoryItem } from '../../api/contracts';
import type { FoodType, MenuItem, SellCatalog } from '../../api/cafeContracts';
import { useBill, useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  EmptyState,
  Icon,
  Notice,
  PrimaryButton,
  SearchField,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useLoad } from '../../lib/useLoad';
import { useTheme, type ColorToken } from '../../theme';
import { actionRefused, itemAdded } from '../../theme/haptics';
import { ChoiceSheet } from './ChoiceSheet';
import {
  ALL,
  countOnBill,
  foodTypes,
  sectionChips,
  STOCK_SECTION,
  tiles,
  type Tile,
} from './menuView';
import { menuRef } from './sellableRef';

export const FOOD_COLOR: Record<FoodType, ColorToken> = {
  VEG: 'success',
  EGG: 'warning',
  NON_VEG: 'danger',
};

export function foodLabel(food: FoodType): string {
  return food === 'VEG' ? t('cafe.veg') : food === 'EGG' ? t('cafe.egg') : t('cafe.nonVeg');
}

/** The bill takes no more dishes for a reason the cashier is told (a paid guest, a phone order first). */
class LockedError extends Error {}

export interface MenuBodyProps {
  /** Opens the order (the bottom button). */
  onViewOrder: () => void;
  /** Why dishes cannot be added to this bill now; a tap on a dish says it instead of adding. */
  locked?: string;
  testID?: string;
}

/** How long a menu read ahead of time still counts as fresh. */
const PRELOAD_MS = 60_000;
const preloaded = new WeakMap<object, { at: number; catalog: Promise<SellCatalog> }>();

/**
 * Reads the menu ahead of time (the board does, while the cashier looks at the tables), so the
 * first order opens with its dishes on screen. Used once, then the menu reads for itself again.
 */
export function preloadSellCatalog(client: { sellCatalog(): Promise<SellCatalog> }): void {
  const catalog = client.sellCatalog();
  catalog.catch(() => undefined);
  preloaded.set(client, { at: Date.now(), catalog });
}

function readCatalog(client: { sellCatalog(): Promise<SellCatalog> }): Promise<SellCatalog> {
  const ahead = preloaded.get(client);
  preloaded.delete(client);
  if (ahead && Date.now() - ahead.at < PRELOAD_MS) {
    return ahead.catalog.catch(() => client.sellCatalog());
  }
  return client.sellCatalog();
}

export function MenuBody({ onViewOrder, locked, testID = 'cafe-menu' }: MenuBodyProps) {
  const { client } = useServices();
  const { bill, state } = useBill();
  const { tokens } = useTheme();
  const { state: loaded, refreshing, reload } = useLoad(() => readCatalog(client), [client]);
  const [section, setSection] = useState<string>(ALL);
  const [food, setFood] = useState<FoodType | typeof ALL>(ALL);
  const [query, setQuery] = useState('');
  const [choosing, setChoosing] = useState<MenuItem | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const catalog = loaded.data;
  const lines = state.bill?.items ?? [];
  const itemCount = lines.reduce((n, l) => n + Math.max(0, l.quantity), 0);

  async function act(work: () => Promise<void>) {
    setFailure(null);
    try {
      await work();
      void itemAdded();
    } catch (error) {
      void actionRefused();
      setFailure(error);
      // A dish switched off or changed since the menu was read: read it again (the web does).
      reload();
    }
  }

  function tap(tile: Tile) {
    if (locked) {
      void actionRefused();
      setFailure(new LockedError(locked));
      return;
    }
    if (tile.kind === 'lot') {
      void act(() => bill.add(tile.lot));
      return;
    }
    const dish = tile.dish;
    if (dish.sellMode === 'direct' && dish.inventoryId) {
      // A stock lot placed on the menu is sold as the lot.
      void act(() => bill.add({ id: dish.inventoryId } as InventoryItem));
      return;
    }
    if (tile.hasChoices) {
      setChoosing(dish);
      return;
    }
    void act(() => bill.addDish(menuRef(dish.id, null, [])));
  }

  const failureText =
    failure instanceof LockedError
      ? { title: failure.message }
      : failure
      ? errorText(failure)
      : null;

  return (
    <View style={{ flex: 1 }} testID={testID}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
      >
        {loaded.status === 'failed' && !catalog ? (
          <Notice
            tone="danger"
            title={errorText(loaded.error).title}
            line={errorText(loaded.error).line}
            action={{ label: t('common.retry'), onPress: reload }}
            testID={`${testID}-error`}
          />
        ) : !catalog ? (
          <SkeletonList rows={4} testID={`${testID}-loading`} />
        ) : (
          <MenuFilters
            catalog={catalog}
            section={section}
            food={food}
            query={query}
            onSection={setSection}
            onFood={setFood}
            onQuery={setQuery}
            testID={testID}
          />
        )}
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={'line' in failureText ? failureText.line : undefined}
            testID={`${testID}-refused`}
          />
        ) : null}
        {catalog ? (
          <TileGrid
            items={tiles(catalog, { section, food, query })}
            lines={lines}
            onTap={tap}
            empty={
              catalog.menu.sections.length === 0 && catalog.directStock.length === 0
                ? t('cafe.menuEmpty')
                : t('cafe.menuNoMatch')
            }
            testID={testID}
          />
        ) : null}
      </ScrollView>
      <View style={{ paddingTop: tokens.space.sm }}>
        <PrimaryButton
          label={
            itemCount > 0
              ? t('cafe.viewOrder', {
                  count: itemCount,
                  amount: rupees(state.bill?.grandTotal),
                })
              : t('cafe.viewOrderEmpty')
          }
          onPress={onViewOrder}
          loading={state.busy}
          testID={`${testID}-view-order`}
        />
      </View>
      {choosing && catalog ? (
        <ChoiceSheet
          dish={choosing}
          groups={catalog.menu.extraGroups ?? []}
          onAdd={(ref) => {
            setChoosing(null);
            void act(() => bill.addDish(ref));
          }}
          onClose={() => setChoosing(null)}
        />
      ) : null}
    </View>
  );
}

function MenuFilters({
  catalog,
  section,
  food,
  query,
  onSection,
  onFood,
  onQuery,
  testID,
}: {
  catalog: SellCatalog;
  section: string;
  food: FoodType | typeof ALL;
  query: string;
  onSection: (v: string) => void;
  onFood: (v: FoodType | typeof ALL) => void;
  onQuery: (v: string) => void;
  testID: string;
}) {
  const sections: Choice<string>[] = [
    { value: ALL, label: t('cafe.allDishes') },
    ...sectionChips(catalog).map((s) => ({ value: s.id, label: s.title })),
    ...(catalog.directStock.length > 0 ? [{ value: STOCK_SECTION, label: t('cafe.stock') }] : []),
  ];
  const types = foodTypes(catalog);
  const { tokens } = useTheme();
  const [filtering, setFiltering] = useState(false);
  const foods: Choice<FoodType | typeof ALL>[] = [
    { value: ALL, label: t('cafe.anyFood') },
    ...types.map((f) => ({ value: f, label: foodLabel(f) })),
  ];
  const canFilter = types.length >= 2 && section !== STOCK_SECTION;
  const active = canFilter && food !== ALL ? food : null;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <SearchField
            value={query}
            onChangeText={onQuery}
            placeholder={t('cafe.searchDish')}
            label={t('cafe.searchDish')}
            clearLabel={t('common.clear')}
            testID={`${testID}-search`}
          />
        </View>
        {canFilter ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              active ? t('cafe.filterShowing', { food: foodLabel(active) }) : t('cafe.filters')
            }
            onPress={() => setFiltering(true)}
            style={({ pressed }) => ({
              minHeight: FILTER_BUTTON,
              minWidth: FILTER_BUTTON,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: tokens.space.xs,
              paddingHorizontal: tokens.space.sm + tokens.space.xs,
              borderRadius: tokens.radius.pill,
              borderWidth: 1,
              borderColor: active ? tokens.color.brand : tokens.color.borderStrong,
              backgroundColor: active ? tokens.color.brandSoft : tokens.color.bgElevated,
              opacity: pressed ? 0.85 : 1,
            })}
            testID={`${testID}-filter`}
          >
            {active ? (
              <>
                <Icon name="foodMark" size={MARK} color={FOOD_COLOR[active]} />
                <AppText testID={`${testID}-filter-active`}>{foodLabel(active)}</AppText>
              </>
            ) : (
              <Icon name="filter" size={FILTER_ICON} color="textPrimary" />
            )}
          </Pressable>
        ) : null}
      </View>
      {sections.length > 2 ? (
        <ChoiceChips
          choices={sections}
          value={section}
          onChange={onSection}
          label={t('cafe.sections')}
          layout="scroll"
          testID={`${testID}-sections`}
        />
      ) : null}
      <BottomSheet
        visible={filtering}
        title={t('cafe.filters')}
        closeLabel={t('common.done')}
        onClose={() => setFiltering(false)}
        testID={`${testID}-filters`}
      >
        <View style={{ gap: tokens.space.sm }}>
          <AppText variant="secondary" color="textSecondary">
            {t('cafe.foodType')}
          </AppText>
          <ChoiceChips
            choices={foods}
            value={food}
            onChange={(v) => {
              onFood(v);
              setFiltering(false);
            }}
            label={t('cafe.foodType')}
            testID={`${testID}-food`}
          />
        </View>
      </BottomSheet>
    </>
  );
}

function TileGrid({
  items,
  lines,
  onTap,
  empty,
  testID,
}: {
  items: Tile[];
  lines: Parameters<typeof countOnBill>[1];
  onTap: (tile: Tile) => void;
  empty: string;
  testID: string;
}) {
  const { tokens } = useTheme();
  if (items.length === 0) return <EmptyState sentence={empty} testID={`${testID}-empty`} />;
  const rows: Tile[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View style={{ gap: tokens.space.sm }} testID={`${testID}-tiles`}>
      {rows.map((row) => (
        <View
          key={row[0].key}
          style={{ flexDirection: 'row', alignItems: 'stretch', gap: tokens.space.sm }}
        >
          {row.map((tile) => (
            <DishTile
              key={tile.key}
              tile={tile}
              count={countOnBill(tile, lines)}
              onPress={() => onTap(tile)}
            />
          ))}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

const MARK = 14;
const BADGE = 24;
/** The filter button beside the search box: as tall as the box. */
const FILTER_BUTTON = 48;
const FILTER_ICON = 20;

function DishTile({ tile, count, onPress }: { tile: Tile; count: number; onPress: () => void }) {
  const { tokens } = useTheme();
  const name = (tile.kind === 'dish' ? tile.dish.name : tile.lot.name) ?? t('common.unnamed');
  const food = tile.kind === 'dish' ? tile.dish.foodType ?? null : null;
  const choices = tile.kind === 'dish' && tile.hasChoices;
  const price =
    tile.price == null
      ? ''
      : choices
      ? t('cafe.fromPrice', { price: rupees(tile.price) })
      : rupees(tile.price);
  const id = tile.kind === 'dish' ? tile.dish.id : tile.lot.id;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        choices ? t('cafe.chooseDish', { name }) : t('cafe.addDish', { name, price, count })
      }
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        minHeight: 96,
        padding: tokens.space.md,
        gap: tokens.space.sm,
        justifyContent: 'space-between',
        borderRadius: tokens.radius.card,
        borderWidth: 1,
        borderColor: count > 0 ? tokens.color.brand : tokens.color.borderDefault,
        backgroundColor: count > 0 ? tokens.color.brandSoft : tokens.color.bgElevated,
        opacity: pressed ? 0.85 : 1,
      })}
      testID={`dish-${id}`}
    >
      <View style={{ flexDirection: 'row', gap: tokens.space.xs, alignItems: 'flex-start' }}>
        {food ? (
          <View style={{ paddingTop: tokens.space.xs }}>
            <Icon name="foodMark" size={MARK} color={FOOD_COLOR[food]} />
          </View>
        ) : null}
        <AppText style={{ flex: 1 }}>{name}</AppText>
      </View>
      <View
        style={{
          minHeight: BADGE,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: tokens.space.xs,
        }}
      >
        <AppText variant="secondary" color="textSecondary" style={{ flexShrink: 1 }}>
          {price}
        </AppText>
        {count > 0 ? (
          <View
            style={{
              minWidth: BADGE,
              height: BADGE,
              borderRadius: BADGE / 2,
              backgroundColor: tokens.color.brand,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: tokens.space.xs,
            }}
            testID={`dish-${id}-count`}
          >
            <AppText variant="secondary" color="textInverse">
              {String(count)}
            </AppText>
          </View>
        ) : choices ? (
          <Icon name="chevron" size={18} color="textSecondary" />
        ) : null}
      </View>
    </Pressable>
  );
}
