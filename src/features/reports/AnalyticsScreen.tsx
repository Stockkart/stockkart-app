/**
 * Analytics hub (the web's Analytics page): pick a period, see the Sales headline and the sales
 * trend for it (one call, `GET /analytics/sales`), and open one of the six reports. Nothing else
 * is fetched ahead: the server runs at most three analytics calls at once.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';

import { useServices, useShop } from '../../app/services';
import { ListCard, ListRow, Screen, type IconName } from '../../components';
import { t } from '../../i18n';
import { analyticsRange, type Period } from '../../lib/reportPeriod';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { SALES_SERIES, salesFigures, salesTrend } from './analytics/analyticsCharts';
import {
  ANALYTICS_KINDS,
  ANALYTICS_LINE,
  ANALYTICS_TITLE,
  type AnalyticsKind,
} from './analyticsView';
import { ChartCard, TrendChart } from './charts/Charts';
import { defaultGranularity } from './charts/chartText';
import {
  defaultPeriod,
  FigureCard,
  PeriodChips,
  ReportProblem,
  ReportScroll,
  ReportSkeleton,
} from './ReportParts';

const KIND_ICON: Record<AnalyticsKind, IconName> = {
  sales: 'sell',
  profit: 'trend',
  stock: 'products',
  customers: 'person',
  products: 'barcode',
  vendors: 'vendor',
};

export function AnalyticsScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const { state, refreshing, reload } = useLoad(
    () =>
      client.salesChart({
        ...analyticsRange(period),
        groupBy: 'product',
        timeSeries: defaultGranularity(period),
        topN: 1,
        compare: true,
      }),
    [client, shop.shopId, period.from, period.to],
  );
  const data = state.data;

  return (
    <Screen
      title={t('analytics.title')}
      onBack={() => navigation.goBack()}
      backTestID="analytics-back"
      testID="analytics"
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        <PeriodChips value={period} onChange={setPeriod} testID="analytics-period" />
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="analytics-error" />
        ) : state.status === 'loading' && !data ? (
          <ReportSkeleton testID="analytics-loading" />
        ) : data ? (
          <>
            <FigureCard
              title={t('analytics.sales')}
              figures={salesFigures(data).slice(0, 3)}
              testID="analytics-headline"
            />
            <ChartCard title={t('analytics.salesOverTime')} testID="analytics-trend-card">
              <TrendChart
                title={t('analytics.salesOverTime')}
                points={salesTrend(data.timeSeries)}
                series={SALES_SERIES()}
                testID="analytics-trend"
              />
            </ChartCard>
          </>
        ) : null}
        <ListCard testID="analytics-reports">
          {ANALYTICS_KINDS.map((kind, i) => (
            <ListRow
              key={kind}
              icon={KIND_ICON[kind]}
              label={t(ANALYTICS_TITLE[kind])}
              line={t(ANALYTICS_LINE[kind])}
              onPress={() => navigation.navigate('AnalyticsReport', { kind, period })}
              last={i === ANALYTICS_KINDS.length - 1}
              testID={`analytics-open-${kind}`}
            />
          ))}
        </ListCard>
      </ReportScroll>
    </Screen>
  );
}
