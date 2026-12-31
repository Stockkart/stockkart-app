/**
 * Credit: the customers who owe the shop money (`GET /credit/accounts`), the biggest first, with
 * the total owed on top. Customers who paid ahead come next under their own heading, and settled
 * ones (nothing either way) stay folded away under "Settled", never under "owe you". Tap a
 * customer to see their entries and record a payment. Vendors are paid from More → Vendors;
 * write-offs stay on the computer. A shop whose plan has no credit sees the server's reason.
 */
import { useNavigation } from '@react-navigation/native';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CreditAccount } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  Collapsible,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  SCREEN_PADDING,
  SkeletonList,
  talkbackLabel,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { balanceView, creditGroups, totalOwed } from './creditView';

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
  const groups = creditGroups(state.data ?? []);
  const failure = state.status === 'failed' ? errorText(state.error) : null;
  const none = groups.owing.length + groups.ahead.length + groups.settled.length === 0;

  // Coming back from a recorded payment shows the new balances.
  useFocusReload(reload);

  function rows(accounts: readonly CreditAccount[]) {
    return (
      <ListCard>
        {accounts.map((item, i) => {
          const balance = balanceView(item.currentBalance);
          return (
            <ListRow
              key={item.id}
              icon="person"
              label={item.partyDisplayName}
              line={item.partyPhone ?? undefined}
              amount={balance.tone === 'settled' ? undefined : balance.amount}
              amountTone={balance.tone === 'owes' ? 'danger' : 'success'}
              accessibilityLabel={talkbackLabel(
                item.partyDisplayName,
                balance.headline,
                balance.tone === 'settled' ? undefined : balance.amount,
              )}
              onPress={() => navigation.navigate('CreditDetail', { account: item })}
              last={i === accounts.length - 1}
              testID={`credit-row-${item.id}`}
            />
          );
        })}
      </ListCard>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: tokens.color.bgCanvas }} testID="credit">
      <ScrollView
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
          gap: tokens.space.md,
        }}
        testID="credit-list"
      >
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
            {groups.owing.length > 0 ? (
              <AppText variant="secondary" color="textSecondary" testID="credit-total-count">
                {tn('credit.owingCount', groups.owing.length)}
              </AppText>
            ) : null}
          </Card>
        ) : state.status === 'loading' ? (
          <SkeletonList rows={4} testID="credit-loading" />
        ) : null}
        {state.status === 'ready' && none ? (
          <EmptyState icon="credit" sentence={t('credit.none')} testID="credit-none" />
        ) : null}
        {groups.owing.length > 0 ? (
          <View testID="credit-owing">{rows(groups.owing)}</View>
        ) : state.data && !none ? (
          <AppText color="textSecondary" testID="credit-nobody-owes">
            {t('credit.nobodyOwes')}
          </AppText>
        ) : null}
        {groups.ahead.length > 0 ? (
          <View style={{ gap: tokens.space.sm }} testID="credit-ahead">
            <AppText variant="heading" accessibilityRole="header">
              {t('credit.paidAhead')}
            </AppText>
            {rows(groups.ahead)}
          </View>
        ) : null}
        {groups.settled.length > 0 ? (
          <Collapsible
            title={t('credit.settled')}
            summary={tn('credit.settledCount', groups.settled.length)}
            defaultOpen={false}
            testID="credit-settled"
          >
            {rows(groups.settled)}
          </Collapsible>
        ) : null}
      </ScrollView>
    </View>
  );
}
