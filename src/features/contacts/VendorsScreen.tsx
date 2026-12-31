/**
 * Vendors (the web's Vendors page, plus what the shop owes each one from the Credit page): the
 * shop's vendors a page at a time, searched by name, company, email or phone (`GET /vendors?q=`,
 * regex characters taken out). With credit in the plan, "You owe" lists the vendors the shop owes
 * (`GET /credit/accounts`, VENDOR rows above zero), the biggest first, and each row shows the
 * amount. Tap a vendor for the detail and Pay vendor; "New vendor" opens the form.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import type { VendorFull } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  Chip,
  ChoiceChips,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import { usePagedList } from '../../lib/usePagedList';
import { plainSearchText } from '../../api/shopClient';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { BALANCE_EPS } from '../credit/creditView';
import { accountsByParty, owedVendors } from './contactsView';
import { useCreditAccounts } from './useCreditAccounts';

export const VENDOR_PAGE = 30;

type VendorView = 'all' | 'owe';

interface Row {
  vendorId: string;
  name: string;
  line?: string;
  owed: number;
}

/** Vendors the shop owes whose name or phone has `query` in it (the "You owe" chip). */
export function owedRows(accounts: Parameters<typeof owedVendors>[0], query: string): Row[] {
  const q = plainSearchText(query).toLowerCase();
  return owedVendors(accounts)
    .filter(
      (a) => !q || a.partyDisplayName.toLowerCase().includes(q) || (a.partyPhone ?? '').includes(q),
    )
    .map((a) => ({
      vendorId: a.partyId,
      name: a.partyDisplayName,
      line: a.partyPhone ?? undefined,
      owed: a.currentBalance,
    }));
}

export function VendorsScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<VendorView>('all');
  const list = usePagedList<VendorFull>(
    async (q, page) => {
      const answer = await client.vendorList(q, page, VENDOR_PAGE);
      return {
        rows: answer?.data ?? [],
        more: page + 1 < (Number(answer?.totalPages) || 0),
      };
    },
    query,
    (v) => v.vendorId,
    [client, shop.shopId],
  );
  const credit = useCreditAccounts();
  const byVendor = accountsByParty(credit.accounts, 'VENDOR');
  const reloadAll = () => {
    list.reload();
    credit.reload();
  };
  useFocusReload(reloadAll);

  const owe = view === 'owe' && credit.allowed;
  const rows: Row[] = owe
    ? owedRows(credit.accounts, query)
    : list.rows.map((v) => ({
        vendorId: v.vendorId,
        name: v.name,
        line: [v.companyName, v.contactPhone].filter(Boolean).join(' · ') || undefined,
        owed: byVendor.get(v.vendorId)?.currentBalance ?? 0,
      }));
  const loading = owe ? !credit.settled : list.status === 'loading';
  const failure = !owe && list.status === 'failed' ? errorText(list.error) : null;
  const views: readonly Choice<VendorView>[] = [
    { value: 'all', label: t('vendors.all') },
    { value: 'owe', label: t('vendors.youOwe') },
  ];

  return (
    <Screen
      title={t('vendors.title')}
      onBack={() => navigation.goBack()}
      backTestID="vendors-back"
      testID="vendors"
      footer={
        <PrimaryButton
          label={t('vendors.new')}
          icon="plus"
          onPress={() => navigation.navigate('VendorForm', undefined)}
          testID="vendors-new"
        />
      }
    >
      <FlatList
        data={loading ? [] : rows}
        keyExtractor={(r) => r.vendorId}
        refreshControl={
          <RefreshControl
            refreshing={list.refreshing}
            onRefresh={reloadAll}
            colors={[tokens.color.brand]}
          />
        }
        onEndReached={owe ? undefined : list.loadMore}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <View style={{ height: tokens.space.sm }} />}
        ListHeaderComponent={
          <View style={{ gap: tokens.space.md, marginBottom: tokens.space.md }}>
            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder={t('vendor.searchPlaceholder')}
              label={t('vendor.searchLabel')}
              clearLabel={t('common.clear')}
              testID="vendors-search"
            />
            {credit.allowed ? (
              <ChoiceChips
                choices={views}
                value={view}
                onChange={setView}
                label={t('vendors.title')}
                testID="vendors-view"
              />
            ) : null}
            {failure ? (
              <Notice
                tone="danger"
                title={failure.title}
                line={failure.line}
                action={
                  failure.retry
                    ? { label: t('common.retry'), icon: 'refresh', onPress: list.reload }
                    : undefined
                }
                testID="vendors-error"
              />
            ) : null}
            {loading ? <SkeletonList rows={5} testID="vendors-loading" /> : null}
          </View>
        }
        ListEmptyComponent={
          !loading && !failure ? (
            <EmptyState
              sentence={
                owe
                  ? t('vendors.noneOwed')
                  : query.trim()
                  ? t('vendors.noneFound')
                  : t('vendors.none')
              }
              testID="vendors-none"
            />
          ) : null
        }
        ListFooterComponent={
          !owe && list.loadingMore ? <SkeletonList rows={2} testID="vendors-more" /> : null
        }
        renderItem={({ item }) => (
          <ListCard>
            <ListRow
              icon="vendor"
              label={item.name}
              line={item.line}
              trailing={
                credit.allowed && item.owed >= BALANCE_EPS ? (
                  <Chip
                    label={t('vendors.oweAmount', { amount: rupees(item.owed) })}
                    tone="warning"
                    testID={`vendor-${item.vendorId}-owed`}
                  />
                ) : undefined
              }
              onPress={() =>
                navigation.navigate('VendorDetail', { vendorId: item.vendorId, name: item.name })
              }
              last
              testID={`vendors-row-${item.vendorId}`}
            />
          </ListCard>
        )}
        testID="vendors-list"
      />
    </Screen>
  );
}
