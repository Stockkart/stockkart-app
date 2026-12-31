/**
 * Analytics → Sales and Profit, with the web's charts (`core/analytics/src/ui/SalesAnalytics.tsx`,
 * `ProfitAnalytics.tsx`) drawn for a phone.
 *
 * One call carries the summary, the comparison, the first trend and the product chart. A chart
 * the user has to scroll to (by company, by business type) asks on its own when it comes near,
 * and a different trend bucket asks only for the trend. Calls go one after another.
 */
import { useState } from 'react';

import type { Granularity } from '../../../api/reportsContracts';
import { useServices, useShop } from '../../../app/services';
import { AppText, ChoiceChips, EmptyState, type Choice } from '../../../components';
import { t } from '../../../i18n';
import { analyticsRange, type Period } from '../../../lib/reportPeriod';
import { ChartCard, TrendChart } from '../charts/Charts';
import { ChartSection } from '../charts/ChartSection';
import { defaultGranularity, granularityChoices } from '../charts/chartText';
import { useLazyLoad } from '../charts/LazyCharts';
import { FigureCard, ItemList, ReportProblem, ReportSkeleton } from '../ReportParts';
import { percent } from '../reportView';
import {
  COST_SERIES,
  costTrend,
  cutNote,
  discountFigures,
  lowMarginItems,
  MARGIN_CHOICES,
  previousFigures,
  profitFigures,
  profitGroupRows,
  SALES_SERIES,
  salesFigures,
  salesGroupRows,
  salesTrend,
  topProductRows,
  type ProfitFigure,
  type SalesFigure,
} from './analyticsCharts';
import {
  AnalyticsFrame,
  GroupChart,
  GroupChartCard,
  useRefresh,
  useRefreshing,
} from './AnalyticsParts';

function GrainChips({
  period,
  value,
  onChange,
  withHour,
  testID,
}: {
  period: Period;
  value: Granularity;
  onChange: (value: Granularity) => void;
  withHour?: boolean;
  testID: string;
}) {
  const choices = granularityChoices(period, withHour);
  return (
    <ChoiceChips
      choices={choices}
      value={choices.some((c) => c.value === value) ? value : null}
      onChange={onChange}
      label={t('chart.bucket')}
      layout="scroll"
      testID={testID}
    />
  );
}

const salesFigureChoices = (): readonly Choice<SalesFigure>[] => [
  { value: 'revenue', label: t('analytics.itemSalesValue') },
  { value: 'units', label: t('analytics.unitsSold') },
];

export function SalesReport({ initial }: { initial: Period }) {
  const { client } = useServices();
  const shop = useShop();
  const [period, setPeriod] = useState<Period>(initial);
  const [grain, setGrain] = useState<Granularity | null>(null);
  const [productFigure, setProductFigure] = useState<SalesFigure>('revenue');
  const [companyFigure, setCompanyFigure] = useState<SalesFigure>('revenue');
  const range = analyticsRange(period);
  const firstGrain = defaultGranularity(period);
  const refresh = useRefresh();
  const base = [client, shop.shopId, period.from, period.to, refresh.key] as const;

  const main = useLazyLoad(
    () =>
      client.salesChart({
        ...range,
        groupBy: 'product',
        timeSeries: firstGrain,
        topN: 10,
        compare: true,
      }),
    base,
  );
  // Another bucket: only the trend is asked for again (one row, no comparison).
  const otherGrain = grain !== null && grain !== firstGrain;
  const trend = useLazyLoad(
    () =>
      client.salesChart({ ...range, groupBy: 'product', timeSeries: grain ?? firstGrain, topN: 1 }),
    [...base, grain],
    !otherGrain,
  );
  const company = useLazyLoad(
    () => client.salesChart({ ...range, groupBy: 'company', topN: 1 }),
    base,
  );
  const data = main.state.data;
  const refreshing = useRefreshing(refresh, main.state.status === 'loading');
  const points = otherGrain ? trend.state.data?.timeSeries : data?.timeSeries;
  const trendFailed = otherGrain && trend.state.status === 'failed';
  const before = data ? previousFigures(data) : [];

  return (
    <AnalyticsFrame
      title={t('analytics.sales')}
      period={period}
      onPeriod={(next) => {
        setPeriod(next);
        setGrain(null);
      }}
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
            figures={salesFigures(data)}
            note={t('analytics.salesNote')}
            testID="analytics-report-figures"
          />
          <ChartCard title={t('analytics.salesOverTime')} testID="sales-trend-card">
            <GrainChips
              period={period}
              value={grain ?? firstGrain}
              onChange={setGrain}
              testID="sales-trend-grain"
            />
            {trendFailed ? (
              <ReportProblem
                error={trend.state.error}
                onRetry={trend.reload}
                testID="sales-trend-error"
              />
            ) : points ? (
              <TrendChart
                title={t('analytics.salesOverTime')}
                points={salesTrend(points)}
                series={SALES_SERIES()}
                testID="sales-trend"
              />
            ) : (
              <ReportSkeleton testID="sales-trend-loading" />
            )}
          </ChartCard>
          {before.length > 0 ? (
            <FigureCard
              title={t('analytics.periodBefore')}
              figures={before}
              note={t('analytics.periodBeforeNote')}
              testID="sales-before"
            />
          ) : null}
          <GroupChartCard
            title={t('analytics.topProducts')}
            cardNote={t('analytics.itemValueNote')}
            figures={salesFigureChoices()}
            figure={productFigure}
            onFigure={setProductFigure}
            rows={topProductRows(data, productFigure)}
            testID="sales-products"
          />
        </>
      )}
      <ChartSection title={t('analytics.salesByCompany')} lazy={company} testID="sales-company">
        {(d) => (
          <GroupChart
            title={t('analytics.salesByCompany')}
            figures={salesFigureChoices()}
            figure={companyFigure}
            onFigure={setCompanyFigure}
            rows={salesGroupRows(d.salesByCompany, companyFigure)}
            note={cutNote(
              salesGroupRows(d.salesByCompany, companyFigure).length,
              (d.salesByCompany ?? []).length,
            )}
            testID="sales-company-chart"
          />
        )}
      </ChartSection>
    </AnalyticsFrame>
  );
}

