/**
 * One customer's credit: what they owe now and their latest entries (credit bills, payments,
 * returns), newest first, with "Record payment".
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Linking, View } from 'react-native';

import { useServices } from '../../app/services';
import {
  AppText,
  Card,
  EmptyState,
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
import { balanceView, entryView } from './creditView';

export function CreditDetailScreen() {
  const { client } = useServices();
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
      title={fresh.partyDisplayName}
      onBack={() => navigation.goBack()}
      backTestID="credit-detail-back"
      scroll
      testID="credit-detail"
      footer={
        <PrimaryButton
          label={t('credit.recordPayment')}
          icon="payment"
          onPress={() => navigation.navigate('RecordPayment', { account: fresh })}
          testID="credit-detail-record"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <Card testID="credit-detail-balance">
          <AppText variant="secondary" color="textSecondary">
            {balance.headline}
          </AppText>
          <AppText variant="display" color={balance.tone === 'owes' ? 'danger' : 'textPrimary'}>
            {balance.amount}
          </AppText>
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
          <Card flush testID="credit-detail-entries">
            {list.map((entry, i) => {
              const row = entryView(entry);
              return (
                <View
                  key={entry.id}
                  style={{
                    flexDirection: 'row',
                    gap: tokens.space.md,
                    padding: tokens.space.md,
                    borderBottomWidth: i === list.length - 1 ? 0 : 1,
                    borderBottomColor: tokens.color.borderDefault,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <AppText>{row.title}</AppText>
                    <AppText variant="secondary" color="textSecondary">
                      {row.line}
                    </AppText>
                  </View>
                  <AppText color={row.tone === 'paid' ? 'success' : 'textPrimary'}>
                    {row.amount}
                  </AppText>
                </View>
              );
            })}
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}
