/**
 * One batch of a product: what the desktop's product details show and let a user do, laid out for
 * a phone. Opened from a search row (drawn at once from the row's data, then refreshed) or a Home
 * low-stock row (loaded). The name heads the page (the top bar says "Product"); under it three
 * short cards (stock, prices, details), the supplier, the product's other batches, and the things
 * to do next. Every action shows only when the server would allow it for this user:
 *
 * - Add to bill (the desktop's "Add to Cart"), pinned at the bottom; a cafe adds from its menu.
 * - Edit details and Set alert level follow `/shops/me/access` `productSearch` (owner, edit mode,
 *   editable fields); Change price follows the same grant for the price fields.
 * - Correct stock needs the stock-correction grant.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import type { InventoryItem } from '../../api/contracts';
import { useBill, useServices, useShop } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  BottomSheet,
  Card,
  Chip,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
  SummaryBar,
  TextButton,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused, itemAdded } from '../../theme/haptics';
import { grantedPriceFields } from '../sales/pricingView';
import { alertLevelValue, canEditDetails, canSetAlert } from './productEdit';
import {
  batchRowLabel,
  batchRowLine,
  detailSections,
  lowStock,
  outOfStock,
  sellingPrice,
  stockWords,
} from './productView';

/** How many other batches of the product the page lists. */
const OTHER_BATCHES = 20;

