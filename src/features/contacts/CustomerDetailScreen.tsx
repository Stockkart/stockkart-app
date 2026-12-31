/**
 * One customer: what they owe (their credit account, when the plan has credit), phone, type,
 * GSTIN, address, DL and PAN, with "Sell to this customer" (puts them on the open bill and goes to
 * Sell), Call, Edit, their credit entries, and "Return items from this customer" (the phone's
 * Return to customer screen, searching this customer's bills). The top bar says "Customer"; the
 * name heads the first card.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { useBill, useShop } from '../../app/services';
import {
  AppText,
  Card,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SecondaryButton,
  Skeleton,
  SkeletonBlock,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useFocusReload } from '../../lib/useFocusReload';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { balanceView } from '../credit/creditView';
import { canSellOnPhone } from '../featureMap';
import { billCustomerOf } from '../sell/billController';
import { addressLine, partyTypeLabel } from './contactsView';
import { InfoRows } from './InfoRows';
import { useCreditAccounts } from './useCreditAccounts';

export function CustomerDetailScreen() {
  const shop = useShop();
  const { bill, state: billState } = useBill();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'CustomerDetail'>>();
  const { tokens } = useTheme();
  const { customer } = route.params;
  const credit = useCreditAccounts();
  useFocusReload(credit.reload);
  const account =
    credit.accounts?.find((a) => a.partyType === 'CUSTOMER' && a.partyId === customer.customerId) ??
    null;
  const balance = balanceView(account?.currentBalance ?? 0);
  const [selling, setSelling] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const failureText = failure ? errorText(failure) : null;
  const name = customer.name ?? t('common.unnamed');

  async function sell() {
    if (selling) return;
    setSelling(true);
    setFailure(null);
    try {
      if (billState.paid) bill.startNew();
      await bill.setCustomer(billCustomerOf(customer));
      navigation.navigate('Main', { screen: 'Sell' });
    } catch (error) {
      setFailure(error);
    } finally {
      setSelling(false);
    }
  }

  return (
    <Screen
      title={t('customers.detailTitle')}
      onBack={() => navigation.goBack()}
      backTestID="customer-detail-back"
      action={
        customer.isGeneral
          ? undefined
          : {
              icon: 'edit',
              label: t('contacts.edit'),
              onPress: () => navigation.navigate('CustomerForm', { customer }),
              testID: 'customer-detail-edit',
            }
      }
      scroll
      testID="customer-detail"
      footer={
        canSellOnPhone(shop.verticalId) ? (
          <PrimaryButton
            label={t('customers.sell')}
            icon="sell"
            onPress={() => void sell()}
            loading={selling}
            testID="customer-detail-sell"
          />
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="customer-detail-error"
          />
        ) : null}
        <Card testID="customer-detail-balance">
          <AppText variant="heading" testID="customer-detail-name">
            {name}
          </AppText>
          {!credit.allowed ? null : credit.settled ? (
            <>
              <AppText
                variant="secondary"
                color="textSecondary"
                style={{ marginTop: tokens.space.sm }}
              >
                {balance.headline}
              </AppText>
              {balance.tone === 'settled' ? null : (
                <AppText
                  variant="display"
                  color={balance.tone === 'owes' ? 'danger' : 'textPrimary'}
                  testID="customer-detail-balance-amount"
                >
                  {balance.amount}
                </AppText>
              )}
            </>
          ) : (
            <View style={{ marginTop: tokens.space.sm }}>
              <Skeleton testID="customer-detail-balance-loading">
                <SkeletonBlock width="60%" height={40} />
              </Skeleton>
            </View>
          )}
        </Card>
        {customer.phone ? (
          <SecondaryButton
            label={t('credit.call', { phone: customer.phone })}
            icon="phone"
            onPress={() => void Linking.openURL(`tel:${customer.phone}`)}
            testID="customer-detail-call"
          />
        ) : null}
        <InfoRows
          rows={[
            { label: t('customer.phone'), value: customer.phone },
            { label: t('contacts.email'), value: customer.email },
            { label: t('customers.type'), value: partyTypeLabel(customer.partyType) },
            { label: t('contacts.gstin'), value: customer.gstin },
            {
              label: t('contacts.address'),
              value: addressLine(customer.postalAddress, customer.address),
            },
            { label: t('contacts.dl'), value: customer.dlNo },
            { label: t('contacts.pan'), value: customer.pan ?? customer.panNo },
          ]}
          testID="customer-detail-info"
        />
        <ListCard>
          {account ? (
            <ListRow
              icon="credit"
              label={t('customers.seeCredit')}
              onPress={() => navigation.navigate('CreditDetail', { account })}
              testID="customer-detail-credit"
            />
          ) : null}
          <ListRow
            icon="returns"
            label={t('customers.returnItems')}
            line={t('customers.returnItemsLine')}
            onPress={() =>
              navigation.navigate('ReturnToCustomer', {
                search: customer.phone || customer.name || undefined,
              })
            }
            last
            testID="customer-detail-return"
          />
        </ListCard>
      </View>
    </Screen>
  );
}
