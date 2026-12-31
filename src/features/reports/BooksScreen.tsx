/**
 * Books (the web's Accounting overview), read-only: Cash, Bank, Stock, what customers owe and
 * what the shop owes vendors (each the server's trial-balance balance with Dr / Cr), the latest
 * entries, and the ways into Entries, Ledger and Trial balance. Two calls, one after the other
 * (`/accounting/reports/trial-balance`, then `/accounting/journal-entries`).
 *
 * Manual entries, reversing, opening balances, account changes and "Rebuild books" stay on the
 * computer: the server does not check the party, the account or a system account on a manual
 * entry, and Rebuild deletes and re-posts the books.
 */
import { useNavigation } from '@react-navigation/native';

import { useServices, useShop } from '../../app/services';
import { AppText, EmptyState, ListCard, ListRow, Screen } from '../../components';
import { t } from '../../i18n';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { journalItem, keyBalances } from './booksView';
import { ComputerRows, ItemCard, ReportProblem, ReportScroll, ReportSkeleton } from './ReportParts';

const RECENT = 10;

export function BooksScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const { state, refreshing, reload } = useLoad(async () => {
    const tb = await client.accountingTrialBalance();
    const recent = await client.accountingJournals({ page: 0, size: RECENT });
    return { tb, recent };
  }, [client, shop.shopId]);
  useFocusReload(reload);
  const data = state.data;

  return (
    <Screen
      title={t('books.title')}
      onBack={() => navigation.goBack()}
      backTestID="books-back"
      testID="books"
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="books-error" />
        ) : state.status === 'loading' && !data ? (
          <ReportSkeleton testID="books-loading" />
        ) : data ? (
          <>
            <AppText variant="secondary" color="textSecondary">
              {t('books.balancesNow')}
            </AppText>
            <ListCard testID="books-balances">
              {keyBalances(data.tb).map((b, i, all) => (
                <ListRow
                  key={b.code}
                  label={b.label}
                  trailing={<AppText testID={`books-balance-${b.code}`}>{b.text}</AppText>}
                  onPress={
                    b.row
                      ? () =>
                          navigation.navigate('AccountLedger', {
                            accountId: b.row?.accountId ?? '',
                            name: b.row?.accountName ?? b.label,
                            code: b.code,
                            balance: b.text,
                          })
                      : undefined
                  }
                  last={i === all.length - 1}
                  testID={`books-account-${b.code}`}
                />
              ))}
            </ListCard>
            <ListCard testID="books-open">
              <ListRow
                icon="document"
                label={t('books.entries')}
                line={t('books.entriesLine')}
                onPress={() => navigation.navigate('Journal')}
                testID="books-open-journal"
              />
              <ListRow
                icon="receipt"
                label={t('books.ledger')}
                line={t('books.ledgerLine')}
                onPress={() => navigation.navigate('Ledger')}
                testID="books-open-ledger"
              />
              <ListRow
                icon="count"
                label={t('books.trialBalance')}
                line={t('books.trialBalanceLine')}
                onPress={() => navigation.navigate('TrialBalance')}
                last
                testID="books-open-trial"
              />
            </ListCard>
            <AppText variant="heading" accessibilityRole="header">
              {t('books.recent')}
            </AppText>
            {data.recent.entries.length === 0 ? (
              <EmptyState sentence={t('books.noEntries')} testID="books-none" />
            ) : (
              data.recent.entries.map((entry) => (
                <ItemCard
                  key={entry.id}
                  item={journalItem(entry)}
                  onPress={() => navigation.navigate('JournalEntry', { id: entry.id })}
                  testID={`books-entry-${entry.id}`}
                />
              ))
            )}
          </>
        ) : null}
        <ComputerRows
          rows={[
            { label: 'books.manualEntry', path: '/dashboard/accounting/journal/new' },
            { label: 'books.openingBalances', path: '/dashboard/accounting/opening-balances' },
            { label: 'web.chartOfAccounts', path: '/dashboard/accounting/chart-of-accounts' },
            { label: 'books.profitLoss', path: '/dashboard/accounting/reports/profit-and-loss' },
            { label: 'books.balanceSheet', path: '/dashboard/accounting/reports/balance-sheet' },
            { label: 'books.rebuild', path: '/dashboard/accounting' },
          ]}
          testID="books-computer"
        />
      </ReportScroll>
    </Screen>
  );
}
