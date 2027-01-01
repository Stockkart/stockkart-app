/**
 * Menu, for the people who may change it (owner, admin, manager: the server's
 * `hasManagerAccess`; everyone else gets the sold-out list of `CafeSoldOutScreen`). The web's
 * `MenuAdminPage.tsx` laid out for a phone:
 *
 * - every section with its dishes: photo or initials, food mark, name, price (or portions),
 *   a station other than the kitchen, and On sale / Sold out, which stays one tap
 *   (`PATCH /shops/me/menu/availability`, its new revision kept);
 * - a dish opens the dish form; "Add dish" adds one;
 * - a section's ⋮: add a dish here, rename, move up / down, one kitchen station for all its
 *   dishes, place a stock item, delete;
 * - the top bar's ⋮: add a section (it is kept once it has a dish, so it opens the dish form),
 *   extras, whether prices include GST, recipes.
 *
 * Every change here is one operation saved at once through `useMenuSave` (the whole menu with its
 * revision; on a clash the menu is read again and the same change is put on the fresh copy).
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import type { MenuItem, MenuSection, ShopMenu } from '../../../api/cafeContracts';
import type { InventoryItem } from '../../../api/contracts';
import { useServices } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  Chip,
  ConfirmSheet,
  EmptyState,
  FormField,
  IconButton,
  ListCard,
  ListRow,
  moreAction,
  Notice,
  OptionSheet,
  PrimaryButton,
  Screen,
  SearchField,
  SkeletonList,
  type NoticeTone,
  type Option,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { rupeesShort } from '../../../lib/money';
import { dotJoin, nb } from '../../../lib/text';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { actionRefused } from '../../../theme/haptics';
import { dishLine, menuStats, newMenuId, NEW_STATION, NO_TICKET, stationsOf } from './dishForm';
import { withAvailability, type MenuOp } from './menuOps';
import { outcomeText } from './menuWords';
import { DishThumb, FoodMark, ToggleRow } from './parts';
import { confirmAvailability } from './soldOut';
import { useMenuSave } from './useMenuSave';

const THUMB = 44;
const MORE_ICON = 22;

interface Banner {
  tone: NoticeTone;
  title: string;
  line?: string;
}

/** The lots a section can still place: named, and not on the menu yet (a lot is placed once). */
export function lotsToPlace(menu: ShopMenu, lots: readonly InventoryItem[]): InventoryItem[] {
  const placed = new Set(
    menu.sections.flatMap((s) =>
      s.items.filter((d) => d.sellMode === 'direct' && d.inventoryId).map((d) => d.inventoryId),
    ),
  );
  return lots.filter((lot) => (lot.name ?? '').trim() !== '' && !placed.has(lot.id));
}

