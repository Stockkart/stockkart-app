/**
 * Low stock (the web's Inventory Alert page): products at or below their alert level
 * (`GET /inventory/low-stock`), critical ones first (at or below half the level, the web's rule).
 * The server filters one page of all lots at a time, so the phone reads the pages one after
 * another (50 a page, up to 10) and says how many products it has checked. Stock and alert level
 * are shown as the web shows them. "Set alert" (only for who may edit products) changes the level
 * (`PUT /inventory/{id} {thresholdCount}`, at least 1). Tap a product for its detail.
 */
import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import type { LowStockItem } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  BottomSheet,
  Chip,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
  TextButton,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count } from '../../lib/money';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { webLink } from '../featureMap';
import {
  afterThresholdSet,
  canSetThreshold,
  lowStockLevel,
  scanLowStock,
  sortLowStock,
  thresholdValue,
  type LowStockScan,
} from './reminderView';

type Load =
  | { status: 'loading'; scan: LowStockScan | null }
  | { status: 'ready'; scan: LowStockScan }
  | { status: 'failed'; scan: LowStockScan | null; error: unknown };

export function LowStockScreen() {
  const { client, openUrl, webUrl } = useServices();
  const shop = useShop();
  const shopData = useShopData();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [load, setLoad] = useState<Load>({ status: 'loading', scan: null });
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState<LowStockItem | null>(null);
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [saveFailure, setSaveFailure] = useState<unknown>(null);
  const run = useRef(0);

  const start = useCallback(
    (refresh: boolean) => {
      const id = ++run.current;
      if (refresh) setRefreshing(true);
      else setLoad((l) => ({ status: 'loading', scan: l.scan }));
      scanLowStock(
        (page, size) => client.lowStock(page, size),
        (scan) => {
          if (id === run.current) setLoad({ status: scan.done ? 'ready' : 'loading', scan });
        },
        () => id !== run.current,
      ).then(
        (scan) => {
          if (id !== run.current) return;
          setLoad({ status: 'ready', scan });
          setRefreshing(false);
        },
        (error: unknown) => {
          if (id !== run.current) return;
          setLoad((l) => ({ status: 'failed', scan: l.scan, error }));
          setRefreshing(false);
        },
      );
    },
    [client],
  );

  useEffect(() => {
    start(false);
    return () => {
      run.current += 1;
    };
  }, [start, shop.shopId]);

  const access = shopData.state.status === 'ready' ? shopData.state.data.access : null;
  const mayEdit = canSetThreshold(access);
  const scan = load.scan;
  const rows = sortLowStock(scan?.rows ?? []);
  const failure = load.status === 'failed' ? errorText(load.error) : null;

  function openSheet(item: LowStockItem) {
    setEditing(item);
    setTyped(String(item.thresholdCount));
    setTypedError(undefined);
    setSaveFailure(null);
  }

  async function saveThreshold() {
    if (!editing || saving) return;
    const value = thresholdValue(typed);
    setTypedError(value === null ? t('lowStock.alertInvalid') : undefined);
    if (value === null) return;
    setSaving(true);
    setSaveFailure(null);
    try {
      await client.setThreshold(editing.id, value);
      setLoad((l) =>
        l.scan
          ? { ...l, scan: { ...l.scan, rows: afterThresholdSet(l.scan.rows, editing.id, value) } }
          : l,
      );
      setEditing(null);
    } catch (error) {
      setSaveFailure(error);
    } finally {
      setSaving(false);
    }
  }

  const progress = !scan
    ? null
    : scan.capped
    ? t('lowStock.checkedCapped', { checked: count(scan.checked), total: count(scan.total) })
    : scan.done
    ? t('lowStock.checkedAll', { total: count(scan.total) })
    : t('lowStock.checking', { checked: count(scan.checked), total: count(scan.total) });
  const saveFailureText = saveFailure ? errorText(saveFailure) : null;

  return (
    <Screen
      title={t('lowStock.title')}
      onBack={() => navigation.goBack()}
      backTestID="low-stock-back"
      testID="low-stock"
    >
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => start(true)}
            colors={[tokens.color.brand]}
          />
        }
        ItemSeparatorComponent={() => <View style={{ height: tokens.space.sm }} />}
        ListHeaderComponent={
          <View style={{ gap: tokens.space.md, marginBottom: tokens.space.md }}>
            <AppText variant="secondary" color="textSecondary">
              {t('lowStock.intro')}
            </AppText>
            {failure ? (
              <Notice
                tone={failure.line ? 'warning' : 'danger'}
                title={failure.title}
                line={failure.line}
                action={
                  failure.retry
                    ? { label: t('common.retry'), icon: 'refresh', onPress: () => start(false) }
                    : undefined
                }
                testID="low-stock-error"
              />
            ) : null}
            {load.status === 'loading' && rows.length === 0 ? (
              <SkeletonList rows={5} testID="low-stock-loading" />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          load.status === 'ready' ? (
            <EmptyState sentence={t('lowStock.none')} testID="low-stock-none" />
          ) : null
        }
        ListFooterComponent={
          progress && !failure ? (
            <View style={{ gap: tokens.space.sm, marginTop: tokens.space.md }}>
              <AppText
                variant="secondary"
                color="textSecondary"
                align="center"
                testID="low-stock-progress"
              >
                {progress}
              </AppText>
              {scan?.capped ? (
                <TextButton
                  label={t('common.openOnComputer')}
                  icon="computer"
                  link
                  onPress={() => openUrl(webLink(webUrl, { path: '/dashboard/inventory-alert' }))}
                  testID="low-stock-computer"
                />
              ) : null}
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const critical = lowStockLevel(item) === 'critical';
          return (
            <ListCard>
              <ListRow
                icon="products"
                label={item.name ?? item.barcode ?? t('common.unnamed')}
                line={t('home.lowStockLine', {
                  left: count(item.currentCount),
                  threshold: count(item.thresholdCount),
                })}
                trailing={
                  <Chip
                    label={critical ? t('lowStock.critical') : t('lowStock.low')}
                    tone={critical ? 'danger' : 'warning'}
                    testID={`low-stock-${item.id}-level`}
                  />
                }
                onPress={() => navigation.navigate('ProductDetail', { id: item.id })}
                last={!mayEdit}
                testID={`low-stock-row-${item.id}`}
              />
              {mayEdit ? (
                <ListRow
                  icon="bell"
                  label={t('lowStock.setAlert')}
                  onPress={() => openSheet(item)}
                  last
                  testID={`low-stock-set-${item.id}`}
                />
              ) : null}
            </ListCard>
          );
        }}
        testID="low-stock-list"
      />
      <BottomSheet
        visible={editing !== null}
        closeLabel={t('common.cancel')}
        onClose={() => setEditing(null)}
        testID="low-stock-sheet"
      >
        {editing ? (
          <View style={{ gap: tokens.space.md }}>
            <AppText variant="heading" accessibilityRole="header">
              {editing.name ?? t('common.unnamed')}
            </AppText>
            <AppText color="textSecondary">
              {t('lowStock.sheetNow', {
                left: count(editing.currentCount),
                threshold: count(editing.thresholdCount),
              })}
            </AppText>
            {saveFailureText ? (
              <Notice
                tone="danger"
                title={saveFailureText.title}
                line={saveFailureText.line}
                testID="low-stock-sheet-error"
              />
            ) : null}
            <FormField
              label={t('lowStock.alertAt')}
              value={typed}
              onChangeText={(v) => setTyped(v.replace(/\D/g, ''))}
              keyboardType="number-pad"
              maxLength={7}
              error={typedError}
              helper={t('lowStock.alertHelper')}
              testID="low-stock-sheet-value"
            />
            <PrimaryButton
              label={t('lowStock.save')}
              onPress={() => void saveThreshold()}
              loading={saving}
              testID="low-stock-sheet-save"
            />
            <TextButton
              label={t('common.cancel')}
              onPress={() => setEditing(null)}
              testID="low-stock-sheet-cancel"
            />
          </View>
        ) : null}
      </BottomSheet>
    </Screen>
  );
}
