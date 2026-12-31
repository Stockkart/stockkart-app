/**
 * Parts the analytics report screens share: the screen frame (top bar, period chips, the scroll
 * body whose charts load one after another), a ranked chart that can also be seen as a ring, and
 * a "find one" sheet for the per-customer and per-product drill-downs.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import {
  AppText,
  BottomSheet,
  ChoiceChips,
  ListCard,
  ListRow,
  Screen,
  SearchField,
  SkeletonList,
  type Choice,
  type TopBarAction,
} from '../../../components';
import { t } from '../../../i18n';
import type { Period } from '../../../lib/reportPeriod';
import type { RootNavigation } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ChartCard, DonutChart, RankBars, type RankRow } from '../charts/Charts';
import { ChartScroll } from '../charts/LazyCharts';
import { PeriodChips, ReportProblem } from '../ReportParts';
import { rowsAsSlices } from './analyticsCharts';

export function AnalyticsFrame({
  title,
  period,
  onPeriod,
  note,
  refreshing,
  onRefresh,
  action,
  children,
  testID = 'analytics-report',
}: {
  title: string;
  /** Left out for a report without dates (Stock). */
  period?: Period;
  onPeriod?: (period: Period) => void;
  /** A line in place of the period chips. */
  note?: string;
  refreshing: boolean;
  onRefresh: () => void;
  action?: TopBarAction;
  children: ReactNode;
  testID?: string;
}) {
  const navigation = useNavigation<RootNavigation>();
  return (
    <Screen
      title={title}
      onBack={() => navigation.goBack()}
      backTestID={`${testID}-back`}
      action={action}
      testID={testID}
    >
      <ChartScroll refreshing={refreshing} onRefresh={onRefresh} testID={`${testID}-scroll`}>
        {period && onPeriod ? (
          <PeriodChips value={period} onChange={onPeriod} testID={`${testID}-period`} />
        ) : note ? (
          <AppText variant="secondary" color="textSecondary">
            {note}
          </AppText>
        ) : null}
        {children}
      </ChartScroll>
    </Screen>
  );
}

export interface Refresh {
  /** A counter the screen's loads take as an input: a new value loads them again. */
  key: number;
  refresh(): void;
  pulled: boolean;
  settle(): void;
}

/** Pull to refresh for a screen of queued loads. */
export function useRefresh(): Refresh {
  const [key, setKey] = useState(0);
  const [pulled, setPulled] = useState(false);
  return {
    key,
    pulled,
    refresh: () => {
      setPulled(true);
      setKey((k) => k + 1);
    },
    settle: () => setPulled(false),
  };
}

/** The pull-to-refresh spinner: on from the pull until the screen's first load has answered. */
export function useRefreshing(refresh: Refresh, loading: boolean): boolean {
  const sawLoading = useRef(false);
  const { pulled, settle } = refresh;
  useEffect(() => {
    if (!pulled) {
      sawLoading.current = false;
    } else if (loading) {
      sawLoading.current = true;
    } else if (sawLoading.current) {
      settle();
    }
  }, [pulled, loading, settle]);
  return pulled;
}

type ChartView = 'bars' | 'ring';

export interface GroupChartProps<F extends string> {
  title: string;
  note?: string | null;
  figures: readonly Choice<F>[];
  figure: F;
  onFigure: (figure: F) => void;
  rows: readonly RankRow[];
  testID: string;
}

/**
 * A ranked chart: bars by default, the same rows as a ring on request, with chips to pick the
 * figure. `figures` empty = one figure, no chips.
 */
