/**
 * One vendor (`GET /vendors/{id}`): with credit in the plan, what the shop owes them and the
 * latest entries in vendor words ("You paid them", "You owe more"), and Pay vendor (the record
 * payment screen in vendor words, `POST /credit/settlement` with `partyType: VENDOR`; paying more
 * than is owed is allowed, as on the web, and the screen says the extra stays with the vendor).
 * Also Call, Edit, "Add stock from this vendor", "Return items to this vendor" (the phone's
 * Return to vendor screen) and "See all in Vendor money" (the phone's report). The top bar says
 * "Vendor"; the name heads the first card.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Linking, View } from 'react-native';

import { useServices, useShop } from '../../app/services';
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
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { todayIst } from '../../lib/today';
import { useFocusReload } from '../../lib/useFocusReload';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { canAdjustCredit } from '../credit/creditAdjust';
import { emptyDraft } from '../stock/stockDraft';
import { useStockDraft } from '../stock/StockDraftContext';
import { addressLine, vendorBalanceView, vendorEntryView, vendorPayAccount } from './contactsView';
import { InfoRows } from './InfoRows';
import { useCreditAccounts } from './useCreditAccounts';

const RECENT = 10;

export function VendorDetailScreen() {
  const shop = useShop();
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'VendorDetail'>>();
  const { drafts, state: draftState } = useStockDraft();
  const { tokens } = useTheme();
  const { vendorId } = route.params;
  const loaded = useLoad(() => client.vendorFull(vendorId), [client, vendorId]);
  const credit = useCreditAccounts();
  const account =
    credit.accounts?.find((a) => a.partyType === 'VENDOR' && a.partyId === vendorId) ?? null;
  const entries = useLoad(
    () =>
      account
        ? client.creditEntries(account.id, 0, RECENT)
        : Promise.resolve({ entries: [], page: 0, size: RECENT, totalItems: 0, totalPages: 0 }),
    [client, account?.id],
  );
  useFocusReload(() => {
    loaded.reload();
    credit.reload();
    entries.reload();
  });
  const vendor = loaded.state.data;
  const name = vendor?.name ?? route.params.name ?? t('vendor.title');
  const balance = vendorBalanceView(account?.currentBalance ?? 0);
  const failure = loaded.state.status === 'failed' ? errorText(loaded.state.error) : null;
  const list = entries.state.data?.entries ?? [];

  function addStock() {
    if (!vendor || draftState.restoring) return;
    if (draftState.draft) drafts.update((d) => ({ ...d, vendor, confirmConflict: false }));
    else drafts.start({ ...emptyDraft('bill', todayIst()), vendor });
    navigation.navigate('StockEntry');
  }

  return (
    <Screen
      title={t('vendors.detailTitle')}
      onBack={() => navigation.goBack()}
      backTestID="vendor-detail-back"
      action={
        vendor
          ? {
              icon: 'edit',
              label: t('contacts.edit'),
              onPress: () => navigation.navigate('VendorForm', { vendor }),
              testID: 'vendor-detail-edit',
            }
          : undefined
      }
      scroll
      testID="vendor-detail"
      footer={
        vendor && credit.allowed && credit.settled ? (
          <PrimaryButton
            label={t('vendors.pay')}
            icon="payment"
            onPress={() =>
              navigation.navigate('RecordPayment', { account: vendorPayAccount(vendor, account) })
            }
            testID="vendor-detail-pay"
          />
        ) : undefined
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failure ? (
          <Notice
            tone="danger"
            title={failure.title}
            line={failure.line}
            action={
              failure.retry
                ? { label: t('common.retry'), icon: 'refresh', onPress: loaded.reload }
                : undefined
            }
            testID="vendor-detail-error"
          />
        ) : null}
        <Card testID="vendor-detail-balance">
          <AppText variant="heading" testID="vendor-detail-name">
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
                  testID="vendor-detail-balance-amount"
                >
                  {balance.amount}
                </AppText>
              )}
            </>
          ) : (
            <View style={{ marginTop: tokens.space.sm }}>
              <Skeleton testID="vendor-detail-balance-loading">
                <SkeletonBlock width="60%" height={40} />
              </Skeleton>
            </View>
          )}
        </Card>
        {!vendor && loaded.state.status === 'loading' ? (
          <SkeletonList rows={4} testID="vendor-detail-loading" />
        ) : null}
        {vendor?.contactPhone ? (
          <SecondaryButton
            label={t('credit.call', { phone: vendor.contactPhone })}
            icon="phone"
            onPress={() => void Linking.openURL(`tel:${vendor.contactPhone}`)}
            testID="vendor-detail-call"
          />
        ) : null}
        {vendor ? (
          <InfoRows
            rows={[
              { label: t('customer.phone'), value: vendor.contactPhone },
              { label: t('contacts.email'), value: vendor.contactEmail },
              { label: t('vendors.company'), value: vendor.companyName },
              { label: t('contacts.gstin'), value: vendor.gstinUin },
              {
                label: t('contacts.address'),
                value: addressLine(vendor.postalAddress, vendor.address),
              },
              { label: t('contacts.dl'), value: vendor.dlNo },
              { label: t('vendors.businessType'), value: vendor.businessType },
            ]}
            testID="vendor-detail-info"
          />
        ) : null}
        {account && list.length > 0 ? (
          <>
            <AppText variant="heading" accessibilityRole="header">
              {t('vendors.recent')}
            </AppText>
            <ListCard testID="vendor-detail-entries">
              {list.map((entry, i) => {
                const row = vendorEntryView(entry);
                return (
                  <ListRow
                    key={entry.id}
                    label={row.title}
                    line={row.line}
                    amount={row.amount}
                    amountTone={row.tone === 'paid' ? 'success' : 'default'}
                    testID={`vendor-detail-entry-${i}`}
                  />
                );
              })}
              <ListRow
                icon="document"
                label={t('vendors.seeAll')}
                onPress={() => navigation.navigate('VendorMoney')}
                last
                testID="vendor-detail-money"
              />
            </ListCard>
          </>
        ) : null}
        <ListCard>
          {vendor ? (
            <ListRow
              icon="addStock"
              label={t('vendors.addStock')}
              onPress={addStock}
              testID="vendor-detail-add-stock"
            />
          ) : null}
          {vendor && credit.allowed && credit.settled && canAdjustCredit(shop.role) ? (
            <>
              <ListRow
                icon="plus"
                label={t('adjust.chargeTitle')}
                line={t('adjust.chargeVendorRow')}
                onPress={() =>
                  navigation.navigate('CreditAdjust', {
                    account: vendorPayAccount(vendor, account),
                    kind: 'charge',
                  })
                }
                testID="vendor-detail-charge"
              />
              {(account?.currentBalance ?? 0) > 0.005 ? (
                <ListRow
                  icon="minus"
                  label={t('adjust.writeOffTitle')}
                  line={t('adjust.writeOffVendorRow')}
                  onPress={() =>
                    navigation.navigate('CreditAdjust', {
                      account: vendorPayAccount(vendor, account),
                      kind: 'writeOff',
                    })
                  }
                  testID="vendor-detail-write-off"
                />
              ) : null}
            </>
          ) : null}
          <ListRow
            icon="returns"
            label={t('vendors.returnItems')}
            line={t('vendors.returnItemsLine')}
            onPress={() => navigation.navigate('ReturnToVendor')}
            last
            testID="vendor-detail-return"
          />
        </ListCard>
      </View>
    </Screen>
  );
}