const profitFigureChoices = (): readonly Choice<ProfitFigure>[] => [
  { value: 'profit', label: t('analytics.grossProfit') },
  { value: 'revenue', label: t('analytics.itemSalesValue') },
  { value: 'cost', label: t('analytics.cost') },
];

export function ProfitReport({ initial }: { initial: Period }) {
  const { client } = useServices();
  const shop = useShop();
  const [period, setPeriod] = useState<Period>(initial);
  const [grain, setGrain] = useState<Granularity | null>(null);
  const [threshold, setThreshold] = useState<number>(10);
  const [productFigure, setProductFigure] = useState<ProfitFigure>('profit');
  const [typeFigure, setTypeFigure] = useState<ProfitFigure>('profit');
  const range = analyticsRange(period);
  // The cost trend has no hour bucket worth reading: start at days.
  const first = defaultGranularity(period);
  const firstGrain: Granularity = first === 'hour' ? 'day' : first;
  const refresh = useRefresh();
  const base = [client, shop.shopId, period.from, period.to, refresh.key] as const;

  const main = useLazyLoad(
    () =>
      client.profitChart({
        ...range,
        groupBy: 'product',
        timeSeries: firstGrain,
        lowMarginThreshold: threshold,
      }),
    [...base, threshold],
  );
  const otherGrain = grain !== null && grain !== firstGrain;
  const trend = useLazyLoad(
    () =>
      client.profitChart({ ...range, groupBy: 'businessType', timeSeries: grain ?? firstGrain }),
    [...base, grain],
    !otherGrain,
  );
  const byType = useLazyLoad(() => client.profitChart({ ...range, groupBy: 'businessType' }), base);
  const data = main.state.data;
  const refreshing = useRefreshing(refresh, main.state.status === 'loading');
  const points = otherGrain ? trend.state.data?.costPriceTrends : data?.costPriceTrends;
  const trendFailed = otherGrain && trend.state.status === 'failed';
  const low = data ? lowMarginItems(data) : [];
  const discount = discountFigures(data?.discountImpact);
  const marginChoices: readonly Choice<string>[] = MARGIN_CHOICES.map((m) => ({
    value: String(m),
    label: percent(m),
  }));

  return (
    <AnalyticsFrame
      title={t('analytics.profit')}
      period={period}
      onPeriod={(next) => {
        setPeriod(next);
        setGrain(null);
      }}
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
            figures={profitFigures(data)}
            note={t('analytics.itemValueNote')}
            testID="analytics-report-figures"
          />
          <GroupChartCard
            title={t('analytics.profitByProduct')}
            figures={profitFigureChoices()}
            figure={productFigure}
            onFigure={setProductFigure}
            rows={profitGroupRows(data.profitByProduct, productFigure)}
            note={cutNote(
              profitGroupRows(data.profitByProduct, productFigure).length,
              (data.profitByProduct ?? []).length,
            )}
            testID="profit-products"
          />
          <ChartCard
            title={t('analytics.costOverTime')}
            note={t('analytics.costOverTimeNote')}
            testID="profit-trend-card"
          >
            <GrainChips
              period={period}
              value={grain ?? firstGrain}
              onChange={setGrain}
              withHour={false}
              testID="profit-trend-grain"
            />
            {trendFailed ? (
              <ReportProblem
                error={trend.state.error}
                onRetry={trend.reload}
                testID="profit-trend-error"
              />
            ) : points ? (
              <TrendChart
                title={t('analytics.costOverTime')}
                points={costTrend(points)}
                series={COST_SERIES()}
                testID="profit-trend"
              />
            ) : (
              <ReportSkeleton testID="profit-trend-loading" />
            )}
          </ChartCard>
          {discount.length > 0 ? (
            <FigureCard
              title={t('analytics.discountImpact')}
              figures={discount}
              note={t('analytics.discountImpactNote')}
              testID="profit-discount"
            />
          ) : null}
        </>
      )}
      <ChartSection title={t('analytics.profitByType')} lazy={byType} testID="profit-type">
        {(d) => (
          <GroupChart
            title={t('analytics.profitByType')}
            figures={profitFigureChoices()}
            figure={typeFigure}
            onFigure={setTypeFigure}
            rows={profitGroupRows(d.profitByBusinessType, typeFigure)}
            testID="profit-type-chart"
          />
        )}
      </ChartSection>
      {data ? (
        <>
          <AppText variant="heading" accessibilityRole="header">
            {t('analytics.lowMargin', {
              percent: percent(data.meta?.lowMarginThreshold ?? threshold),
            })}
          </AppText>
          <ChoiceChips
            choices={marginChoices}
            value={String(threshold)}
            onChange={(value) => setThreshold(Number(value))}
            label={t('analytics.lowMarginLine')}
            layout="scroll"
            testID="profit-margin"
          />
          {low.length === 0 ? (
            <EmptyState sentence={t('analytics.listEmpty')} testID="analytics-report-empty" />
          ) : (
            <ItemList
              entries={low.map((item) => ({ item, testID: `analytics-item-${item.key}` }))}
              testID="analytics-report-items"
            />
          )}
        </>
      ) : null}
    </AnalyticsFrame>
  );
}
