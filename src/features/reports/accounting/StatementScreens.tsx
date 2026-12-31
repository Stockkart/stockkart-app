/**
 * Profit & loss and Balance sheet (the web's `ProfitAndLossPage` and `BalanceSheetPage`), one
 * call each. Totals, net profit and the balance-sheet difference are the server's; lines open
 * the account's ledger. A small chart puts the server's totals side by side.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { FinancialLine } from '../../../api/reportsContracts';
import { useServices, useShop } from '../../../app/services';
import {
  AppText,
  ChoiceChips,
  DateSheet,
  dayLabel,
  EmptyState,
  Notice,
  Screen,
  type Choice,
} from '../../../components';
import { t } from '../../../i18n';
import type { Period } from '../../../lib/reportPeriod';
import { todayIst } from '../../../lib/today';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { ChartCard, RankBars, SplitBar } from '../charts/Charts';
import {
  defaultPeriod,
  FigureCard,
  ItemList,
  PeriodChips,
  ReportProblem,
  ReportScroll,
  ReportSkeleton,
} from '../ReportParts';
import {
  balanceSheetFigures,
  expenseBars,
  fundingSlices,
  imbalanceText,
  profitLossBars,
  profitLossFigures,
  statementItems,
} from './statementsView';

/** A statement section: its heading, then the accounts with an amount, each opening its ledger. */
function Lines({
  title,
  lines,
  testID,
}: {
  title: string;
  lines: readonly FinancialLine[] | null | undefined;
  testID: string;
}) {
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const items = statementItems(lines);
  return (
    <View style={{ gap: tokens.space.sm }}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      {items.length === 0 ? (
        <AppText color="textSecondary" testID={`${testID}-none`}>
          {t('books.noLines')}
        </AppText>
      ) : (
        <ItemList
          entries={items.map((item) => {
            const line = (lines ?? []).find((l) => l.accountId === item.key);
            return {
              item,
              onPress: () =>
                navigation.navigate('AccountLedger', {
                  accountId: item.key,
                  name: item.title,
                  code: line?.accountCode ?? '',
                }),
              testID: `${testID}-${line?.accountCode ?? item.key}`,
            };
          })}
          testID={testID}
        />
      )}
    </View>
  );
}

export function ProfitLossScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const { state, refreshing, reload } = useLoad(
    () => client.profitAndLoss(period.from, period.to),
    [client, shop.shopId, period.from, period.to],
  );
  const pl = state.data;
  const expenses = pl ? expenseBars(pl) : [];

  return (
    <Screen
      title={t('books.profitLoss')}
      onBack={() => navigation.goBack()}
      backTestID="profit-loss-back"
      testID="profit-loss"
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        <PeriodChips value={period} onChange={setPeriod} testID="profit-loss-period" />
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="profit-loss-error" />
        ) : state.status === 'loading' && !pl ? (
          <ReportSkeleton testID="profit-loss-loading" />
        ) : pl ? (
          <>
            <FigureCard figures={profitLossFigures(pl)} testID="profit-loss-figures" />
            {pl.totalRevenue === 0 && pl.totalExpense === 0 ? (
              <EmptyState sentence={t('books.noActivity')} testID="profit-loss-none" />
            ) : (
              <>
                <ChartCard title={t('books.incomeVsExpenses')} testID="profit-loss-chart-card">
                  <RankBars rows={profitLossBars(pl)} testID="profit-loss-chart" />
                </ChartCard>
                <Lines
                  title={t('books.income')}
                  lines={pl.revenueLines}
                  testID="profit-loss-income"
                />
                {expenses.length > 1 ? (
                  <ChartCard title={t('books.biggestExpenses')} testID="profit-loss-expense-card">
                    <RankBars rows={expenses} testID="profit-loss-expense-chart" />
                  </ChartCard>
                ) : null}
                <Lines
                  title={t('books.expenses')}
                  lines={pl.expenseLines}
                  testID="profit-loss-expenses"
                />
              </>
            )}
            <AppText variant="secondary" color="textMuted">
              {t('books.plNote')}
            </AppText>
          </>
        ) : null}
      </ReportScroll>
    </Screen>
  );
}

type AsOf = 'today' | 'day';

export function BalanceSheetScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const today = todayIst();
  const [day, setDay] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const asOf = day ?? today;
  const { state, refreshing, reload } = useLoad(
    () => client.balanceSheet(asOf),
    [client, shop.shopId, asOf],
  );
  const bs = state.data;
  const difference = bs ? imbalanceText(bs) : null;
  const choices: readonly Choice<AsOf>[] = [
    { value: 'today', label: t('period.today') },
    { value: 'day', label: day ? t('books.asOfDay', { day: dayLabel(day) }) : t('books.pickDay') },
  ];

  return (
    <Screen
      title={t('books.balanceSheet')}
      onBack={() => navigation.goBack()}
      backTestID="balance-sheet-back"
      testID="balance-sheet"
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        <ChoiceChips
          choices={choices}
          value={day ? 'day' : 'today'}
          onChange={(v) => (v === 'today' ? setDay(null) : setPicking(true))}
          label={t('books.asOf')}
          layout="fill"
          testID="balance-sheet-as-of"
        />
        <DateSheet
          visible={picking}
          title={t('books.asOf')}
          value={asOf}
          max={today}
          today={today}
          onDone={(picked) => {
            setPicking(false);
            setDay(picked === today ? null : picked);
          }}
          onCancel={() => setPicking(false)}
          testID="balance-sheet-day"
        />
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="balance-sheet-error" />
        ) : state.status === 'loading' && !bs ? (
          <ReportSkeleton testID="balance-sheet-loading" />
        ) : bs ? (
          <>
            <FigureCard
              figures={balanceSheetFigures(bs)}
              note={t('books.asOfLine', { day: dayLabel(bs.asOf) })}
              testID="balance-sheet-figures"
            />
            {difference ? (
              <Notice tone="info" title={difference} testID="balance-sheet-difference" />
            ) : null}
            <ChartCard
              title={t('books.fundedBy')}
              note={t('books.fundedByNote')}
              testID="balance-sheet-chart-card"
            >
              <SplitBar
                title={t('books.fundedBy')}
                slices={fundingSlices(bs)}
                testID="balance-sheet-chart"
              />
            </ChartCard>
            <Lines title={t('books.assets')} lines={bs.assets} testID="balance-sheet-assets" />
            <Lines
              title={t('books.liabilities')}
              lines={bs.liabilities}
              testID="balance-sheet-liabilities"
            />
            <Lines title={t('books.equity')} lines={bs.equity} testID="balance-sheet-equity" />
            <AppText variant="secondary" color="textMuted">
              {t('books.bsNote')}
            </AppText>
          </>
        ) : null}
      </ReportScroll>
    </Screen>
  );
}
