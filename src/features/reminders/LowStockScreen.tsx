/**
 * Low stock (the web's Inventory Alert page): products at or below their alert level
 * (`GET /inventory/low-stock`), the lowest first (at or below half the level first, the web's
 * rule). A count is red when a quarter of the level or less is left; a product with nothing left
 * says "Out of stock". One row per
 * product: tap the name for the product, "Set alert" at the end of the row for its level.
 * The server filters one page of all lots at a time, so the phone reads the pages one after
 * another (50 a page, up to 10) and says how many products it has checked. Stock and alert level
 * are shown as the web shows them. "Set alert" (only for who may edit products) changes the level
 * (`PUT /inventory/{id} {thresholdCount}`, at least 1). Tap a product for its detail.
 */
import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { LowStockItem } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  BottomSheet,
  Chip,
  EmptyState,
  FormField,
  Icon,
  Notice,
  PrimaryButton,
  Screen,
  ROW_CHEVRON_SIZE,
  ROW_HEIGHT,
  SkeletonList,
  talkbackLabel,
  TextButton,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count } from '../../lib/money';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { webLink } from '../featureMap';
import { GroupedList } from '../sales/GroupedList';
import {
  afterThresholdSet,
  canSetThreshold,
  scanLowStock,
  sortLowStock,
  stockUrgent,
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
      <GroupedList
        rows={rows}
        keyOf={(r) => r.id}
        refreshing={refreshing}
        onRefresh={() => start(true)}
        header={
          <>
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
          </>
        }
        empty={
          load.status === 'ready' ? (
            <EmptyState icon="products" sentence={t('lowStock.none')} testID="low-stock-none" />
          ) : null
        }
        footer={
          progress && !failure ? (
            <View style={{ gap: tokens.space.sm }}>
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
        renderRow={(item, last) => (
          <LowStockRow
            item={item}
            last={last}
            onOpen={() => navigation.navigate('ProductDetail', { id: item.id })}
            onSetAlert={mayEdit ? () => openSheet(item) : undefined}
          />
        )}
        testID="low-stock-list"
      />
      <BottomSheet
        visible={editing !== null}
        closeLabel={t('common.cancel')}
        onClose={() => setEditing(null)}
        title={editing ? editing.name ?? t('common.unnamed') : undefined}
        testID="low-stock-sheet"
      >
        {editing ? (
          <View style={{ gap: tokens.space.md }}>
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
              onChangeText={(v) => {
                setTyped(v.replace(/\D/g, ''));
                setTypedError(undefined);
              }}
              numeric="whole"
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
          </View>
        ) : null}
      </BottomSheet>
    </Screen>
  );
}

/**
 * One low-stock product: its name and "3 left · alert at 10" open the product; "Set alert" at the
 * end of the same row opens the alert sheet (two separate buttons side by side, never one inside
 * the other).
 */
function LowStockRow({
  item,
  last,
  onOpen,
  onSetAlert,
}: {
  item: LowStockItem;
  last: boolean;
  onOpen: () => void;
  onSetAlert?: () => void;
}) {
  const { tokens } = useTheme();
  const name = item.name ?? item.barcode ?? t('common.unnamed');
  const line = t('home.lowStockLine', {
    left: count(item.currentCount),
    threshold: count(item.thresholdCount),
  });
  const out = (item.currentCount ?? 0) <= 0;
  const urgent = stockUrgent(item);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: ROW_HEIGHT,
        paddingLeft: tokens.space.md,
        paddingRight: onSetAlert ? tokens.space.xs : tokens.space.md,
        ...(last ? {} : { borderBottomWidth: 1, borderBottomColor: tokens.color.borderDefault }),
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={talkbackLabel(name, out ? t('lowStock.out') : undefined, line)}
        onPress={onOpen}
        style={({ pressed }) => ({
          flex: 1,
          minWidth: 0,
          paddingVertical: tokens.space.sm,
          opacity: pressed ? 0.85 : 1,
        })}
        testID={`low-stock-row-${item.id}`}
      >
        <AppText>{name}</AppText>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: tokens.space.sm,
            marginTop: tokens.space.xs,
          }}
        >
          {out ? (
            <Chip label={t('lowStock.out')} tone="danger" testID={`low-stock-${item.id}-level`} />
          ) : null}
          <AppText
            variant="secondary"
            color={urgent ? 'danger' : 'textSecondary'}
            testID={`low-stock-${item.id}-line`}
          >
            {line}
          </AppText>
        </View>
      </Pressable>
      {onSetAlert ? (
        <TextButton
          label={t('lowStock.setAlert')}
          link
          onPress={onSetAlert}
          accessibilityLabel={t('lowStock.setAlertFor', { name })}
          style={{ width: 'auto', paddingHorizontal: tokens.space.sm + tokens.space.xs }}
          testID={`low-stock-set-${item.id}`}
        />
      ) : (
        <Icon name="chevron" size={ROW_CHEVRON_SIZE} color="textSecondary" />
      )}
    </View>
  );
}
