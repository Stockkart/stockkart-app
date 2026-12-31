/**
 * Trial balance (the web's Trial Balance page), read-only, as of a day picked on the calendar
 * (default: everything posted so far). The server's two totals, then the accounts with a balance
 * under type headings. The web adds up a subtotal per type and a Balanced badge on the phone's
 * side of the wire; the server has neither, so the phone shows the two totals only.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  DateSheet,
  dayLabel,
  EmptyState,
  ListCard,
  ListRow,
  Screen,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { rupees } from '../../lib/money';
import { todayIst } from '../../lib/today';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { accountGroups, balanceText } from './booksView';
import { ReportProblem, ReportScroll, ReportSkeleton } from './ReportParts';

type AsOf = 'now' | 'day';

export function TrialBalanceScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const today = todayIst();
  const [day, setDay] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const { state, refreshing, reload } = useLoad(
    () => client.accountingTrialBalance(day ?? undefined),
    [client, shop.shopId, day],
  );
  const tb = state.data;
  const groups = tb ? accountGroups(tb, true) : [];
  const choices: readonly Choice<AsOf>[] = [
    { value: 'now', label: t('books.asOfNow') },
    { value: 'day', label: day ? t('books.asOfDay', { day: dayLabel(day) }) : t('books.pickDay') },
  ];

  return (
    <Screen
      title={t('books.trialBalance')}
      onBack={() => navigation.goBack()}
      backTestID="trial-back"
      testID="trial"
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        <ChoiceChips
          choices={choices}
          value={day ? 'day' : 'now'}
          onChange={(v) => (v === 'now' ? setDay(null) : setPicking(true))}
          label={t('books.asOf')}
          layout="fill"
          testID="trial-as-of"
        />
        <DateSheet
          visible={picking}
          title={t('books.asOf')}
          value={day ?? today}
          max={today}
          today={today}
          onDone={(picked) => {
            setPicking(false);
            setDay(picked);
          }}
          onCancel={() => setPicking(false)}
          testID="trial-day"
        />
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="trial-error" />
        ) : state.status === 'loading' && !tb ? (
          <ReportSkeleton testID="trial-loading" />
        ) : tb ? (
          <>
            <Card testID="trial-totals">
              <View style={{ gap: tokens.space.xs }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <AppText color="textSecondary">{t('books.totalDr')}</AppText>
                  <AppText testID="trial-total-dr">{rupees(tb.totalDebit)}</AppText>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <AppText color="textSecondary">{t('books.totalCr')}</AppText>
                  <AppText testID="trial-total-cr">{rupees(tb.totalCredit)}</AppText>
                </View>
                <AppText variant="secondary" color="textMuted">
                  {[t('books.asOfLine', { day: dayLabel(tb.asOf) }), t('books.drCrLegend')].join(
                    '. ',
                  )}
                </AppText>
              </View>
            </Card>
            {groups.length === 0 ? (
              <EmptyState sentence={t('books.noAccounts')} testID="trial-none" />
            ) : (
              groups.map((group) => (
                <View key={group.type} style={{ gap: tokens.space.sm }}>
                  <AppText variant="secondary" color="textSecondary">
                    {group.label}
                  </AppText>
                  <ListCard>
                    {group.rows.map((row, i) => (
                      <ListRow
                        key={row.accountId}
                        label={row.accountName}
                        amount={balanceText(row)}
                        onPress={() =>
                          navigation.navigate('AccountLedger', {
                            accountId: row.accountId,
                            name: row.accountName,
                            code: row.accountCode,
                          })
                        }
                        last={i === group.rows.length - 1}
                        testID={`trial-account-${row.accountCode}`}
                      />
                    ))}
                  </ListCard>
                </View>
              ))
            )}
          </>
        ) : null}
      </ReportScroll>
    </Screen>
  );
}
