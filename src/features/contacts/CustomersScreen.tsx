/**
 * Customers (the web's Customers page): the shop's saved customers, newest first, searched by name,
 * phone, email, GSTIN, PAN or DL (`GET /customers?q=`, regex characters taken out), a page at a
 * time. A customer who owes the shop shows the amount (from `GET /credit/accounts`; hidden when the
 * plan has no credit). Tap a customer for the detail; "New customer" opens the form.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import type { CustomerFull } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  Chip,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import { usePagedList } from '../../lib/usePagedList';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { BALANCE_EPS } from '../credit/creditView';
import { accountsByParty, partyTypeLabel } from './contactsView';
import { useCreditAccounts } from './useCreditAccounts';

export const CUSTOMER_PAGE = 30;

export function CustomersScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const [query, setQuery] = useState('');
  const list = usePagedList<CustomerFull>(
    async (q, page) => {
      const answer = await client.customerList(q, page, CUSTOMER_PAGE);
      return {
        rows: (answer?.data ?? []).filter((c) => !c.isGeneral),
        more: page + 1 < (Number(answer?.totalPages) || 0),
      };
    },
    query,
    (c) => c.customerId,
    [client, shop.shopId],
  );
  const credit = useCreditAccounts();
  const owed = accountsByParty(credit.accounts, 'CUSTOMER');
  useFocusReload(() => {
    list.reload();
    credit.reload();
  });
  const failure = list.status === 'failed' ? errorText(list.error) : null;

  return (
    <Screen
      title={t('customers.title')}
      onBack={() => navigation.goBack()}
      backTestID="customers-back"
      testID="customers"
      footer={
        <PrimaryButton
          label={t('customers.new')}
          icon="plus"
          onPress={() => navigation.navigate('CustomerForm', undefined)}
          testID="customers-new"
        />
      }
    >
      <FlatList
        data={list.status === 'loading' ? [] : list.rows}
        keyExtractor={(c) => c.customerId}
        refreshControl={
          <RefreshControl
            refreshing={list.refreshing}
            onRefresh={() => {
              list.reload();
              credit.reload();
            }}
            colors={[tokens.color.brand]}
          />
        }
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <View style={{ height: tokens.space.sm }} />}
        ListHeaderComponent={
          <View style={{ gap: tokens.space.md, marginBottom: tokens.space.md }}>
            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder={t('customers.searchPlaceholder')}
              label={t('customers.searchLabel')}
              clearLabel={t('common.clear')}
              testID="customers-search"
            />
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
                testID="customers-error"
              />
            ) : null}
            {list.status === 'loading' ? (
              <SkeletonList rows={5} testID="customers-loading" />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          list.status === 'ready' ? (
            <EmptyState
              sentence={query.trim() ? t('customer.noneFound') : t('customers.none')}
              testID="customers-none"
            />
          ) : null
        }
        ListFooterComponent={
          list.loadingMore ? <SkeletonList rows={2} testID="customers-more" /> : null
        }
        renderItem={({ item }) => {
          const account = owed.get(item.customerId);
          const owes = account && account.currentBalance >= BALANCE_EPS;
          const line = [
            item.phone,
            item.partyType && item.partyType !== 'CONSUMER' ? partyTypeLabel(item.partyType) : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <ListCard>
              <ListRow
                icon="person"
                label={item.name ?? t('common.unnamed')}
                line={line || undefined}
                trailing={
                  owes ? (
                    <Chip
                      label={t('customers.owes', { amount: rupees(account.currentBalance) })}
                      tone="danger"
                      testID={`customer-${item.customerId}-owes`}
                    />
                  ) : undefined
                }
                onPress={() => navigation.navigate('CustomerDetail', { customer: item })}
                last
                testID={`customers-row-${item.customerId}`}
              />
            </ListCard>
          );
        }}
        testID="customers-list"
      />
    </Screen>
  );
}