export function GroupChart<F extends string>({
  title,
  note,
  figures,
  figure,
  onFigure,
  rows,
  testID,
}: GroupChartProps<F>) {
  const { tokens } = useTheme();
  const [view, setView] = useState<ChartView>('bars');
  const views: readonly Choice<ChartView>[] = [
    { value: 'bars', label: t('chart.viewBars') },
    { value: 'ring', label: t('chart.viewRing') },
  ];
  return (
    <View style={{ gap: tokens.space.sm + tokens.space.xs }}>
      {figures.length > 1 ? (
        <ChoiceChips
          choices={figures}
          value={figure}
          onChange={onFigure}
          label={t('chart.figure')}
          layout="scroll"
          testID={`${testID}-figure`}
        />
      ) : null}
      {rows.length > 1 ? (
        <ChoiceChips
          choices={views}
          value={view}
          onChange={setView}
          label={t('chart.view')}
          layout="fill"
          testID={`${testID}-view`}
        />
      ) : null}
      {view === 'ring' && rows.length > 1 ? (
        <DonutChart title={title} slices={rowsAsSlices(rows)} testID={`${testID}-ring`} />
      ) : (
        <RankBars rows={rows} testID={`${testID}-bars`} />
      )}
      {note ? (
        <AppText variant="secondary" color="textMuted" testID={`${testID}-note`}>
          {note}
        </AppText>
      ) : null}
    </View>
  );
}

/** A {@link GroupChart} in its card, for data the screen already has. */
export function GroupChartCard<F extends string>(
  props: GroupChartProps<F> & { cardNote?: string },
) {
  const { cardNote, ...chart } = props;
  return (
    <ChartCard title={props.title} note={cardNote} testID={`${props.testID}-card`}>
      <GroupChart {...chart} />
    </ChartCard>
  );
}

export interface Found {
  id: string;
  name: string;
  line?: string;
}

/**
 * "Find a customer" / "Find a product": type, search on submit or after a short pause, pick one.
 * One search runs at a time; a newer search drops the older answer.
 */
export function FindSheet({
  visible,
  title,
  placeholder,
  search,
  onPick,
  onClose,
  testID,
}: {
  visible: boolean;
  title: string;
  placeholder: string;
  search: (text: string) => Promise<Found[]>;
  onPick: (found: Found) => void;
  onClose: () => void;
  testID: string;
}) {
  const { tokens } = useTheme();
  const [text, setText] = useState('');
  const [results, setResults] = useState<Found[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const run = useRef(0);
  const searcher = useRef(search);
  searcher.current = search;

  function find(query: string) {
    const id = ++run.current;
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      setBusy(false);
      setError(null);
      return;
    }
    setBusy(true);
    setError(null);
    searcher.current(q).then(
      (found) => {
        if (id !== run.current) return;
        setResults(found);
        setBusy(false);
      },
      (e: unknown) => {
        if (id !== run.current) return;
        setError(e);
        setBusy(false);
      },
    );
  }

  useEffect(() => {
    if (!visible) return undefined;
    const timer = setTimeout(() => find(text), 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, visible]);

  useEffect(() => {
    if (!visible) {
      run.current += 1;
      setText('');
      setResults(null);
      setError(null);
      setBusy(false);
    }
  }, [visible]);

  return (
    <BottomSheet
      visible={visible}
      title={title}
      closeLabel={t('common.cancel')}
      onClose={onClose}
      testID={testID}
    >
      <View style={{ gap: tokens.space.md }}>
        <SearchField
          value={text}
          onChangeText={setText}
          onSubmit={() => find(text)}
          placeholder={placeholder}
          label={t('common.search')}
          clearLabel={t('common.clear')}
          autoFocus
          testID={`${testID}-search`}
        />
        {error ? (
          <ReportProblem error={error} onRetry={() => find(text)} testID={`${testID}-error`} />
        ) : busy && !results ? (
          <SkeletonList rows={3} testID={`${testID}-loading`} />
        ) : results === null ? (
          <AppText color="textSecondary">{t('analytics.findHint')}</AppText>
        ) : results.length === 0 ? (
          <AppText color="textSecondary" testID={`${testID}-none`}>
            {t('analytics.findNone')}
          </AppText>
        ) : (
          <ListCard testID={`${testID}-results`}>
            {results.slice(0, 8).map((found, i, shown) => (
              <ListRow
                key={found.id}
                label={found.name}
                line={found.line}
                onPress={() => onPick(found)}
                last={i === shown.length - 1}
                testID={`${testID}-result-${i}`}
              />
            ))}
          </ListCard>
        )}
      </View>
    </BottomSheet>
  );
}
