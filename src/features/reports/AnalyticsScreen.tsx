/**
 * Analytics hub (the web's Analytics page): pick a period, see the Sales headline for it (one
 * call, `GET /analytics/sales`), and open one of the six reports, each loading only its own
 * endpoint. The server runs at most three analytics calls at once, so nothing else is fetched
 * ahead; a busy answer says so calmly.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';

import { useServices, useShop } from '../../app/services';
import { ListCard, ListRow, Screen, type IconName } from '../../components';
import { t } from '../../i18n';
import { analyticsRange, type Period } from '../../lib/reportPeriod';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import {
  ANALYTICS_KINDS,
  ANALYTICS_LINE,
  ANALYTICS_TITLE,
  loadAnalytics,
  type AnalyticsKind,
} from './analyticsView';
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
    () => loadAnalytics(client, 'sales', analyticsRange(period)),
    [client, shop.shopId, period.from, period.to],
  );
  const headline = state.data?.figures.slice(0, 3) ?? [];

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
        ) : state.status === 'loading' && !state.data ? (
          <ReportSkeleton testID="analytics-loading" />
        ) : (
          <FigureCard title={t('analytics.sales')} figures={headline} testID="analytics-headline" />
        )}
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
