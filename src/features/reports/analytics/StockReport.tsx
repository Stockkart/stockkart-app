/**
 * Analytics → Stock (the web's Inventory tab): the shop's batches as they are now. The summary,
 * the stock value split and the expiry counts as charts, then the six lists with the server's
 * "Show more" pages and every column of a row in its sheet. The web's three thresholds are behind
 * the filter button; left empty, the server's own rules apply.
 */
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type {
  StockAnalyticsRow,
  StockList,
  StockPagedList,
  StockThresholds,
} from '../../../api/reportsContracts';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  EmptyState,
  FormField,
  PrimaryButton,
  SecondaryButton,
  TextButton,
  useFormErrors,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { count, rupees } from '../../../lib/money';
import { useTheme } from '../../../theme';
import { ChartCard, RankBars, SplitBar } from '../charts/Charts';
import { ChartSection } from '../charts/ChartSection';
import { useLazyLoad } from '../charts/LazyCharts';
import { FigureCard, ItemList, ReportProblem, ReportSkeleton } from '../ReportParts';
import {
  expiryRows,
  isPagedList,
  STOCK_LIST_LABEL,
  STOCK_LISTS,
  stockFigures,
  stockListCount,
  stockRowItem,
  stockValueSlices,
  thresholdOf,
} from './analyticsCharts';
import { AnalyticsFrame, useRefresh, useRefreshing } from './AnalyticsParts';

type Field = 'low' | 'dead' | 'soon';

