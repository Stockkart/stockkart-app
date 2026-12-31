/**
 * Credit: the customers who owe the shop money (`GET /credit/accounts`), the biggest first, with
 * the total owed on top. Tap a customer to see their entries and record a payment. Vendors are
 * paid from More → Vendors; write-offs stay on the computer. A shop whose plan has no credit sees
 * the server's reason.
 */
import { useNavigation } from '@react-navigation/native';
import { FlatList, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  SCREEN_PADDING,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { balanceView, customerAccounts, totalOwed } from './creditView';

export function CreditScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const { state, refreshing, reload } = useLoad(
    () => client.creditAccounts(),
    [client, shop.shopId],
  );
  const accounts = state.data ? customerAccounts(state.data) : [];
  const failure = state.status === 'failed' ? errorText(state.error) : null;

  // Coming back from a recorded payment shows the new balances.
  useFocusReload(reload);

  return (
    <View style={{ flex: 1, backgroundColor: tokens.color.bgCanvas }} testID="credit">
      <FlatList
        data={accounts}
        keyExtractor={(a) => a.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={reload}
            colors={[tokens.color.brand]}
          />
        }
        contentContainerStyle={{
          paddingTop: insets.top + SCREEN_PADDING,
          paddingHorizontal: SCREEN_PADDING,
          paddingBottom: SCREEN_PADDING,
        }}
        ItemSeparatorComponent={() => <View style={{ height: tokens.space.sm }} />}
        ListHeaderComponent={
          <View style={{ gap: tokens.space.md, marginBottom: tokens.space.md }}>
            <AppText variant="title" accessibilityRole="header">
              {t('credit.title')}
            </AppText>
            {failure ? (
              <Notice
                tone={failure.line ? 'warning' : 'danger'}
                title={failure.title}
                line={failure.line}
                action={
                  failure.retry
                    ? { label: t('common.retry'), icon: 'refresh', onPress: reload }
                    : undefined
                }
                testID="credit-error"
              />
            ) : null}
            {state.data ? (
              <Card testID="credit-total">
                <AppText variant="secondary" color="textSecondary">
                  {t('credit.totalOwed')}
                </AppText>
                <AppText variant="display" testID="credit-total-value">
                  {rupees(totalOwed(state.data))}
                </AppText>
              </Card>
            ) : state.status === 'loading' ? (
              <SkeletonList rows={4} testID="credit-loading" />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          state.status === 'ready' ? (
            <EmptyState sentence={t('credit.none')} testID="credit-none" />
          ) : null
        }
        renderItem={({ item }) => {
          const balance = balanceView(item.currentBalance);
          return (
            <ListCard>
              <ListRow
                icon="person"
                label={item.partyDisplayName}
                line={balance.headline}
                trailing={
                  <AppText
                    color={
                      balance.tone === 'owes'
                        ? 'danger'
                        : balance.tone === 'ahead'
                        ? 'success'
                        : 'textSecondary'
                    }
                  >
                    {balance.amount}
                  </AppText>
                }
                onPress={() => navigation.navigate('CreditDetail', { account: item })}
                last
                testID={`credit-row-${item.id}`}
              />
            </ListCard>
          );
        }}
        testID="credit-list"
      />
    </View>
  );
}