export function MenuEditScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(() => client.menu(), [client]);
  const lots = useLoad(async () => (await client.sellCatalog()).directStock, [client]);
  useFocusReload(reload);
  const [local, setLocal] = useState<ShopMenu | null>(null);
  const menu =
    local && state.data && (local.revision ?? 0) >= (state.data.revision ?? 0) ? local : state.data;
  const { saving, run } = useMenuSave();
  const [flipping, setFlipping] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [query, setQuery] = useState('');
  const [more, setMore] = useState(false);
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [rename, setRename] = useState<{ id: string; from: string; title: string } | null>(null);
  const [renameError, setRenameError] = useState<string | undefined>(undefined);
  const [adding, setAdding] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | undefined>(undefined);
  const [stationFor, setStationFor] = useState<string | null>(null);
  const [newStation, setNewStation] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [stockFor, setStockFor] = useState<string | null>(null);
  const [askGst, setAskGst] = useState(false);

  const lotsById = new Map((lots.state.data ?? []).map((lot) => [lot.id, lot] as const));
  const section = (id: string | null) => menu?.sections.find((s) => s.id === id) ?? null;

  async function apply(op: MenuOp, saved: string) {
    if (!menu) return;
    const outcome = await run(menu, op);
    if (!outcome) return;
    setLocal(outcome.menu);
    const problem = outcomeText(outcome);
    if (problem) {
      void actionRefused();
      setBanner({ tone: 'danger', ...problem });
    } else {
      setBanner({
        tone: 'success',
        title: saved,
        line: outcome.kind === 'saved' && outcome.reapplied ? t('menuEdit.reapplied') : undefined,
      });
    }
  }

  async function flip(dish: MenuItem) {
    if (flipping || saving || !menu) return;
    const available = dish.available === false;
    setFlipping(dish.id);
    setBanner(null);
    try {
      const { revision } = await client.setMenuAvailability([{ id: dish.id, available }]);
      setLocal(withAvailability(menu, dish.id, available, revision));
    } catch (error) {
      void actionRefused();
      setBanner({ tone: 'danger', title: errorText(error).title });
      reload();
      setFlipping(null);
      return;
    }
    // Shown at once. Now make sure the server really has it (`soldOut.ts`): if it does not, the
    // same change is saved as a menu change, which this user may do.
    try {
      const check = await confirmAvailability(
        { load: () => client.menu(), save: run },
        dish.id,
        available,
      );
      setLocal(check.menu);
      if (check.kind !== 'kept') {
        void actionRefused();
        const text = check.kind === 'notKept' && check.outcome ? outcomeText(check.outcome) : null;
        setBanner({
          tone: 'danger',
          ...(text ?? {
            title:
              check.kind === 'gone'
                ? t('menuEdit.dishNotOnMenu')
                : t('menuEdit.notKept', { name: dish.name }),
          }),
        });
      }
    } catch {
      // The check could not be made (no network): the switch stays as the server answered it.
    } finally {
      setFlipping(null);
    }
  }

  const q = query.trim().toLowerCase();
  const shownSections: MenuSection[] = (menu?.sections ?? [])
    .map((s) => ({
      ...s,
      items:
        q === '' || s.title.toLowerCase().includes(q)
          ? s.items
          : s.items.filter((d) => d.name.toLowerCase().includes(q)),
    }))
    .filter((s) => q === '' || s.items.length > 0);

  const open = section(sectionId);
  const openAt = menu?.sections.findIndex((s) => s.id === sectionId) ?? -1;
  const doomed = section(deleting);
  const stations = menu ? stationsOf(menu) : [];
  const stationOptions: Option[] = [
    { value: '', label: t('menuEdit.stationKitchen') },
    ...stations.map((s) => ({ value: s, label: s })),
    { value: NO_TICKET, label: t('menuEdit.stationNone'), line: t('menuEdit.stationNoneLine') },
    { value: NEW_STATION, label: t('menuEdit.stationNew') },
  ];
  const placeable = menu ? lotsToPlace(menu, lots.state.data ?? []) : [];
  const includeGst = menu?.menuPricesIncludeGst !== false;

  function saveRename() {
    if (!rename) return;
    const title = rename.title.trim();
    if (title === '') {
      setRenameError(t('menuEdit.needSectionName'));
      return;
    }
    setRename(null);
    void apply(
      { kind: 'renameSection', sectionId: rename.id, from: rename.from, title },
      t('menuEdit.saved'),
    );
  }

  function startSection() {
    const title = (adding ?? '').trim();
    if (title === '') {
      setAddError(t('menuEdit.needSectionName'));
      return;
    }
    setAdding(null);
    navigation.navigate('CafeDish', { newSection: title });
  }

  return (
    <Screen
      title={t('menuEdit.title')}
      onBack={() => navigation.goBack()}
      backTestID="menu-back"
      action={menu ? moreAction(() => setMore(true), 'menu-more') : undefined}
      testID="menu-edit"
      footer={
        menu && menu.sections.length > 0 ? (
          <PrimaryButton
            label={t('menuEdit.addDish')}
            icon="plus"
            onPress={() => navigation.navigate('CafeDish', {})}
            testID="menu-add-dish"
          />
        ) : undefined
      }
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
        keyboardShouldPersistTaps="handled"
      >
        {banner ? (
          <Notice tone={banner.tone} title={banner.title} line={banner.line} testID="menu-banner" />
        ) : null}
        {state.status === 'failed' && !menu ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="menu-load-error"
          />
        ) : !menu ? (
          <SkeletonList rows={6} testID="menu-loading" />
        ) : menu.sections.length === 0 ? (
          <EmptyState
            icon="dish"
            title={t('menuEdit.emptyTitle')}
            sentence={t('menuEdit.emptyLine')}
            action={{
              label: t('menuEdit.firstSection'),
              onPress: () => {
                setAddError(undefined);
                setAdding('');
              },
              primary: true,
              testID: 'menu-first-section',
            }}
            testID="menu-empty"
          />
        ) : (
          <>
            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder={t('menuEdit.search')}
              label={t('menuEdit.search')}
              clearLabel={t('common.clear')}
              testID="menu-search"
            />
            <AppText variant="secondary" color="textSecondary" testID="menu-stats">
              {menuStats(menu)}
            </AppText>
            {shownSections.length === 0 ? (
              <EmptyState sentence={t('cafe.menuNoMatch')} testID="menu-no-match" />
            ) : null}
            {shownSections.map((s) => (
              <View key={s.id} style={{ gap: tokens.space.xs }} testID={`menu-section-${s.id}`}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="heading" accessibilityRole="header">
                      {s.title}
                    </AppText>
                  </View>
                  <AppText variant="secondary" color="textSecondary">
                    {nb(t('menuEdit.dishCount', { count: s.items.length }))}
                  </AppText>
                  <IconButton
                    icon="moreActions"
                    label={t('menuEdit.sectionMore', { name: s.title })}
                    onPress={() => setSectionId(s.id)}
                    size={MORE_ICON}
                    color="textSecondary"
                    testID={`menu-section-${s.id}-more`}
                  />
                </View>
                <ListCard>
                  {s.items.map((dish, i) => {
                    const off = dish.available === false;
                    const lot = dish.inventoryId ? lotsById.get(dish.inventoryId) : undefined;
                    const line = dotJoin(
                      dishLine(
                        dish,
                        dish.sellMode === 'direct' && (lot || lots.state.status !== 'ready')
                          ? { price: lot?.priceToRetail ?? null }
                          : null,
                      ),
                      dish.spicy ? t('menuEdit.spicy') : null,
                    );
                    return (
                      <View
                        key={dish.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          ...(i === s.items.length - 1
                            ? {}
                            : {
                                borderBottomWidth: 1,
                                borderBottomColor: tokens.color.borderDefault,
                              }),
                        }}
                      >
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t('menuEdit.openDish', { name: dish.name })}
                          onPress={() => navigation.navigate('CafeDish', { dishId: dish.id })}
                          style={({ pressed }) => ({
                            flex: 1,
                            minWidth: 0,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: tokens.space.sm + tokens.space.xs,
                            paddingLeft: tokens.space.md,
                            paddingVertical: tokens.space.sm + tokens.space.xs,
                            opacity: pressed ? 0.85 : off ? 0.7 : 1,
                          })}
                          testID={`menu-dish-${dish.id}`}
                        >
                          <DishThumb
                            name={dish.name}
                            photoKey={dish.photoKey}
                            size={THUMB}
                            testID={`menu-dish-${dish.id}`}
                          />
                          <View style={{ flex: 1, minWidth: 0, gap: tokens.space.xs }}>
                            <View
                              style={{
                                flexDirection: 'row',
                                alignItems: 'flex-start',
                                gap: tokens.space.xs,
                              }}
                            >
                              {dish.foodType ? (
                                <View style={{ paddingTop: tokens.space.xs }}>
                                  <FoodMark food={dish.foodType} />
                                </View>
                              ) : null}
                              <AppText style={{ flex: 1 }}>{dish.name}</AppText>
                            </View>
                            {line ? (
                              <AppText variant="secondary" color="textSecondary">
                                {line}
                              </AppText>
                            ) : null}
                          </View>
                        </Pressable>
                        <Pressable
                          accessibilityRole="switch"
                          accessibilityState={{ checked: !off, busy: flipping === dish.id }}
                          accessibilityLabel={t('cafe.switchLabel', {
                            name: dish.name,
                            state: off ? t('cafe.soldOut') : t('cafe.onSale'),
                          })}
                          onPress={() => void flip(dish)}
                          style={({ pressed }) => ({
                            minHeight: 56,
                            justifyContent: 'center',
                            paddingHorizontal: tokens.space.sm + tokens.space.xs,
                            opacity: flipping === dish.id ? 0.5 : pressed ? 0.85 : 1,
                          })}
                          testID={`soldout-${dish.id}`}
                        >
                          <Chip
                            label={off ? t('cafe.soldOut') : t('cafe.onSale')}
                            tone={off ? 'danger' : 'success'}
                          />
                        </Pressable>
                      </View>
                    );
                  })}
                </ListCard>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      {/* The top bar's more: things about the whole menu. */}
      <BottomSheet
        visible={more}
        title={t('menuEdit.title')}
        closeLabel={t('common.cancel')}
        onClose={() => setMore(false)}
        testID="menu-more-sheet"
      >
        <ListCard>
          <ListRow
            icon="plus"
            label={t('menuEdit.addSection')}
            line={t('menuEdit.addSectionLine')}
            onPress={() => {
              setMore(false);
              setAddError(undefined);
              setAdding('');
            }}
            testID="menu-add-section"
          />
          <ListRow
            icon="dish"
            label={t('menuEdit.extras')}
            line={t('menuEdit.extrasLine')}
            onPress={() => {
              setMore(false);
              navigation.navigate('CafeExtras');
            }}
            testID="menu-extras"
          />
          <ListRow
            icon="count"
            label={t('recipes.title')}
            line={t('recipes.menuLine')}
            onPress={() => {
              setMore(false);
              navigation.navigate('CafeRecipes');
            }}
            testID="menu-recipes"
          />
          <ToggleRow
            label={t('menuEdit.gstInside')}
            line={includeGst ? t('menuEdit.gstInsideLine') : t('menuEdit.gstOnTopLine')}
            value={includeGst}
            onChange={() => {
              setMore(false);
              setAskGst(true);
            }}
            last
            testID="menu-gst"
          />
        </ListCard>
      </BottomSheet>
      <ConfirmSheet
        visible={askGst}
        question={includeGst ? t('menuEdit.gstAskOnTop') : t('menuEdit.gstAskInside')}
        explanation={includeGst ? t('menuEdit.gstOnTopLine') : t('menuEdit.gstInsideLine')}
        confirmLabel={t('menuEdit.change')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setAskGst(false);
          void apply({ kind: 'pricesIncludeGst', value: !includeGst }, t('menuEdit.saved'));
        }}
        onCancel={() => setAskGst(false)}
        testID="menu-gst-ask"
      />

      {/* A new section: its name, then its first dish. */}
      <BottomSheet
        visible={adding != null}
        title={t('menuEdit.newSection')}
        closeLabel={t('common.cancel')}
        onClose={() => setAdding(null)}
        testID="menu-new-section"
      >
        <View style={{ gap: tokens.space.md }}>
          <FormField
            label={t('menuEdit.sectionName')}
            value={adding ?? ''}
            onChangeText={(text) => {
              setAdding(text);
              setAddError(undefined);
            }}
            placeholder={t('menuEdit.sectionNameHint')}
            helper={t('menuEdit.addSectionLine')}
            error={addError}
            autoFocus
            onSubmitEditing={startSection}
            testID="menu-new-section-name"
          />
          <PrimaryButton
            label={t('menuEdit.addFirstDish')}
            onPress={startSection}
            testID="menu-new-section-next"
          />
        </View>
      </BottomSheet>

      {/* One section's more. */}
      <BottomSheet
        visible={open != null}
        title={open?.title ?? ''}
        closeLabel={t('common.cancel')}
        onClose={() => setSectionId(null)}
        testID="menu-section-sheet"
      >
        {open ? (
          <ListCard>
            <ListRow
              icon="plus"
              label={t('menuEdit.addDishHere')}
              onPress={() => {
                setSectionId(null);
                navigation.navigate('CafeDish', { sectionId: open.id });
              }}
              testID="menu-section-add"
            />
            <ListRow
              icon="edit"
              label={t('menuEdit.renameSection')}
              onPress={() => {
                setSectionId(null);
                setRenameError(undefined);
                setRename({ id: open.id, from: open.title, title: open.title });
              }}
              testID="menu-section-rename"
            />
            {openAt > 0 ? (
              <ListRow
                icon="chevronUp"
                label={t('menuEdit.moveUp')}
                onPress={() => {
                  setSectionId(null);
                  void apply(
                    { kind: 'moveSection', sectionId: open.id, by: -1 },
                    t('menuEdit.moved', { name: open.title }),
                  );
                }}
                testID="menu-section-up"
              />
            ) : null}
            {menu && openAt < menu.sections.length - 1 ? (
              <ListRow
                icon="chevronDown"
                label={t('menuEdit.moveDown')}
                onPress={() => {
                  setSectionId(null);
                  void apply(
                    { kind: 'moveSection', sectionId: open.id, by: 1 },
                    t('menuEdit.moved', { name: open.title }),
                  );
                }}
                testID="menu-section-down"
              />
            ) : null}
            <ListRow
              icon="kitchen"
              label={t('menuEdit.sectionStation')}
              line={t('menuEdit.sectionStationLine')}
              onPress={() => {
                setSectionId(null);
                setStationFor(open.id);
              }}
              testID="menu-section-station"
            />
            <ListRow
              icon="products"
              label={t('menuEdit.addStockItem')}
              line={t('menuEdit.addStockItemLine')}
              onPress={() => {
                setSectionId(null);
                setStockFor(open.id);
              }}
              testID="menu-section-stock"
            />
            <ListRow
              icon="trash"
              label={t('menuEdit.deleteSection')}
              onPress={() => {
                setSectionId(null);
                setDeleting(open.id);
              }}
              last
              testID="menu-section-delete"
            />
          </ListCard>
        ) : null}
      </BottomSheet>
      <BottomSheet
        visible={rename != null}
        title={t('menuEdit.renameSection')}
        closeLabel={t('common.cancel')}
        onClose={() => setRename(null)}
        testID="menu-rename"
      >
        <View style={{ gap: tokens.space.md }}>
          <FormField
            label={t('menuEdit.sectionName')}
            value={rename?.title ?? ''}
            onChangeText={(text) => {
              setRename((r) => (r ? { ...r, title: text } : r));
              setRenameError(undefined);
            }}
            error={renameError}
            autoFocus
            onSubmitEditing={saveRename}
            testID="menu-rename-name"
          />
          <PrimaryButton label={t('cafe.save')} onPress={saveRename} testID="menu-rename-save" />
        </View>
      </BottomSheet>
      <OptionSheet
        visible={stationFor != null}
        title={t('menuEdit.sectionStation')}
        options={stationOptions}
        value={null}
        onPick={(picked) => {
          const id = stationFor;
          setStationFor(null);
          if (!id) return;
          if (picked === NEW_STATION) setNewStation({ id, name: '' });
          else
            void apply(
              { kind: 'sectionStation', sectionId: id, station: picked },
              t('menuEdit.saved'),
            );
        }}
        onCancel={() => setStationFor(null)}
        testID="menu-station"
      />
      <BottomSheet
        visible={newStation != null}
        title={t('menuEdit.stationNew')}
        closeLabel={t('common.cancel')}
        onClose={() => setNewStation(null)}
        testID="menu-station-new"
      >
        <View style={{ gap: tokens.space.md }}>
          <FormField
            label={t('menuEdit.stationName')}
            value={newStation?.name ?? ''}
            onChangeText={(text) => setNewStation((s) => (s ? { ...s, name: text } : s))}
            placeholder={t('menuEdit.stationNameHint')}
            autoCapitalize="characters"
            autoFocus
            testID="menu-station-new-name"
          />
          <PrimaryButton
            label={t('menuEdit.useStation')}
            onPress={() => {
              const station = (newStation?.name ?? '').trim().toUpperCase();
              const id = newStation?.id;
              if (!id || station === '') return;
              setNewStation(null);
              void apply({ kind: 'sectionStation', sectionId: id, station }, t('menuEdit.saved'));
            }}
            testID="menu-station-new-save"
          />
        </View>
      </BottomSheet>
      <ConfirmSheet
        visible={doomed != null}
        question={t('menuEdit.deleteSectionAsk', { name: doomed?.title ?? '' })}
        explanation={t('menuEdit.deleteSectionLine', { count: doomed?.items.length ?? 0 })}
        confirmLabel={t('menuEdit.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setDeleting(null);
          if (!doomed) return;
          void apply(
            { kind: 'deleteSection', sectionId: doomed.id, dishIds: doomed.items.map((d) => d.id) },
            t('menuEdit.deleted', { name: doomed.title }),
          );
        }}
        onCancel={() => setDeleting(null)}
        testID="menu-delete-section"
      />

      {/* A stock lot placed in a section: the lot owns its price and stock. */}
      <BottomSheet
        visible={stockFor != null}
        title={t('menuEdit.addStockItem')}
        closeLabel={t('common.cancel')}
        onClose={() => setStockFor(null)}
        testID="menu-stock"
      >
        {lots.state.status === 'failed' ? (
          <Notice
            tone="danger"
            title={errorText(lots.state.error).title}
            action={{ label: t('common.retry'), onPress: lots.reload }}
            testID="menu-stock-error"
          />
        ) : lots.state.status === 'loading' ? (
          <SkeletonList rows={3} testID="menu-stock-loading" />
        ) : placeable.length === 0 ? (
          <AppText color="textSecondary" testID="menu-stock-none">
            {(lots.state.data ?? []).length === 0
              ? t('menuEdit.noStockItems')
              : t('menuEdit.allStockPlaced')}
          </AppText>
        ) : (
          <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
            <ListCard>
              {placeable.map((lot, i) => (
                <ListRow
                  key={lot.id}
                  label={lot.name ?? ''}
                  line={dotJoin(
                    rupeesShort(lot.priceToRetail ?? 0),
                    nb(t('menuEdit.inStock', { count: lot.currentCount ?? 0 })),
                  )}
                  onPress={() => {
                    const id = stockFor;
                    setStockFor(null);
                    if (!id) return;
                    void apply(
                      {
                        kind: 'addDish',
                        sectionId: id,
                        dish: {
                          id: newMenuId(),
                          name: lot.name ?? t('menuEdit.stockItem'),
                          sellingPrice: null,
                          sellMode: 'direct',
                          inventoryId: lot.id,
                          available: true,
                          department: '',
                        },
                      },
                      t('menuEdit.added', { name: lot.name ?? '' }),
                    );
                  }}
                  last={i === placeable.length - 1}
                  testID={`menu-stock-${lot.id}`}
                />
              ))}
            </ListCard>
          </ScrollView>
        )}
      </BottomSheet>
    </Screen>
  );
}
