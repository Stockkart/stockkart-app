/**
 * Vendor money and Customer money (the web's MIS pages): for a period, the money in and out with
 * each party, as cards with every column of the web's table in a row's sheet. The summary is the
 * server's period totals; the filters (the web's: transaction types, how it was settled, a
 * search) narrow the rows only, and the card says so. Customer money also has the web's Sales
 * tab (Sales by day), with the days drawn as a chart and how the bills were paid as a bar. Share
 * sends the server's PDF or Excel of the same filters. Each tab loads one report at a time;
 * search runs on submit (the server builds the whole report per call).
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type {
  MisMoneyFilter,
  MisMoneyReport,
  MisMoneyRow,
  MisSalesReport,
  MisSalesRow,
} from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  EmptyState,
  OptionSheet,
  PrimaryButton,
  Screen,
  SearchField,
  SecondaryButton,
  TextButton,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { reportFileName, type FileType } from '../../lib/reportFiles';
import type { Period } from '../../lib/reportPeriod';
import type { MisMoneyFullQuery } from '../../api/reportsContracts';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { ChartCard, SplitBar, TrendChart } from './charts/Charts';
import {
  DAY_SERIES,
  dayTrend,
  MONEY_FILTERS,
  moneyFigures,
  moneyFilterFor,
  moneyItem,
  paidSlices,
  salesFigures,
  salesItem,
  toggleType,
  TXN_TYPES,
  txnTypesFor,
  type MoneySide,
} from './misView';
import {
  ActiveFilters,
  defaultPeriod,
  FigureCard,
  ItemList,
  PeriodChips,
  ReportProblem,
  ReportScroll,
  ReportSkeleton,
  ShareProblem,
  ToggleChips,
  useReportShare,
} from './ReportParts';
import { usePaged, type Paged } from './usePaged';

const moneyRows = (r: MisMoneyReport) => r.rows ?? [];
const moneyTotal = (r: MisMoneyReport) => r.totalItems ?? 0;
const salesRows = (r: MisSalesReport) => r.rows ?? [];
const salesTotal = (r: MisSalesReport) => r.totalItems ?? 0;

type Tab = 'money' | 'sales';

export function VendorMoneyScreen() {
  return <MoneyReportScreen side="vendor" />;
}

export function CustomerMoneyScreen() {
  return <MoneyReportScreen side="customer" />;
}

/** Show more, its spinner, and a failed page's text. */
export function MoreButton<P, R>({ paged, testID }: { paged: Paged<P, R>; testID: string }) {
  if (!paged.canLoadMore && !paged.moreError) return null;
  return (
    <View>
      {paged.moreError ? (
        <ReportProblem
          error={paged.moreError}
          onRetry={paged.loadMore}
          testID={`${testID}-error`}
        />
      ) : (
        <SecondaryButton
          label={t('reports.showMore')}
          onPress={paged.loadMore}
          loading={paged.loadingMore}
          testID={testID}
        />
      )}
    </View>
  );
}

/** Share as PDF or Excel: a sheet with the two, then the share sheet. */
export function ShareFooter({
  disabled,
  sharing,
  onShare,
  testID,
}: {
  disabled: boolean;
  sharing: boolean;
  onShare: (type: FileType) => void;
  testID: string;
}) {
  const [picking, setPicking] = useState(false);
  return (
    <>
      <PrimaryButton
        label={t('reports.share')}
        icon="share"
        onPress={() => setPicking(true)}
        disabled={disabled}
        loading={sharing}
        testID={testID}
      />
      <OptionSheet
        visible={picking}
        title={t('reports.shareAs')}
        options={[
          { value: 'pdf', label: t('reports.pdf'), line: t('reports.pdfLine') },
          { value: 'xlsx', label: t('reports.excel'), line: t('reports.excelLine') },
        ]}
        value={null}
        onPick={(value) => {
          setPicking(false);
          onShare(value as FileType);
        }}
        onCancel={() => setPicking(false)}
        testID={`${testID}-sheet`}
      />
    </>
  );
}

