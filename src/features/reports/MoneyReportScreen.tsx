/**
 * Vendor money and Customer money (the web's MIS pages): for a period, the money in and out with
 * each party, as cards. The summary is the server's period totals; a type chip or a search
 * narrows the rows only, and the card says so. Customer money also has the web's Sales tab
 * (Sales by day). Share sends the server's PDF or Excel of the same filters. Each tab loads one
 * report at a time; search runs on submit (the server builds the whole report per call).
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type {
  MisMoneyQuery,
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
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  moneyFigures,
  moneyItem,
  salesFigures,
  salesItem,
  TXN_TYPES,
  txnTypesFor,
  type MoneySide,
} from './misView';
import {
  ActiveFilters,
  ComputerRows,
  defaultPeriod,
  FigureCard,
  ItemList,
  PeriodChips,
  ReportProblem,
  ReportScroll,
  ReportSkeleton,
  ShareProblem,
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
  const [type, setType] = useState('ALL');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [filtering, setFiltering] = useState(false);
  const [draftType, setDraftType] = useState('ALL');
  const { share, sharing, problem } = useReportShare();
  const sales = side === 'customer' && tab === 'sales';

  const moneyQuery: MisMoneyQuery = {
    from: period.from,
    to: period.to,
    txnTypes: txnTypesFor(type),
    q: query,
  };
  const money = usePaged<MisMoneyReport, MisMoneyRow>(
    (page) =>
      sales ? new Promise<never>(() => undefined) : client.misMoney(side, { ...moneyQuery, page }),
    moneyRows,
    moneyTotal,
    [client, shop.shopId, side, sales, period.from, period.to, type, query],
  );
  const salesPaged = usePaged<MisSalesReport, MisSalesRow>(
    (page) =>
      sales
        ? client.misSales({ from: period.from, to: period.to, page })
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

  function openFilters() {
    setDraftType(type);
    setText(query);
    setFiltering(true);
  }
  function applyFilters() {
    setType(draftType);
    setQuery(text.trim());
    setFiltering(false);
  }
  function clearFilters() {
    setType('ALL');
    setQuery('');
    setText('');
    setFiltering(false);
  }
  const activeFilters = [
    ...(type !== 'ALL'
      ? [
          {
            key: 'type',
            label: types.find((c) => c.value === type)?.label ?? type,
            onClear: () => setType('ALL'),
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
        <ComputerRows
          rows={[
            {
              label: 'mis.tablesOnComputer',
              path:
                side === 'vendor' ? '/dashboard/mis/vendor-money' : '/dashboard/mis/customer-money',
            },
          ]}
          testID="money-computer"
        />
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
            <ChoiceChips
              choices={types}
              value={draftType}
              onChange={setDraftType}
              label={t('mis.types')}
              testID="money-types"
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
