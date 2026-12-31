/**
 * One analytics report (Sales, Profit, Stock, Customers, Products or Vendors), loading only its
 * own endpoint for the chosen period: a summary card of server figures, what they mean, and the
 * report's list (Stock has five, picked with chips). Charts, group-by tables, thresholds and the
 * per-customer / per-product drill-downs stay on the computer.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';

import { useServices, useShop } from '../../app/services';
import { AppText, ChoiceChips, EmptyState, Screen, type Choice } from '../../components';
import { t } from '../../i18n';
import { count } from '../../lib/money';
import { analyticsRange, type Period } from '../../lib/reportPeriod';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { ANALYTICS_TITLE, loadAnalytics, usesPeriod } from './analyticsView';
import {
  ComputerRows,
  FigureCard,
  ItemList,
  PeriodChips,
  ReportProblem,
  ReportScroll,
  ReportSkeleton,
} from './ReportParts';

export function AnalyticsReportScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'AnalyticsReport'>>();
  const { kind } = route.params;
  const { client } = useServices();
  const shop = useShop();
  const [period, setPeriod] = useState<Period>(route.params.period);
  const [listKey, setListKey] = useState<string | null>(null);
  const dated = usesPeriod(kind);
  const { state, refreshing, reload } = useLoad(
    () => loadAnalytics(client, kind, analyticsRange(period)),
    [client, shop.shopId, kind, dated ? period.from : '', dated ? period.to : ''],
  );
  const view = state.data;
  const lists = view?.lists ?? [];
  const list = lists.find((l) => l.key === listKey) ?? lists[0];
  const listChoices: readonly Choice<string>[] = lists.map((l) => ({
    value: l.key,
    label:
      l.total != null
        ? t('analytics.listWithCount', { list: l.label, count: count(l.total) })
        : l.label,
  }));

  return (
    <Screen
      title={t(ANALYTICS_TITLE[kind])}
      onBack={() => navigation.goBack()}
      backTestID="analytics-report-back"
      testID="analytics-report"
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        {dated ? (
          <PeriodChips value={period} onChange={setPeriod} testID="analytics-report-period" />
        ) : (
          <AppText variant="secondary" color="textSecondary">
            {t('analytics.stockNow')}
          </AppText>
        )}
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="analytics-report-error" />
        ) : state.status === 'loading' && !view ? (
          <ReportSkeleton testID="analytics-report-loading" />
        ) : view ? (
          <>
            <FigureCard figures={view.figures} note={view.note} testID="analytics-report-figures" />
            {lists.length > 1 ? (
              <ChoiceChips
                choices={listChoices}
                value={list?.key ?? null}
                onChange={setListKey}
                label={t('analytics.lists')}
                layout="scroll"
                testID="analytics-report-lists"
              />
            ) : list ? (
              <AppText variant="heading" accessibilityRole="header">
                {list.label}
              </AppText>
            ) : null}
            {list && list.items.length === 0 ? (
              <EmptyState sentence={t('analytics.listEmpty')} testID="analytics-report-empty" />
            ) : (
              <ItemList
                entries={(list?.items ?? []).map((item) => ({
                  item,
                  testID: `analytics-item-${item.key}`,
                }))}
                testID="analytics-report-items"
              />
            )}
            {list?.total != null && list.total > list.items.length ? (
              <AppText variant="secondary" color="textSecondary" testID="analytics-report-more">
                {t('analytics.firstOf', {
                  shown: count(list.items.length),
                  total: count(list.total),
                })}
              </AppText>
            ) : null}
          </>
        ) : null}
        <ComputerRows
          rows={[{ label: 'analytics.chartsOnComputer', path: '/dashboard/analytics' }]}
          testID="analytics-report-computer"
        />
      </ReportScroll>
    </Screen>
  );
}
