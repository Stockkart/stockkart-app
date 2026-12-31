/**
 * Entries (the web's Journal) and one entry's detail, read-only.
 *
 * The list has a chip per source (All, Sales, Purchases, Money in, Money out, Manual, Reversals).
 * The server ignores dates when a source is set, so the period chips show under All only. Dates
 * are widened a day each side before sending: the server's date filter leaves both end days out
 * (`accountingQueryDays`).
 *
 * The detail shows each line (account, party, Dr / Cr, memo) with the server's totals, and links
 * to the entry it reverses or that reversed it. Reverse stays on the computer: it does not change
 * the bill or the stock it came from.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { JournalEntriesPage, JournalEntry } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  ChoiceChips,
  Chip,
  EmptyState,
  ListCard,
  ListRow,
  Screen,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { rupees } from '../../lib/money';
import { accountingQueryDays, type Period } from '../../lib/reportPeriod';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { shortDate } from '../products/productView';
import {
  JOURNAL_FILTERS,
  journalItem,
  lineAmount,
  sourceLabel,
  type JournalFilter,
} from './booksView';
import { MoreButton } from './MoneyReportScreen';
import {
  ComputerRows,
  defaultPeriod,
  ItemCard,
  PeriodChips,
  ReportProblem,
  ReportScroll,
  ReportSkeleton,
} from './ReportParts';
import { usePaged } from './usePaged';

const rowsOf = (p: JournalEntriesPage) => p.entries ?? [];
const totalOf = (p: JournalEntriesPage) => p.totalItems ?? 0;

export function JournalScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const [filter, setFilter] = useState<JournalFilter>('ALL');
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const days = accountingQueryDays(period);
  const paged = usePaged<JournalEntriesPage, JournalEntry>(
    (page) =>
      client.accountingJournals(
        filter === 'ALL' ? { from: days.from, to: days.to, page } : { sourceType: filter, page },
      ),
    rowsOf,
    totalOf,
    [
      client,
      shop.shopId,
      filter,
      filter === 'ALL' ? period.from : '',
      filter === 'ALL' ? period.to : '',
    ],
  );
  const chips: readonly Choice<JournalFilter>[] = JOURNAL_FILTERS.map((f) => ({
    value: f.value,
    label: t(f.label),
  }));

  return (
    <Screen
      title={t('books.entries')}
      onBack={() => navigation.goBack()}
      backTestID="journal-back"
      testID="journal"
    >
      <ReportScroll refreshing={paged.refreshing} onRefresh={paged.reload}>
        <ChoiceChips
          choices={chips}
          value={filter}
          onChange={setFilter}
          label={t('books.entries')}
          testID="journal-filter"
        />
        {filter === 'ALL' ? (
          <PeriodChips value={period} onChange={setPeriod} testID="journal-period" />
        ) : (
          <AppText variant="secondary" color="textSecondary">
            {t('books.allDates')}
          </AppText>
        )}
        {paged.state.status === 'failed' ? (
          <ReportProblem error={paged.state.error} onRetry={paged.reload} testID="journal-error" />
        ) : paged.state.status === 'loading' && !paged.state.data ? (
          <ReportSkeleton testID="journal-loading" />
        ) : paged.rows.length === 0 ? (
          <EmptyState sentence={t('books.noEntries')} testID="journal-none" />
        ) : (
          <>
            {paged.rows.map((entry) => (
              <ItemCard
                key={entry.id}
                item={journalItem(entry)}
                onPress={() => navigation.navigate('JournalEntry', { id: entry.id })}
                testID={`journal-entry-${entry.id}`}
              />
            ))}
            <MoreButton paged={paged} testID="journal-more" />
          </>
        )}
        <ComputerRows
          rows={[{ label: 'books.manualEntry', path: '/dashboard/accounting/journal/new' }]}
          testID="journal-computer"
        />
      </ReportScroll>
    </Screen>
  );
}

export function JournalEntryScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'JournalEntry'>>();
  const { id } = route.params;
  const { client } = useServices();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(() => client.accountingJournal(id), [client, id]);
  const entry = state.data;

  return (
    <Screen
      title={entry?.entryNo ?? t('books.entry')}
      onBack={() => navigation.goBack()}
      backTestID="journal-entry-back"
      testID="journal-entry"
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="journal-entry-error" />
        ) : state.status === 'loading' && !entry ? (
          <ReportSkeleton testID="journal-entry-loading" />
        ) : entry ? (
          <>
            <Card testID="journal-entry-head">
              <View style={{ gap: tokens.space.xs }}>
                <AppText variant="heading">
                  {entry.narration?.trim() || sourceLabel(entry.sourceType)}
                </AppText>
                <AppText variant="secondary" color="textSecondary">
                  {[sourceLabel(entry.sourceType), shortDate(entry.txnDate)].join(' · ')}
                </AppText>
                {entry.status === 'REVERSED' ? (
                  <Chip label={t('books.reversed')} tone="warning" testID="journal-entry-status" />
                ) : null}
              </View>
            </Card>
            {entry.lines.map((line) => (
              <ItemCard
                key={line.lineIndex}
                item={{
                  key: String(line.lineIndex),
                  title: line.accountName,
                  line: [line.accountCode, line.partyDisplayName].filter(Boolean).join(' · '),
                  detail: line.memo ?? undefined,
                  value: lineAmount(line),
                }}
                onPress={() =>
                  navigation.navigate('AccountLedger', {
                    accountId: line.accountId,
                    name: line.accountName,
                    code: line.accountCode,
                  })
                }
                testID={`journal-line-${line.lineIndex}`}
              />
            ))}
            <Card testID="journal-entry-totals">
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <AppText color="textSecondary">{t('books.totalDr')}</AppText>
                <AppText>{rupees(entry.totalDebit)}</AppText>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <AppText color="textSecondary">{t('books.totalCr')}</AppText>
                <AppText>{rupees(entry.totalCredit)}</AppText>
              </View>
            </Card>
            {entry.reversesEntryId || entry.reversedByEntryId ? (
              <ListCard>
                {entry.reversesEntryId ? (
                  <ListRow
                    icon="document"
                    label={t('books.reverses')}
                    onPress={() =>
                      navigation.push('JournalEntry', { id: entry.reversesEntryId ?? '' })
                    }
                    last={!entry.reversedByEntryId}
                    testID="journal-entry-reverses"
                  />
                ) : null}
                {entry.reversedByEntryId ? (
                  <ListRow
                    icon="document"
                    label={t('books.reversedBy')}
                    onPress={() =>
                      navigation.push('JournalEntry', { id: entry.reversedByEntryId ?? '' })
                    }
                    last
                    testID="journal-entry-reversed-by"
                  />
                ) : null}
              </ListCard>
            ) : null}
          </>
        ) : null}
        <ComputerRows
          rows={[{ label: 'books.reverseOnComputer', path: `/dashboard/accounting/journal/${id}` }]}
          testID="journal-entry-computer"
        />
      </ReportScroll>
    </Screen>
  );
}
