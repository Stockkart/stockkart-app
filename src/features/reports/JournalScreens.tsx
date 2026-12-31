/**
 * Entries (the web's Journal) and one entry's detail.
 *
 * The list has a chip per source (the web's Source filter). A user who may write to the books
 * gets "New entry" at the bottom.
 * The server ignores dates when a source is set, so the period chips show under All only. Dates
 * are widened a day each side before sending: the server's date filter leaves both end days out
 * (`accountingQueryDays`).
 *
 * The detail shows each line (account, party, Dr / Cr, memo) with the server's totals, and links
 * to the entry it reverses or that reversed it. A posted entry can be reversed (the server posts
 * the opposite entry on the same date): the phone asks first, says that the bill, payment or
 * stock behind the entry does not change, sends one request and opens the reversal.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import type { JournalEntriesPage, JournalEntry } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  ChoiceChips,
  Chip,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  TextButton,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';
import { accountingQueryDays, type Period } from '../../lib/reportPeriod';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { shortDate } from '../products/productView';
import { useBooksWrite } from './accounting/useBooksWrite';
import {
  JOURNAL_FILTERS,
  journalItem,
  lineAmount,
  sourceLabel,
  type JournalFilter,
} from './booksView';
import { MoreButton } from './MoneyReportScreen';
import {
  defaultPeriod,
  FigureCard,
  ItemList,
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
  const canWrite = useBooksWrite();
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
  useFocusReload(paged.reload);

  return (
    <Screen
      title={t('books.entries')}
      onBack={() => navigation.goBack()}
      backTestID="journal-back"
      testID="journal"
      footer={
        canWrite ? (
          <PrimaryButton
            label={t('journal.new')}
            icon="plus"
            onPress={() => navigation.navigate('JournalNew')}
            testID="journal-new-entry"
          />
        ) : undefined
      }
    >
      <ReportScroll refreshing={paged.refreshing} onRefresh={paged.reload}>
        <ChoiceChips
          choices={chips}
          value={filter}
          onChange={setFilter}
          label={t('books.entries')}
          layout="scroll"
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
            <ItemList
              entries={paged.rows.map((entry) => ({
                item: journalItem(entry),
                onPress: () => navigation.navigate('JournalEntry', { id: entry.id }),
                testID: `journal-entry-${entry.id}`,
              }))}
              testID="journal-entries"
            />
            <MoreButton paged={paged} testID="journal-more" />
          </>
        )}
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
  const canWrite = useBooksWrite();
  const { state, refreshing, reload } = useLoad(() => client.accountingJournal(id), [client, id]);
  const entry = state.data;
  const [reversing, setReversing] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const inFlight = useRef(false);
  useFocusReload(reload);

  async function reverse() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const reversal = await client.reverseJournal(id, reason);
      setReversing(false);
      navigation.replace('JournalEntry', { id: reversal.id });
    } catch (error) {
      setProblem(errorText(error).title);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <Screen
      title={t('books.entry')}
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
                  {dotJoin(
                    sourceLabel(entry.sourceType),
                    nb(shortDate(entry.txnDate)),
                    entry.entryNo,
                  )}
                </AppText>
                {entry.status === 'REVERSED' ? (
                  <Chip label={t('books.reversed')} tone="warning" testID="journal-entry-status" />
                ) : null}
              </View>
            </Card>
            <ItemList
              entries={entry.lines.map((line) => ({
                item: {
                  key: String(line.lineIndex),
                  title: line.accountName,
                  line: dotJoin(line.partyDisplayName, line.memo),
                  value: lineAmount(line),
                },
                onPress: () =>
                  navigation.navigate('AccountLedger', {
                    accountId: line.accountId,
                    name: line.accountName,
                    code: line.accountCode,
                  }),
                testID: `journal-line-${line.lineIndex}`,
              }))}
              testID="journal-lines"
            />
            <FigureCard
              figures={[
                { key: 'dr', label: t('books.totalDr'), value: rupees(entry.totalDebit) },
                { key: 'cr', label: t('books.totalCr'), value: rupees(entry.totalCredit) },
              ]}
              note={t('books.drCrLegend')}
              testID="journal-entry-totals"
            />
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
        {entry && entry.status === 'POSTED' && canWrite ? (
          <TextButton
            label={t('journal.reverse')}
            onPress={() => {
              setReason('');
              setProblem(null);
              setReversing(true);
            }}
            testID="journal-entry-reverse"
          />
        ) : null}
      </ReportScroll>
      <BottomSheet
        visible={reversing}
        title={t('journal.reverseQuestion')}
        closeLabel={t('common.cancel')}
        onClose={() => setReversing(false)}
        testID="journal-reverse-sheet"
      >
        <View style={{ gap: tokens.space.md }}>
          <AppText color="textSecondary">
            {entry && entry.sourceType !== 'MANUAL' && entry.sourceType !== 'OPENING_BALANCE'
              ? t('journal.reverseFromBill', { source: sourceLabel(entry.sourceType) })
              : t('journal.reverseLine')}
          </AppText>
          <FormField
            label={t('journal.reverseReason')}
            value={reason}
            onChangeText={setReason}
            maxLength={280}
            testID="journal-reverse-reason"
          />
          {problem ? (
            <Notice tone="warning" title={problem} testID="journal-reverse-problem" />
          ) : null}
          <PrimaryButton
            label={t('journal.reverseConfirm')}
            onPress={() => void reverse()}
            loading={busy}
            testID="journal-reverse-confirm"
          />
        </View>
      </BottomSheet>
    </Screen>
  );
}