export function StockReport() {
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const [limits, setLimits] = useState<StockThresholds>({});
  const [list, setList] = useState<StockList>('lowStockItems');
  const [editing, setEditing] = useState(false);
  const [low, setLow] = useState('');
  const [dead, setDead] = useState('');
  const [soon, setSoon] = useState('');
  const form = useFormErrors<Field>();
  const refresh = useRefresh();
  const base = [
    client,
    shop.shopId,
    limits.lowStockThreshold,
    limits.deadStockDays,
    limits.expiringSoonDays,
    refresh.key,
  ] as const;

  const main = useLazyLoad(() => client.stockAnalytics(limits), base);
  const expiry = useLazyLoad(() => client.expiryBuckets(limits.expiringSoonDays), base);
  const data = main.state.data;
  const refreshing = useRefreshing(refresh, main.state.status === 'loading');

  // "Show more" pages of the chosen list, appended to what the first call sent.
  const [extra, setExtra] = useState<StockAnalyticsRow[]>([]);
  const [pages, setPages] = useState(0);
  const [total, setTotal] = useState<number | null>(null);
  const [more, setMore] = useState<{ loading: boolean; error: unknown }>({
    loading: false,
    error: null,
  });
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    setExtra([]);
    setPages(0);
    setTotal(null);
    setMore({ loading: false, error: null });
  }, [list, data]);

  const first: StockAnalyticsRow[] = data && list !== 'allItems' ? data[list] ?? [] : [];
  const rows = [...first, ...extra];
  const listTotal = total ?? (data ? stockListCount(data, list) : null);
  const paged = isPagedList(list);
  const canLoadMore = paged && data != null && listTotal != null && rows.length < listTotal;

  function loadMore() {
    if (more.loading || !isPagedList(list)) return;
    const gen = generation.current;
    // "All" is not in the first answer: its first page is page 0.
    const page = list === 'allItems' ? pages : pages + 1;
    setMore({ loading: true, error: null });
    client.stockAnalyticsItems({ list: list as StockPagedList, page, ...limits }).then(
      (answer) => {
        if (gen !== generation.current) return;
        const known = new Set(rows.map((r) => r.inventoryId));
        setExtra((was) => [...was, ...answer.items.filter((r) => !known.has(r.inventoryId))]);
        setPages((p) => p + 1);
        setTotal(answer.total);
        setMore({ loading: false, error: null });
      },
      (error: unknown) => {
        if (gen !== generation.current) return;
        setMore({ loading: false, error });
      },
    );
  }

  const listChoices: readonly Choice<StockList>[] = STOCK_LISTS.map((key) => {
    const n = data ? stockListCount(data, key) : null;
    return {
      value: key,
      label:
        n != null
          ? t('analytics.listWithCount', { list: t(STOCK_LIST_LABEL[key]), count: count(n) })
          : t(STOCK_LIST_LABEL[key]),
    };
  });

  function openLimits() {
    setLow(limits.lowStockThreshold ? String(limits.lowStockThreshold) : '');
    setDead(limits.deadStockDays ? String(limits.deadStockDays) : '');
    setSoon(limits.expiringSoonDays ? String(limits.expiringSoonDays) : '');
    form.clearAll();
    setEditing(true);
  }
  function applyLimits() {
    const parsed = { low: thresholdOf(low), dead: thresholdOf(dead), soon: thresholdOf(soon) };
    const bad = t('analytics.limitWhole');
    if (
      !form.show({
        low: parsed.low === 'invalid' ? bad : undefined,
        dead: parsed.dead === 'invalid' ? bad : undefined,
        soon: parsed.soon === 'invalid' ? bad : undefined,
      })
    ) {
      return;
    }
    setLimits({
      lowStockThreshold: parsed.low as number | undefined,
      deadStockDays: parsed.dead as number | undefined,
      expiringSoonDays: parsed.soon as number | undefined,
    });
    setEditing(false);
  }
  const limited =
    limits.lowStockThreshold != null ||
    limits.deadStockDays != null ||
    limits.expiringSoonDays != null;

  return (
    <AnalyticsFrame
      title={t('analytics.stock')}
      note={limited ? t('analytics.stockNowLimits') : t('analytics.stockNow')}
      refreshing={refreshing}
      onRefresh={refresh.refresh}
      action={{
        icon: 'filter',
        label: t('analytics.limits'),
        onPress: openLimits,
        testID: 'stock-limits',
      }}
    >
      {main.state.status === 'failed' ? (
        <ReportProblem
          error={main.state.error}
          onRetry={main.reload}
          testID="analytics-report-error"
        />
      ) : !data ? (
        <ReportSkeleton testID="analytics-report-loading" />
      ) : (
        <>
          <FigureCard
            figures={stockFigures(data)}
            note={t('analytics.stockNote')}
            testID="analytics-report-figures"
          />
          <ChartCard
            title={t('analytics.stockValue')}
            note={t('analytics.stockValueNote', {
              amount: rupees(data.summary.totalRetailValue),
            })}
            testID="stock-value-card"
          >
            <SplitBar
              title={t('analytics.stockValue')}
              slices={stockValueSlices(data)}
              testID="stock-value"
            />
          </ChartCard>
        </>
      )}
      <ChartSection title={t('analytics.expiryChart')} lazy={expiry} testID="stock-expiry">
        {(buckets) => <RankBars rows={expiryRows(buckets)} testID="stock-expiry-bars" />}
      </ChartSection>
      {data ? (
        <>
          <ChoiceChips
            choices={listChoices}
            value={list}
            onChange={setList}
            label={t('analytics.lists')}
            layout="scroll"
            testID="analytics-report-lists"
          />
          {rows.length === 0 && !canLoadMore ? (
            <EmptyState sentence={t('analytics.stockListEmpty')} testID="analytics-report-empty" />
          ) : rows.length > 0 ? (
            <ItemList
              entries={rows.map((row) => {
                const item = stockRowItem(list, row);
                return { item, testID: `analytics-item-${item.key}` };
              })}
              testID="analytics-report-items"
            />
          ) : null}
          {more.error ? (
            <ReportProblem error={more.error} onRetry={loadMore} testID="stock-more-error" />
          ) : canLoadMore ? (
            <SecondaryButton
              label={rows.length === 0 ? t('analytics.showList') : t('reports.showMore')}
              onPress={loadMore}
              loading={more.loading}
              testID="stock-more"
            />
          ) : null}
          {listTotal != null && rows.length > 0 ? (
            <AppText variant="secondary" color="textSecondary" testID="analytics-report-more">
              {t('analytics.shownOf', { shown: count(rows.length), total: count(listTotal) })}
            </AppText>
          ) : null}
        </>
      ) : null}
      <BottomSheet
        visible={editing}
        title={t('analytics.limits')}
        closeLabel={t('common.cancel')}
        onClose={() => setEditing(false)}
        testID="stock-limits-sheet"
      >
        <View style={{ gap: tokens.space.md }}>
          <AppText variant="secondary" color="textSecondary">
            {t('analytics.limitsLine')}
          </AppText>
          <FormField
            {...form.field('low')}
            label={t('analytics.limitLow')}
            helper={t('analytics.limitLowLine')}
            value={low}
            onChangeText={form.changing('low', setLow)}
            numeric="whole"
            suffix={t('analytics.limitUnits')}
            testID="stock-limit-low"
          />
          <FormField
            {...form.field('dead')}
            label={t('analytics.limitDead')}
            helper={t('analytics.limitDeadLine')}
            value={dead}
            onChangeText={form.changing('dead', setDead)}
            numeric="whole"
            suffix={t('analytics.limitDays')}
            testID="stock-limit-dead"
          />
          <FormField
            {...form.field('soon')}
            label={t('analytics.limitSoon')}
            helper={t('analytics.limitSoonLine')}
            value={soon}
            onChangeText={form.changing('soon', setSoon)}
            numeric="whole"
            suffix={t('analytics.limitDays')}
            testID="stock-limit-soon"
          />
          <PrimaryButton
            label={t('analytics.limitsApply')}
            onPress={applyLimits}
            testID="stock-limits-apply"
          />
          {limited ? (
            <TextButton
              label={t('analytics.limitsReset')}
              onPress={() => {
                setLimits({});
                setEditing(false);
              }}
              testID="stock-limits-reset"
            />
          ) : null}
        </View>
      </BottomSheet>
    </AnalyticsFrame>
  );
}
