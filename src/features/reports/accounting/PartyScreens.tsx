/**
 * Customer accounts and Vendor accounts in the books (the web's Accounting → Customers / Vendors,
 * `PartiesPage` and `PartyStatementPage`): each party's balance from the ledger, then one
 * party's statement, oldest first, each row opening its journal entry. Read-only; the balances
 * and the running balance are the server's.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';

import type { PartyStatement, PartyStatementRow, PartyType } from '../../../api/reportsContracts';
import { useServices, useShop } from '../../../app/services';
import { AppText, EmptyState, Screen, SearchField } from '../../../components';
import { t } from '../../../i18n';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../../navigation/routes';
import { MoreButton } from '../MoneyReportScreen';
import { FigureCard, ItemList, ReportProblem, ReportScroll, ReportSkeleton } from '../ReportParts';
import { usePaged } from '../usePaged';
import {
  partiesFigures,
  partyItem,
  partyName,
  partyRows,
  PARTY_TITLE,
  statementFigures,
  statementRowItem,
} from './statementsView';

export function CustomerAccountsScreen() {
  return <PartiesScreen type="CUSTOMER" />;
}

export function VendorAccountsScreen() {
  return <PartiesScreen type="VENDOR" />;
}

function PartiesScreen({ type }: { type: PartyType }) {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const [search, setSearch] = useState('');
  const { state, refreshing, reload } = useLoad(
    () => client.parties(type),
    [client, shop.shopId, type],
  );
  const data = state.data;
  const rows = data ? partyRows(data, search) : [];

  return (
    <Screen
      title={t(PARTY_TITLE[type])}
      onBack={() => navigation.goBack()}
      backTestID="parties-back"
      testID="parties"
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="parties-error" />
        ) : state.status === 'loading' && !data ? (
          <ReportSkeleton testID="parties-loading" />
        ) : data ? (
          <>
            <FigureCard
              figures={partiesFigures(data)}
              note={t('books.partiesNote')}
              testID="parties-figures"
            />
            <SearchField
              value={search}
              onChangeText={setSearch}
              placeholder={t(type === 'CUSTOMER' ? 'books.findCustomer' : 'books.findVendor')}
              label={t('common.search')}
              clearLabel={t('common.clear')}
              testID="parties-search"
            />
            {rows.length === 0 ? (
              <EmptyState sentence={t('books.noParties')} testID="parties-none" />
            ) : (
              <ItemList
                entries={rows.map((row) => ({
                  item: partyItem(row),
                  onPress: () =>
                    navigation.navigate('PartyStatement', {
                      type,
                      partyRefId: row.partyRefId,
                      name: partyName(row),
                    }),
                  testID: `parties-row-${row.partyRefId}`,
                }))}
                testID="parties-rows"
              />
            )}
          </>
        ) : null}
      </ReportScroll>
    </Screen>
  );
}

const statementRows = (page: PartyStatement) => page.entries ?? [];
const statementTotal = (page: PartyStatement) => page.totalItems ?? 0;

export function PartyStatementScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'PartyStatement'>>();
  const { type, partyRefId, name } = route.params;
  const { client } = useServices();
  const shop = useShop();
  const paged = usePaged<PartyStatement, PartyStatementRow>(
    (page) => client.partyStatement(type, partyRefId, page),
    statementRows,
    statementTotal,
    [client, shop.shopId, type, partyRefId],
  );
  const first = paged.state.data;

  return (
    <Screen
      title={t('books.statement')}
      onBack={() => navigation.goBack()}
      backTestID="statement-back"
      testID="statement"
    >
      <ReportScroll refreshing={paged.refreshing} onRefresh={paged.reload}>
        <AppText variant="heading" accessibilityRole="header" testID="statement-name">
          {first?.partyDisplayName?.trim() || name}
        </AppText>
        {paged.state.status === 'failed' ? (
          <ReportProblem
            error={paged.state.error}
            onRetry={paged.reload}
            testID="statement-error"
          />
        ) : paged.state.status === 'loading' && !first ? (
          <ReportSkeleton testID="statement-loading" />
        ) : first ? (
          <>
            <FigureCard
              figures={statementFigures(first)}
              note={t('books.oldestFirstParty')}
              testID="statement-figures"
            />
            {paged.rows.length === 0 ? (
              <EmptyState sentence={t('books.noStatement')} testID="statement-none" />
            ) : (
              <ItemList
                entries={paged.rows.map((row) => ({
                  item: statementRowItem(type, row),
                  onPress: () => navigation.navigate('JournalEntry', { id: row.journalEntryId }),
                  testID: `statement-row-${row.id}`,
                }))}
                testID="statement-rows"
              />
            )}
            <MoreButton paged={paged} testID="statement-more" />
          </>
        ) : null}
      </ReportScroll>
    </Screen>
  );
}