function MoneyReportScreen({ side }: { side: MoneySide }) {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const [tab, setTab] = useState<Tab>('money');
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const [picked, setPicked] = useState<string[]>([]);
  const [settled, setSettled] = useState<MisMoneyFilter>('ALL');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [filtering, setFiltering] = useState(false);
  const [draftTypes, setDraftTypes] = useState<string[]>([]);
  const [draftSettled, setDraftSettled] = useState<MisMoneyFilter>('ALL');
  const { share, sharing, problem } = useReportShare();
  const sales = side === 'customer' && tab === 'sales';

  const moneyQuery: MisMoneyFullQuery = {
    from: period.from,
    to: period.to,
    txnTypes: txnTypesFor(side, picked),
    moneyFilter: moneyFilterFor(settled),
    q: query,
  };
  const money = usePaged<MisMoneyReport, MisMoneyRow>(
    (page) =>
      sales
        ? new Promise<never>(() => undefined)
        : client.misMoneyRows(side, { ...moneyQuery, page }),
    moneyRows,
    moneyTotal,
    [client, shop.shopId, side, sales, period.from, period.to, picked.join(','), settled, query],
  );
  const salesPaged = usePaged<MisSalesReport, MisSalesRow>(
    (page) =>
      sales
        ? client.misSalesRows({ from: period.from, to: period.to, page })
        : new Promise<never>(() => undefined),
    salesRows,
    salesTotal,
    [client, shop.shopId, sales, period.from, period.to],
  );
  const active = sales ? salesPaged : money;
  const report = sales ? 'sales' : (`${side}-money` as const);
  const tabs: readonly Choice<Tab>[] = [
    { value: 'money', label: t('mis.tabMoney') },
    { value: 'sales', label: t('mis.tabSales') },
  ];
  const types: readonly Choice<string>[] = TXN_TYPES[side].map((c) => ({
    value: c.value,
    label: t(c.label),
  }));

  const settledChoices: readonly Choice<MisMoneyFilter>[] = MONEY_FILTERS.map((c) => ({
    value: c.value,
    label: t(c.label),
  }));

  function openFilters() {
    setDraftTypes(picked);
    setDraftSettled(settled);
    setText(query);
    setFiltering(true);
  }
  function applyFilters() {
    setPicked(txnTypesFor(side, draftTypes) ?? []);
    setSettled(draftSettled);
    setQuery(text.trim());
    setFiltering(false);
  }
  function clearFilters() {
    setPicked([]);
    setSettled('ALL');
    setQuery('');
    setText('');
    setFiltering(false);
  }
  const activeFilters = [
    ...types
      .filter((c) => picked.includes(c.value))
      .map((c) => ({
        key: `type-${c.value}`,
        label: c.label,
        onClear: () => setPicked((was) => was.filter((v) => v !== c.value)),
      })),
    ...(settled !== 'ALL'
      ? [
          {
            key: 'settled',
            label: settledChoices.find((c) => c.value === settled)?.label ?? settled,
            onClear: () => setSettled('ALL'),
          },
        ]
      : []),
    ...(query
      ? [
          {
            key: 'search',
            label: t('mis.searchChip', { text: query }),
            onClear: () => {
              setQuery('');
              setText('');
            },
          },
        ]
      : []),
  ];

  function onShare(fileType: FileType) {
    const source = sales
      ? client.misFile(
          'sales',
          { from: period.from, to: period.to },
          fileType === 'pdf' ? 'pdf' : 'excel',
        )
      : client.misFile(report, moneyQuery, fileType === 'pdf' ? 'pdf' : 'excel');
    void share(source, reportFileName(report, period.from, period.to, fileType), fileType);
  }

  return (
    <Screen
      title={t(side === 'vendor' ? 'mis.vendorTitle' : 'mis.customerTitle')}
      onBack={() => navigation.goBack()}
      backTestID="money-back"
      testID="money"
      action={
        sales
          ? undefined
          : {
              icon: 'filter',
              label: t('mis.filters'),
              onPress: openFilters,
              testID: 'money-filter',
            }
      }
      footer={
        <ShareFooter
          disabled={active.state.status !== 'ready'}
          sharing={sharing}
          onShare={onShare}
          testID="money-share"
        />
      }
    >
      <ReportScroll refreshing={active.refreshing} onRefresh={active.reload}>
        {side === 'customer' ? (
          <ChoiceChips
            choices={tabs}
            value={tab}
            onChange={setTab}
            label={t('mis.customerTitle')}
            layout="fill"
            testID="money-tabs"
          />
        ) : null}
        <PeriodChips value={period} onChange={setPeriod} testID="money-period" />
        {sales ? null : <ActiveFilters filters={activeFilters} testID="money-active" />}
        <ShareProblem problem={problem} testID="money-share-problem" />
        {active.state.status === 'failed' ? (
          <ReportProblem error={active.state.error} onRetry={active.reload} testID="money-error" />
        ) : active.state.status === 'loading' && !active.state.data ? (
          <ReportSkeleton testID="money-loading" />
        ) : sales && salesPaged.state.data ? (
          <>
            <FigureCard
              figures={salesFigures(salesPaged.state.data.summary)}
              testID="money-figures"
            />
            <ChartCard title={t('mis.paidHow')} testID="money-paid-card">
              <SplitBar
                title={t('mis.paidHow')}
                slices={paidSlices(salesPaged.state.data.summary)}
                testID="money-paid"
              />
            </ChartCard>
            {salesPaged.rows.length > 1 ? (
              <ChartCard
                title={t('mis.byDayChart')}
                note={salesPaged.canLoadMore ? t('mis.byDayChartMore') : undefined}
                testID="money-trend-card"
              >
                <TrendChart
                  title={t('mis.byDayChart')}
                  points={dayTrend(salesPaged.rows)}
                  series={DAY_SERIES()}
                  testID="money-trend"
                />
              </ChartCard>
            ) : null}
            {salesPaged.rows.length === 0 ? (
              <EmptyState sentence={t('mis.noSales')} testID="money-none" />
            ) : (
              <ItemList
                entries={salesPaged.rows.map((row) => ({
                  item: salesItem(row),
                  testID: `money-day-${row.date}`,
                }))}
                testID="money-days"
              />
            )}
            <MoreButton paged={salesPaged} testID="money-more" />
          </>
        ) : !sales && money.state.data ? (
          <>
            <FigureCard
              figures={moneyFigures(money.state.data.summary, side)}
              note={t('mis.periodNote')}
              testID="money-figures"
            />
            {money.rows.length === 0 ? (
              <EmptyState sentence={t('mis.noMoney')} testID="money-none" />
            ) : (
              <ItemList
                entries={money.rows.map((row, i) => ({
                  item: moneyItem(row, i),
                  testID: `money-row-${i}`,
                }))}
                testID="money-rows"
              />
            )}
            <MoreButton paged={money} testID="money-more" />
          </>
        ) : null}
        <AppText variant="secondary" color="textMuted">
          {t('mis.daysNote')}
        </AppText>
      </ReportScroll>
      <BottomSheet
        visible={filtering}
        title={t('mis.filters')}
        closeLabel={t('common.cancel')}
        onClose={() => setFiltering(false)}
        testID="money-filters"
      >
        <View style={{ gap: tokens.space.md }}>
          <View style={{ gap: tokens.space.sm }}>
            <AppText variant="secondary" color="textSecondary">
              {t('mis.filtersShow')}
            </AppText>
            <ToggleChips
              choices={types}
              values={draftTypes}
              onToggle={(value) => setDraftTypes((was) => toggleType(was, value))}
              label={t('mis.types')}
              testID="money-types"
            />
            <AppText variant="secondary" color="textMuted">
              {t('mis.typesNone')}
            </AppText>
          </View>
          <View style={{ gap: tokens.space.sm }}>
            <AppText variant="secondary" color="textSecondary">
              {t('mis.settledHow')}
            </AppText>
            <ChoiceChips
              choices={settledChoices}
              value={draftSettled}
              onChange={setDraftSettled}
              label={t('mis.settledHow')}
              testID="money-settled"
            />
          </View>
          <View style={{ gap: tokens.space.sm }}>
            <AppText variant="secondary" color="textSecondary">
              {t('mis.filtersSearch')}
            </AppText>
            <SearchField
              value={text}
              onChangeText={setText}
              onSubmit={applyFilters}
              placeholder={t(side === 'vendor' ? 'mis.searchVendor' : 'mis.searchCustomer')}
              label={t('common.search')}
              clearLabel={t('common.clear')}
              testID="money-search"
            />
          </View>
          <PrimaryButton
            label={t('mis.filtersApply')}
            onPress={applyFilters}
            testID="money-filters-apply"
          />
          {activeFilters.length > 0 ? (
            <TextButton
              label={t('mis.filtersClear')}
              onPress={clearFilters}
              testID="money-filters-clear"
            />
          ) : null}
        </View>
      </BottomSheet>
    </Screen>
  );
}