export function ProductDetailScreen() {
  const { client } = useServices();
  const shop = useShop();
  const shopData = useShopData();
  const { bill } = useBill();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'ProductDetail'>>();
  const { tokens } = useTheme();
  const params = route.params;
  const start = 'item' in params ? params.item : null;
  const id = start ? start.id : (params as { id: string }).id;
  const cafe = shop.verticalId === 'cafe';

  const { state, reload } = useLoad(() => client.inventoryItem(id), [client, id]);
  // An edit or a price change made from here shows when the user comes back.
  useFocusReload(reload);
  // The alert level just saved here, shown before the next reload brings it.
  const [patched, setPatched] = useState<Pick<InventoryItem, 'thresholdCount'> | null>(null);
  // The full answer has no `id` and no shop-wide available count: those stay from the row.
  const item: InventoryItem | null =
    state.data || start
      ? ({
          ...(start ?? {}),
          ...(state.data ?? {}),
          ...(patched ?? {}),
          id,
          ...(start?.availableCount != null ? { availableCount: start.availableCount } : {}),
        } as InventoryItem)
      : null;
  const failure = state.status === 'failed' ? errorText(state.error) : null;

  const access = shopData.state.status === 'ready' ? shopData.state.data.access : null;
  const extras =
    shopData.state.status === 'ready'
      ? shopData.state.data.stockFields.filter((f) => f.storage === 'extension')
      : [];
  const mayEdit = canEditDetails(access, extras);
  const mayPrice = grantedPriceFields(access).length > 0;
  const mayAlert = canSetAlert(access);
  const mayCorrect = Boolean(access?.stockCorrection?.canCreate);

  const vendorId = item?.vendorId ?? null;
  const vendor = useLoad(
    () => (vendorId ? client.vendor(vendorId) : Promise.resolve(null)),
    [client, vendorId],
  );
  const name = item?.name ?? null;
  const company = item?.companyName ?? null;
  const others = useLoad(async () => {
    if (!name) return [];
    const answer = await client.searchProducts({
      text: null,
      textMode: null,
      filters: [{ field: 'productName', op: 'in', values: [name] }],
      match: 'all',
      facets: [],
      sort: null,
      page: 0,
      size: OTHER_BATCHES,
      includeZeroStock: true,
      surface: cafe ? 'ingredient-search' : 'product-search',
    });
    return answer.data.filter(
      (row) => row.id !== id && (row.companyName ?? null) === (company ?? null),
    );
  }, [client, id, name, company, cafe]);
  const otherBatches = others.state.data ?? [];

  const [alertOpen, setAlertOpen] = useState(false);
  const [added, setAdded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function addToBill() {
    if (!item || inFlight.current) return;
    setProblem(null);
    if (outOfStock(item)) {
      setProblem(t('product.cannotAddSoldOut'));
      return;
    }
    if (sellingPrice(item) == null) {
      setProblem(t('product.cannotAddNoPrice'));
      return;
    }
    inFlight.current = true;
    setAdding(true);
    try {
      await bill.add(item);
      void itemAdded();
      setAdded(true);
    } catch (error) {
      void actionRefused();
      setProblem(errorText(error).title);
    } finally {
      inFlight.current = false;
      setAdding(false);
    }
  }

  return (
    <Screen
      title={cafe ? t('product.ingredientTitle') : t('product.title')}
      onBack={() => navigation.goBack()}
      backTestID="product-back"
      scroll
      testID="product"
      footer={
        item && !cafe ? (
          <SummaryBar
            text={added ? t('product.addedToBill') : stockWords(item)}
            amount={rupees(sellingPrice(item))}
            message={problem ?? undefined}
            testID="product-bar"
          >
            {added ? (
              <PrimaryButton
                label={t('product.openBill')}
                onPress={() => navigation.navigate('Main', { screen: 'Sell' })}
                testID="product-open-bill"
              />
            ) : (
              <PrimaryButton
                label={t('product.addToBill')}
                icon="sell"
                onPress={() => void addToBill()}
                loading={adding}
                testID="product-add-to-bill"
              />
            )}
          </SummaryBar>
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failure && !item ? (
          <Notice
            tone="danger"
            title={failure.title}
            action={
              failure.retry
                ? { label: t('common.retry'), icon: 'refresh', onPress: reload }
                : undefined
            }
            testID="product-error"
          />
        ) : null}
        {item ? (
          <View style={{ gap: tokens.space.xs }}>
            <AppText variant="heading" accessibilityRole="header" testID="product-name">
              {item.name ?? t('common.unnamed')}
            </AppText>
            {outOfStock(item) || lowStock(item) ? (
              <Chip
                label={outOfStock(item) ? t('product.soldOut') : t('product.lowChip')}
                tone={outOfStock(item) ? 'danger' : 'warning'}
                icon="warning"
                testID="product-stock-chip"
              />
            ) : null}
          </View>
        ) : null}
        {item ? (
          detailSections(item, extras).map((section) => (
            <View key={section.id} style={{ gap: tokens.space.xs }}>
              <AppText variant="secondary" color="textSecondary" accessibilityRole="header">
                {section.title}
              </AppText>
              <Card flush testID={`product-${section.id}`}>
                {section.rows.map((row, i, rows) => (
                  <View
                    key={row.key}
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      gap: tokens.space.md,
                      padding: tokens.space.md,
                      borderBottomWidth: i === rows.length - 1 ? 0 : 1,
                      borderBottomColor: tokens.color.borderDefault,
                    }}
                    testID={`product-row-${row.key}`}
                  >
                    <AppText color="textSecondary">{row.label}</AppText>
                    <AppText style={{ flexShrink: 1 }} align="right">
                      {row.value}
                    </AppText>
                  </View>
                ))}
              </Card>
            </View>
          ))
        ) : state.status === 'loading' ? (
          <SkeletonList rows={6} testID="product-loading" />
        ) : null}

        {item && vendorId && vendor.state.data ? (
          <View style={{ gap: tokens.space.xs }}>
            <AppText variant="secondary" color="textSecondary" accessibilityRole="header">
              {t('product.sectionVendor')}
            </AppText>
            <ListCard testID="product-vendor">
              <ListRow
                icon="vendor"
                label={vendor.state.data.name}
                line={
                  dotJoin(vendor.state.data.companyName, vendor.state.data.contactPhone) ||
                  undefined
                }
                onPress={() =>
                  navigation.navigate('VendorDetail', {
                    vendorId,
                    name: vendor.state.data?.name,
                  })
                }
                last
                testID="product-vendor-row"
              />
            </ListCard>
          </View>
        ) : null}

        {item && otherBatches.length > 0 ? (
          <View style={{ gap: tokens.space.xs }}>
            <AppText variant="secondary" color="textSecondary" accessibilityRole="header">
              {t('product.sectionBatches')}
            </AppText>
            <ListCard testID="product-batches">
              {otherBatches.map((row, i) => (
                <ListRow
                  key={row.id}
                  label={batchRowLabel(row)}
                  line={batchRowLine(row)}
                  lineTone={outOfStock(row) ? 'danger' : 'secondary'}
                  amount={rupees(sellingPrice(row))}
                  onPress={() => navigation.push('ProductDetail', { item: row })}
                  last={i === otherBatches.length - 1}
                  testID={`product-batch-${row.id}`}
                />
              ))}
            </ListCard>
          </View>
        ) : null}

        {item ? (
          <ListCard testID="product-actions">
            {mayEdit ? (
              <ListRow
                icon="edit"
                label={t('product.edit')}
                line={t('product.editLine')}
                onPress={() => navigation.navigate('ProductEdit', { item })}
                testID="product-edit"
              />
            ) : null}
            {mayPrice ? (
              <ListRow
                icon="price"
                label={t('product.changePrice')}
                onPress={() => navigation.navigate('PriceEdit', { item })}
                testID="product-change-price"
              />
            ) : null}
            {mayAlert ? (
              <ListRow
                icon="bell"
                label={t('product.setAlert')}
                line={
                  item.thresholdCount != null && item.thresholdCount > 0
                    ? t('product.alertAt', { count: count(item.thresholdCount) })
                    : t('product.alertNone')
                }
                onPress={() => setAlertOpen(true)}
                testID="product-set-alert"
              />
            ) : null}
            {mayCorrect ? (
              <ListRow
                icon="count"
                label={t('product.correctStock')}
                line={t('product.correctStockLine')}
                onPress={() => navigation.navigate('StockCorrections')}
                testID="product-correct-stock"
              />
            ) : null}
            <ListRow
              icon="addStock"
              label={t('product.addStock')}
              line={t('product.addStockLine')}
              onPress={() => navigation.navigate('StockEntry')}
              last
              testID="product-add-stock"
            />
          </ListCard>
        ) : null}
      </View>

      {item ? (
        <AlertSheet
          visible={alertOpen}
          item={item}
          onClose={() => setAlertOpen(false)}
          onSaved={(level) => {
            setPatched({ thresholdCount: level });
            setAlertOpen(false);
          }}
        />
      ) : null}
    </Screen>
  );
}

