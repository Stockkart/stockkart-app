/**
 * Analytics → Customers, Products and Vendors (the web's tabs of the same names), each one call.
 * Customers and Products open the per-customer and per-product records the web has
 * (`CustomerRecord.tsx`, `ProductAnalytics.tsx` with a product picked); Vendors shows the web's
 * five tables as lists with a detail sheet.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';

import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  ChoiceChips,
  EmptyState,
  ListCard,
  ListRow,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import { rupees } from '../../../lib/money';
import { analyticsRange, type Period } from '../../../lib/reportPeriod';
import type { RootNavigation } from '../../../navigation/routes';
import { ChartCard, DonutChart, RankBars } from '../charts/Charts';
import { useLazyLoad } from '../charts/LazyCharts';
import { FigureCard, ItemList, ReportProblem, ReportSkeleton } from '../ReportParts';
import {
  customerFigures,
  customerRows,
  productFigures,
  productRowsOf,
  productSlices,
  VENDOR_LISTS,
  vendorFigures,
  vendorItems,
  vendorRows,
  type VendorFigure,
  type VendorList,
} from './analyticsCharts';
import {
  AnalyticsFrame,
  FindSheet,
  GroupChartCard,
  useRefresh,
  useRefreshing,
} from './AnalyticsParts';

export function CustomersReport({ initial }: { initial: Period }) {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const [period, setPeriod] = useState<Period>(initial);
  const [finding, setFinding] = useState(false);
  const refresh = useRefresh();
  const main = useLazyLoad(
    () => client.customerChart({ ...analyticsRange(period), topN: 10 }),
    [client, shop.shopId, period.from, period.to, refresh.key],
  );
  const data = main.state.data;
  const refreshing = useRefreshing(refresh, main.state.status === 'loading');
  const open = (customerId: string, name: string) =>
    navigation.navigate('CustomerRecord', { customerId, name, period });
  const rows = data
    ? customerRows(data).map((row, i) => {
        const id = data.topCustomers?.[i]?.customerId;
        return id ? { ...row, onPress: () => open(id, row.label) } : row;
      })
    : [];

  return (
    <AnalyticsFrame
      title={t('analytics.customers')}
      period={period}
      onPeriod={setPeriod}
      refreshing={refreshing}
      onRefresh={refresh.refresh}
    >
      <ListCard testID="customers-find-card">
        <ListRow
          icon="search"
          label={t('analytics.findCustomer')}
          line={t('analytics.findCustomerLine')}
          onPress={() => setFinding(true)}
          last
          testID="customers-find"
        />
      </ListCard>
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
            figures={customerFigures(data)}
            note={t('analytics.customersNote')}
            testID="analytics-report-figures"
          />
          <ChartCard
            title={t('analytics.topCustomers')}
            note={t('analytics.topCustomersNote')}
            testID="customers-top-card"
          >
            <RankBars rows={rows} testID="customers-top" />
          </ChartCard>
        </>
      )}
      <FindSheet
        visible={finding}
        title={t('analytics.findCustomer')}
        placeholder={t('analytics.findCustomerHint')}
        search={async (text) =>
          ((await client.customers(text)).data ?? []).map((c) => ({
            id: c.customerId,
            name: c.name?.trim() || c.phone?.trim() || t('common.unnamed'),
            line: c.name?.trim() && c.phone?.trim() ? c.phone.trim() : undefined,
          }))
        }
        onPick={(found) => {
          setFinding(false);
          open(found.id, found.name);
        }}
        onClose={() => setFinding(false)}
        testID="customers-find-sheet"
      />
    </AnalyticsFrame>
  );
}

export function ProductsReport({ initial }: { initial: Period }) {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const [period, setPeriod] = useState<Period>(initial);
  const [finding, setFinding] = useState(false);
  const refresh = useRefresh();
  const main = useLazyLoad(
    () => client.productChart(analyticsRange(period)),
    [client, shop.shopId, period.from, period.to, refresh.key],
  );
  const data = main.state.data;
  const refreshing = useRefreshing(refresh, main.state.status === 'loading');
  const open = (productId: string, name: string) =>
    navigation.navigate('ProductRecord', { productId, name, period });
  const rows = data ? productRowsOf(data) : [];

  return (
    <AnalyticsFrame
      title={t('analytics.products')}
      period={period}
      onPeriod={setPeriod}
      refreshing={refreshing}
      onRefresh={refresh.refresh}
    >
      <ListCard testID="products-find-card">
        <ListRow
          icon="search"
          label={t('analytics.findProduct')}
          line={t('analytics.findProductLine')}
          onPress={() => setFinding(true)}
          last
          testID="products-find"
        />
      </ListCard>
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
            figures={productFigures(data)}
            note={t('analytics.itemValueNote')}
            testID="analytics-report-figures"
          />
          <ChartCard title={t('analytics.valueByProduct')} testID="products-ring-card">
            <DonutChart
              title={t('analytics.valueByProduct')}
              slices={productSlices(data)}
              centre={
                data.summary?.revenue != null
                  ? { value: rupees(data.summary.revenue), label: t('analytics.itemSalesValue') }
                  : undefined
              }
              testID="products-ring"
            />
          </ChartCard>
          <AppText variant="heading" accessibilityRole="header">
            {t('analytics.topProducts')}
          </AppText>
          {rows.length === 0 ? (
            <EmptyState sentence={t('analytics.listEmpty')} testID="analytics-report-empty" />
          ) : (
            <ItemList
              entries={rows.map(({ item, productId, name }) => ({
                item,
                onPress: productId ? () => open(productId, name) : undefined,
                testID: `analytics-item-${item.key}`,
              }))}
              testID="analytics-report-items"
            />
          )}
        </>
      )}
      <FindSheet
        visible={finding}
        title={t('analytics.findProduct')}
        placeholder={t('analytics.findProductHint')}
        search={async (text) =>
          (await client.suggestProducts(text)).map((p) => ({
            id: p.id,
            name: p.name,
            line: p.companyName?.trim() || undefined,
          }))
        }
        onPick={(found) => {
          setFinding(false);
          open(found.id, found.name);
        }}
        onClose={() => setFinding(false)}
        testID="products-find-sheet"
      />
    </AnalyticsFrame>
  );
}

export function VendorsReport({ initial }: { initial: Period }) {
  const { client } = useServices();
  const shop = useShop();
  const [period, setPeriod] = useState<Period>(initial);
  const [figure, setFigure] = useState<VendorFigure>('revenue');
  const [list, setList] = useState<VendorList>('sales');
  const refresh = useRefresh();
  const main = useLazyLoad(
    () => client.vendorAnalytics(analyticsRange(period)),
    [client, shop.shopId, period.from, period.to, refresh.key],
  );
  const data = main.state.data;
  const refreshing = useRefreshing(refresh, main.state.status === 'loading');
  const figures: readonly Choice<VendorFigure>[] = [
    { value: 'revenue', label: t('analytics.itemSalesValue') },
    { value: 'profit', label: t('analytics.grossProfit') },
  ];
  const lists: readonly Choice<VendorList>[] = VENDOR_LISTS.map((l) => ({
    value: l.value,
    label: t(l.label),
  }));
  const items = data ? vendorItems(data, list) : [];

  return (
    <AnalyticsFrame
      title={t('analytics.vendors')}
      period={period}
      onPeriod={setPeriod}
      refreshing={refreshing}
      onRefresh={refresh.refresh}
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
            figures={vendorFigures(data)}
            note={t('analytics.vendorsNote')}
            testID="analytics-report-figures"
          />
          <GroupChartCard
            title={t('analytics.salesByVendor')}
            figures={figures}
            figure={figure}
            onFigure={setFigure}
            rows={vendorRows(data, figure)}
            testID="vendors-sales"
          />
          <ChoiceChips
            choices={lists}
            value={list}
            onChange={setList}
            label={t('analytics.vendorLists')}
            layout="scroll"
            testID="analytics-report-lists"
          />
          {items.length === 0 ? (
            <EmptyState sentence={t('analytics.listEmpty')} testID="analytics-report-empty" />
          ) : (
            <ItemList
              entries={items.map((item) => ({ item, testID: `analytics-item-${item.key}` }))}
              testID="analytics-report-items"
            />
          )}
        </>
      )}
    </AnalyticsFrame>
  );
}
