/**
 * Ledger (the web's Ledger page), read-only: the accounts that have entries, by type, each with
 * its server balance; tap one for its rows. An account's rows come in the server's order (oldest
 * first), each with "balance after", which is the account's all-time balance at that row, not a
 * balance of the chosen days. Dates are widened a day each side before sending (the server's
 * filter leaves both end days out).
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { LedgerPage, LedgerRow } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import { AppText, Card, EmptyState, ListCard, ListRow, Screen } from '../../components';
import { t } from '../../i18n';
import { accountingQueryDays, type Period } from '../../lib/reportPeriod';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { accountGroups, balanceText, ledgerItem } from './booksView';
import { MoreButton } from './MoneyReportScreen';
import {
  defaultPeriod,
  ItemList,
  PeriodChips,
  ReportProblem,
  ReportScroll,
  ReportSkeleton,
} from './ReportParts';
import { usePaged } from './usePaged';

export function LedgerScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(
    () => client.accountingTrialBalance(),
    [client, shop.shopId],
  );
  const groups = state.data ? accountGroups(state.data, false) : [];

  return (
    <Screen
      title={t('books.ledger')}
      onBack={() => navigation.goBack()}
      backTestID="ledger-back"
      testID="ledger"
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="ledger-error" />
        ) : state.status === 'loading' && !state.data ? (
          <ReportSkeleton testID="ledger-loading" />
        ) : groups.length === 0 ? (
          <EmptyState sentence={t('books.noAccounts')} testID="ledger-none" />
        ) : (
          [
            <AppText key="legend" variant="secondary" color="textMuted" testID="ledger-legend">
              {t('books.drCrLegend')}
            </AppText>,
          ].concat(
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
                          balance: balanceText(row),
                        })
                      }
                      last={i === group.rows.length - 1}
                      testID={`ledger-account-${row.accountCode}`}
                    />
                  ))}
                </ListCard>
              </View>
            )),
          )
        )}
      </ReportScroll>
    </Screen>
  );
}

const rowsOf = (p: LedgerPage) => p.entries ?? [];
const totalOf = (p: LedgerPage) => p.totalItems ?? 0;

export function AccountLedgerScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'AccountLedger'>>();
  const { accountId, name, balance } = route.params;
  const { client } = useServices();
  const { tokens } = useTheme();
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const days = accountingQueryDays(period);
  const paged = usePaged<LedgerPage, LedgerRow>(
    (page) => client.accountingLedger(accountId, { from: days.from, to: days.to, page }),
    rowsOf,
    totalOf,
    [client, accountId, period.from, period.to],
  );

  return (
    <Screen
      title={name}
      onBack={() => navigation.goBack()}
      backTestID="account-ledger-back"
      testID="account-ledger"
    >
      <ReportScroll refreshing={paged.refreshing} onRefresh={paged.reload}>
        {balance ? (
          <Card testID="account-ledger-balance">
            <View style={{ gap: tokens.space.xs }}>
              <AppText variant="secondary" color="textSecondary">
                {t('books.balanceNow')}
              </AppText>
              <AppText variant="heading">{balance}</AppText>
            </View>
          </Card>
        ) : null}
        <PeriodChips value={period} onChange={setPeriod} testID="account-ledger-period" />
        <AppText variant="secondary" color="textMuted">
          {t('books.oldestFirst')}
        </AppText>
        {paged.state.status === 'failed' ? (
          <ReportProblem
            error={paged.state.error}
            onRetry={paged.reload}
            testID="account-ledger-error"
          />
        ) : paged.state.status === 'loading' && !paged.state.data ? (
          <ReportSkeleton testID="account-ledger-loading" />
        ) : paged.rows.length === 0 ? (
          <EmptyState sentence={t('books.noRows')} testID="account-ledger-none" />
        ) : (
          <>
            <ItemList
              entries={paged.rows.map((row) => ({
                item: ledgerItem(row),
                onPress: () => navigation.navigate('JournalEntry', { id: row.journalEntryId }),
                testID: `account-ledger-row-${row.id}`,
              }))}
              testID="account-ledger-rows"
            />
            <MoreButton paged={paged} testID="account-ledger-more" />
          </>
        )}
      </ReportScroll>
    </Screen>
  );
}