/** The low-stock alert level of a batch: a whole number, or no alert. */
function AlertSheet({
  visible,
  item,
  onClose,
  onSaved,
}: {
  visible: boolean;
  item: InventoryItem;
  onClose: () => void;
  onSaved: (level: number | null) => void;
}) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const current =
    item.thresholdCount != null && item.thresholdCount > 0 ? item.thresholdCount : null;
  const [text, setText] = useState(current === null ? '' : String(current));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const inFlight = useRef(false);
  const [shown, setShown] = useState(visible);
  if (shown !== visible) {
    setShown(visible);
    if (visible) {
      setText(current === null ? '' : String(current));
      setError(null);
    }
  }

  async function run(kind: 'save' | 'remove') {
    if (inFlight.current) return;
    const level = kind === 'save' ? alertLevelValue(text) : null;
    if (kind === 'save' && (level === null || level < 1)) {
      setError(t('lowStock.alertInvalid'));
      return;
    }
    inFlight.current = true;
    setBusy(kind);
    setError(null);
    try {
      if (level !== null) await client.setThreshold(item.id, level);
      else await client.updateProduct(item.id, { clearFields: ['thresholdCount'] });
      onSaved(level);
    } catch (failure) {
      setError(errorText(failure).title);
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onClose}
      title={t('product.setAlert')}
      testID="product-alert-sheet"
    >
      <View style={{ gap: tokens.space.md }}>
        <FormField
          label={t('lowStock.alertAt')}
          value={text}
          numeric="whole"
          maxLength={7}
          onChangeText={(next) => {
            setText(next);
            setError(null);
          }}
          helper={t('product.alertHelper', { stock: stockWords(item) })}
          error={error ?? undefined}
          testID="product-alert-level"
        />
        <View style={{ gap: tokens.space.xs }}>
          <PrimaryButton
            label={t('lowStock.save')}
            onPress={() => void run('save')}
            loading={busy === 'save'}
            disabled={busy === 'remove'}
            testID="product-alert-save"
          />
          {current !== null ? (
            <TextButton
              label={t('product.alertRemove')}
              onPress={() => void run('remove')}
              loading={busy === 'remove'}
              disabled={busy === 'save'}
              testID="product-alert-remove"
            />
          ) : null}
        </View>
      </View>
    </BottomSheet>
  );
}
