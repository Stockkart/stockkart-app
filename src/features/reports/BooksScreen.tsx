/**
 * Books (the web's Accounting overview): Cash, Bank, Stock, what customers owe and what the shop
 * owes vendors (each the server's trial-balance balance with Dr / Cr), the latest entries, and
 * the ways into everything else: Entries, Ledger, Trial balance, Profit & loss, Balance sheet,
 * Customer and Vendor accounts, Chart of accounts. Two calls, one after the other
 * (`/accounting/reports/trial-balance`, then `/accounting/journal-entries`).
 *
 * A user who may write to the books (`canWriteBooks`) also gets New entry and Opening balances.
 * "Rebuild books" stays on the computer: with `force` it deletes every posted journal and posts
 * them again, the server has no role check on it and the web shows it to every member with
 * Accounting, so it is not a thing to reach with one thumb.
 */
import { useNavigation } from '@react-navigation/native';

import { useServices, useShop } from '../../app/services';
import { AppText, EmptyState, ListCard, ListRow, Screen } from '../../components';
import { t } from '../../i18n';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useBooksWrite } from './accounting/useBooksWrite';
import { journalItem, keyBalances } from './booksView';
import { ComputerRows, ItemList, ReportProblem, ReportScroll, ReportSkeleton } from './ReportParts';

const RECENT = 10;

export function BooksScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const canWrite = useBooksWrite();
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
                  amount={b.text}
                  onPress={
                    b.row
                      ? () =>
                          navigation.navigate('AccountLedger', {
                            accountId: b.row?.accountId ?? '',
                            name: b.row?.accountName ?? b.label,
                            code: b.code,
                            balance: b.ledgerText,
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
                testID="books-open-trial"
              />
              <ListRow
                icon="trend"
                label={t('books.profitLoss')}
                line={t('books.profitLossLine')}
                onPress={() => navigation.navigate('ProfitLoss')}
                testID="books-open-profit-loss"
              />
              <ListRow
                icon="credit"
                label={t('books.balanceSheet')}
                line={t('books.balanceSheetLine')}
                onPress={() => navigation.navigate('BalanceSheet')}
                testID="books-open-balance-sheet"
              />
              <ListRow
                icon="person"
                label={t('books.partyCustomers')}
                line={t('books.partyCustomersLine')}
                onPress={() => navigation.navigate('CustomerAccounts')}
                testID="books-open-customers"
              />
              <ListRow
                icon="vendor"
                label={t('books.partyVendors')}
                line={t('books.partyVendorsLine')}
                onPress={() => navigation.navigate('VendorAccounts')}
                testID="books-open-vendors"
              />
              <ListRow
                icon="document"
                label={t('accounts.title')}
                line={t('accounts.titleLine')}
                onPress={() => navigation.navigate('ChartOfAccounts')}
                last
                testID="books-open-accounts"
              />
            </ListCard>
            {canWrite ? (
              <ListCard testID="books-write">
                <ListRow
                  icon="plus"
                  label={t('journal.new')}
                  line={t('journal.newLine')}
                  onPress={() => navigation.navigate('JournalNew')}
                  testID="books-new-entry"
                />
                <ListRow
                  icon="edit"
                  label={t('books.openingBalances')}
                  line={t('books.openingBalancesLine')}
                  onPress={() => navigation.navigate('OpeningBalances')}
                  last
                  testID="books-opening"
                />
              </ListCard>
            ) : null}
            <AppText variant="heading" accessibilityRole="header">
              {t('books.recent')}
            </AppText>
            {data.recent.entries.length === 0 ? (
              <EmptyState sentence={t('books.noEntries')} testID="books-none" />
            ) : (
              <ItemList
                entries={data.recent.entries.map((entry) => ({
                  item: journalItem(entry),
                  onPress: () => navigation.navigate('JournalEntry', { id: entry.id }),
                  testID: `books-entry-${entry.id}`,
                }))}
                testID="books-entries"
              />
            )}
          </>
        ) : null}
        <ComputerRows
          rows={[{ label: 'books.rebuild', path: '/dashboard/accounting' }]}
          testID="books-computer"
        />
      </ReportScroll>
    </Screen>
  );
}
