/**
 * One table of GSTR-1 or GSTR-2 for a month, row by row (the web's line tables): the table's
 * server totals, then each row as a card; tapping a row lists every column it has. Rows are shown
 * 50 at a time, the rest behind Show more (the server sends the whole table in one answer).
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';

import { useServices, useShop } from '../../app/services';
import { AppText, EmptyState, Screen, SecondaryButton } from '../../components';
import { t } from '../../i18n';
import { count } from '../../lib/money';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { gstLineItem, tableFigures, tableLabel, tableOf } from './gstLinesView';
import { monthLabel } from './GstReturnsScreen';
import { FigureCard, ItemList, ReportProblem, ReportScroll, ReportSkeleton } from './ReportParts';

const PAGE = 50;

export function GstLinesScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'GstLines'>>();
  const { ret, table, period } = route.params;
  const { client } = useServices();
  const shop = useShop();
  const [showing, setShowing] = useState(PAGE);
  const { state, refreshing, reload } = useLoad(
    async () =>
      tableOf(ret === 'gstr1' ? await client.gstr1(period) : await client.gstr2(period), table),
    [client, shop.shopId, ret, table, period],
  );
  const lines = state.data?.lines ?? [];
  const figures = tableFigures(state.data ?? null);

  return (
    <Screen
      title={t(ret === 'gstr1' ? 'gst.gstr1' : 'gst.gstr2')}
      onBack={() => navigation.goBack()}
      backTestID="gst-lines-back"
      testID="gst-lines"
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        <AppText variant="heading" accessibilityRole="header" testID="gst-lines-title">
          {tableLabel(ret, table)}
        </AppText>
        <AppText variant="secondary" color="textSecondary">
          {t('gst.monthLine', { month: monthLabel(period) })}
        </AppText>
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="gst-lines-error" />
        ) : state.status === 'loading' ? (
          <ReportSkeleton testID="gst-lines-loading" />
        ) : (
          <>
            {figures.length > 0 ? (
              <FigureCard
                title={t('gst.tableTotals')}
                figures={figures}
                testID="gst-lines-totals"
              />
            ) : null}
            {lines.length === 0 ? (
              <EmptyState sentence={t('gst.noLines')} testID="gst-lines-none" />
            ) : (
              <>
                <ItemList
                  entries={lines.slice(0, showing).map((line, i) => ({
                    item: gstLineItem(line, i),
                    testID: `gst-line-${i}`,
                  }))}
                  testID="gst-lines-rows"
                />
                <AppText variant="secondary" color="textSecondary" testID="gst-lines-count">
                  {t('analytics.shownOf', {
                    shown: count(Math.min(showing, lines.length)),
                    total: count(lines.length),
                  })}
                </AppText>
                {lines.length > showing ? (
                  <SecondaryButton
                    label={t('reports.showMore')}
                    onPress={() => setShowing((n) => n + PAGE)}
                    testID="gst-lines-more"
                  />
                ) : null}
              </>
            )}
          </>
        )}
      </ReportScroll>
    </Screen>
  );
}
