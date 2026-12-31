/**
 * The per-customer and per-product records of Analytics (the web's `CustomerRecord.tsx` and the
 * Products tab with a product picked).
 *
 * - Customer: the all-time totals (`GET /analytics/customers?customerId=`), the open balance
 *   (`GET /credit/customers/{id}/balance`, nothing on a plan without credit balances) and the
 *   bills in the chosen days (`GET /purchases/search?customerId=`), paged.
 * - Product: units, value, buyers; who buys it as a ring; units and value over time; the buyers,
 *   each opening that customer's record.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';

import type { SalePage, SaleSummary } from '../../../api/contracts';
import type { CustomerBalance } from '../../../api/reportsContracts';
import { useServices, useShop } from '../../../app/services';
import { AppText, ChoiceChips, EmptyState, type Choice } from '../../../components';
import { t } from '../../../i18n';
import { count } from '../../../lib/money';
import { analyticsRange, type Period } from '../../../lib/reportPeriod';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { ChartCard, DonutChart, TrendChart } from '../charts/Charts';
import { useLazyLoad } from '../charts/LazyCharts';
import { MoreButton } from '../MoneyReportScreen';
import { FigureCard, ItemList, ReportProblem, ReportSkeleton } from '../ReportParts';
import { usePaged } from '../usePaged';
import {
  billItem,
  buyerRowsOf,
  buyerSlices,
  customerRecordFigures,
  PRODUCT_SERIES,
  productFigures,
  productTrend,
} from './analyticsCharts';
import { AnalyticsFrame, useRefresh, useRefreshing } from './AnalyticsParts';

const billRows = (page: SalePage) => page.purchases ?? [];
const billTotal = (page: SalePage) => page.total ?? 0;

export function CustomerRecordScreen() {
  const route = useRoute<RouteProp<RootParams, 'CustomerRecord'>>();
  const { customerId, name } = route.params;
  const { client } = useServices();
  const shop = useShop();
  const [period, setPeriod] = useState<Period>(route.params.period);
  const refresh = useRefresh();
  const base = [client, shop.shopId, customerId, refresh.key] as const;

  const totals = useLazyLoad(
    () => client.customerChart({ ...analyticsRange(period), customerId }),
    [...base, period.from, period.to],
  );
  const balance = useLoad<CustomerBalance | null>(() => client.customerBalance(customerId), base);
  // The bill search counts pages from 1; `usePaged` from 0.
  const bills = usePaged<SalePage, SaleSummary>(
    (page) => client.customerBills(customerId, { from: period.from, to: period.to }, page + 1),
    billRows,
    billTotal,
    [...base, period.from, period.to],
  );
  const refreshing = useRefreshing(refresh, totals.state.status === 'loading');
  const row = totals.state.data?.topCustomers?.[0];

  return (
    <AnalyticsFrame
      title={t('analytics.customerRecord')}
      period={period}
      onPeriod={setPeriod}
      refreshing={refreshing}
      onRefresh={refresh.refresh}
      testID="customer-record"
    >
      <AppText variant="heading" accessibilityRole="header" testID="customer-record-name">
        {name}
      </AppText>
      {totals.state.status === 'failed' ? (
        <ReportProblem
          error={totals.state.error}
          onRetry={totals.reload}
          testID="customer-record-error"
        />
      ) : !totals.state.data ? (
        <ReportSkeleton testID="customer-record-loading" />
      ) : (
        <FigureCard
          figures={customerRecordFigures(row, balance.state.data)}
          note={balance.state.status === 'failed' ? t('analytics.balanceFailed') : undefined}
          testID="customer-record-figures"
        />
      )}
      <AppText variant="heading" accessibilityRole="header">
        {t('analytics.billsInDates')}
      </AppText>
      {bills.state.status === 'failed' ? (
        <ReportProblem
          error={bills.state.error}
          onRetry={bills.reload}
          testID="customer-record-bills-error"
        />
      ) : bills.state.status === 'loading' && !bills.state.data ? (
        <ReportSkeleton testID="customer-record-bills-loading" />
      ) : bills.rows.length === 0 ? (
        <EmptyState sentence={t('analytics.noBillsInDates')} testID="customer-record-none" />
      ) : (
        <>
          <ItemList
            entries={bills.rows.map((bill) => ({
              item: billItem(bill),
              testID: `customer-record-bill-${bill.purchaseId}`,
            }))}
            testID="customer-record-bills"
          />
          <AppText variant="secondary" color="textSecondary">
            {t('analytics.shownOf', {
              shown: count(bills.rows.length),
              total: count(bills.state.data ? billTotal(bills.state.data) : bills.rows.length),
            })}
          </AppText>
        </>
      )}
      <MoreButton paged={bills} testID="customer-record-more" />
    </AnalyticsFrame>
  );
}

type ProductGrain = 'day' | 'week' | 'month';

export function ProductRecordScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'ProductRecord'>>();
  const { productId, name } = route.params;
  const { client } = useServices();
  const shop = useShop();
  const [period, setPeriod] = useState<Period>(route.params.period);
  const [grain, setGrain] = useState<ProductGrain>('day');
  const refresh = useRefresh();
  const main = useLazyLoad(
    () => client.productChart({ ...analyticsRange(period), productId, timeSeries: grain }),
    [client, shop.shopId, productId, period.from, period.to, grain, refresh.key],
  );
  const data = main.state.data;
  const refreshing = useRefreshing(refresh, main.state.status === 'loading');
  const grains: readonly Choice<ProductGrain>[] = [
    { value: 'day', label: t('chart.byDay') },
    { value: 'week', label: t('chart.byWeek') },
    { value: 'month', label: t('chart.byMonth') },
  ];
  const buyers = data ? buyerRowsOf(data) : [];
  const split = data ? buyerSlices(data) : [];

  return (
    <AnalyticsFrame
      title={t('analytics.productRecord')}
      period={period}
      onPeriod={setPeriod}
      refreshing={refreshing}
      onRefresh={refresh.refresh}
      testID="product-record"
    >
      <AppText variant="heading" accessibilityRole="header" testID="product-record-name">
        {data?.productName?.trim() || name}
      </AppText>
      <ChoiceChips
        choices={grains}
        value={grain}
        onChange={setGrain}
        label={t('chart.bucket')}
        layout="fill"
        testID="product-record-grain"
      />
      {main.state.status === 'failed' ? (
        <ReportProblem
          error={main.state.error}
          onRetry={main.reload}
          testID="product-record-error"
        />
      ) : !data ? (
        <ReportSkeleton testID="product-record-loading" />
      ) : (
        <>
          <FigureCard
            figures={productFigures(data)}
            note={t('analytics.itemValueNote')}
            testID="product-record-figures"
          />
          <ChartCard title={t('analytics.productOverTime')} testID="product-record-trend-card">
            <TrendChart
              title={t('analytics.productOverTime')}
              points={productTrend(data)}
              series={PRODUCT_SERIES()}
              testID="product-record-trend"
            />
          </ChartCard>
          {split.length > 0 ? (
            <ChartCard
              title={t('analytics.whoBuys')}
              note={t('analytics.whoBuysNote')}
              testID="product-record-split-card"
            >
              <DonutChart
                title={t('analytics.whoBuys')}
                slices={split}
                centre={
                  data.summary?.uniqueCustomers != null
                    ? {
                        value: count(data.summary.uniqueCustomers),
                        label: t('analytics.customers'),
                      }
                    : undefined
                }
                testID="product-record-split"
              />
            </ChartCard>
          ) : null}
          <AppText variant="heading" accessibilityRole="header">
            {t('analytics.buyersList')}
          </AppText>
          {buyers.length === 0 ? (
            <EmptyState sentence={t('analytics.noBuyers')} testID="product-record-none" />
          ) : (
            <ItemList
              entries={buyers.map(({ item, customerId, name: buyer }) => ({
                item,
                onPress: customerId
                  ? () => navigation.navigate('CustomerRecord', { customerId, name: buyer, period })
                  : undefined,
                testID: `product-record-buyer-${item.key}`,
              }))}
              testID="product-record-buyers"
            />
          )}
        </>
      )}
    </AnalyticsFrame>
  );
}
