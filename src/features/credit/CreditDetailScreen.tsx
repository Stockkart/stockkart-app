/**
 * One customer's credit: what they owe now and their latest entries (credit bills, payments,
 * returns), newest first, with "Record payment".
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Linking, View } from 'react-native';

import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { canAdjustCredit } from './creditAdjust';
import { balanceView, entryView } from './creditView';

export function CreditDetailScreen() {
  const { client } = useServices();
  const shop = useShop();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'CreditDetail'>>();
  const { tokens } = useTheme();
  const { account } = route.params;
  const accounts = useLoad(() => client.creditAccounts(), [client]);
  const entries = useLoad(() => client.creditEntries(account.id), [client, account.id]);
  useFocusReload(() => {
    accounts.reload();
    entries.reload();
  });
  const fresh = accounts.state.data?.find((a) => a.id === account.id) ?? account;
  const balance = balanceView(fresh.currentBalance);
  const failure = entries.state.status === 'failed' ? errorText(entries.state.error) : null;
  const list = entries.state.data?.entries ?? [];

  return (
    <Screen
      title={t('credit.detailTitle')}
      onBack={() => navigation.goBack()}
      backTestID="credit-detail-back"
      scroll
      testID="credit-detail"
      footer={
        balance.tone === 'owes' ? (
          <PrimaryButton
            label={t('credit.recordPayment')}
            icon="payment"
            onPress={() => navigation.navigate('RecordPayment', { account: fresh })}
            testID="credit-detail-record"
          />
        ) : (
          <SecondaryButton
            label={t('credit.takeAdvance')}
            icon="payment"
            onPress={() => navigation.navigate('RecordPayment', { account: fresh })}
            testID="credit-detail-record"
          />
        )
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <Card testID="credit-detail-balance">
          <AppText variant="heading" testID="credit-detail-name">
            {fresh.partyDisplayName}
          </AppText>
          <AppText variant="secondary" color="textSecondary" style={{ marginTop: tokens.space.sm }}>
            {balance.headline}
          </AppText>
          {balance.tone === 'settled' ? null : (
            <AppText variant="display" color={balance.tone === 'owes' ? 'danger' : 'textPrimary'}>
              {balance.amount}
            </AppText>
          )}
          {fresh.partyPhone ? (
            <SecondaryButton
              label={t('credit.call', { phone: fresh.partyPhone })}
              icon="phone"
              onPress={() => void Linking.openURL(`tel:${fresh.partyPhone}`)}
              style={{ marginTop: tokens.space.md }}
              testID="credit-detail-call"
            />
          ) : null}
        </Card>
        <AppText variant="heading" accessibilityRole="header">
          {t('credit.history')}
        </AppText>
        {failure ? (
          <Notice tone="danger" title={failure.title} testID="credit-detail-error" />
        ) : null}
        {entries.state.status === 'loading' && list.length === 0 ? (
          <SkeletonList rows={4} testID="credit-detail-loading" />
        ) : list.length === 0 && entries.state.status === 'ready' ? (
          <EmptyState sentence={t('credit.noEntries')} testID="credit-detail-none" />
        ) : list.length > 0 ? (
          <ListCard testID="credit-detail-entries">
            {list.map((entry, i) => {
              const row = entryView(entry);
              return (
                <ListRow
                  key={entry.id}
                  label={row.title}
                  line={row.line}
                  amount={row.amount}
                  amountTone={row.tone === 'paid' ? 'success' : 'default'}
                  last={i === list.length - 1}
                  testID={`credit-detail-entry-${i}`}
                />
              );
            })}
          </ListCard>
        ) : null}
        {canAdjustCredit(shop.role) ? (
          <ListCard testID="credit-detail-adjust">
            <ListRow
              icon="plus"
              label={t('adjust.chargeTitle')}
              line={t('adjust.chargeCustomerRow')}
              onPress={() =>
                navigation.navigate('CreditAdjust', { account: fresh, kind: 'charge' })
              }
              last={balance.tone !== 'owes'}
              testID="credit-detail-charge"
            />
            {balance.tone === 'owes' ? (
              <ListRow
                icon="minus"
                label={t('adjust.writeOffTitle')}
                line={t('adjust.writeOffCustomerRow')}
                onPress={() =>
                  navigation.navigate('CreditAdjust', { account: fresh, kind: 'writeOff' })
                }
                last
                testID="credit-detail-write-off"
              />
            ) : null}
          </ListCard>
        ) : null}
      </View>
    </Screen>
  );
}
