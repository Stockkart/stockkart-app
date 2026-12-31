/**
 * Pricing (the web's Pricing page): every batch with its selling price and MRP, searchable by
 * name, company or barcode (sold-out batches included). A row opens its price edit when this user
 * may change at least one price (`editablePriceFields`, the server's own rule); an old batch with
 * no pricing record says its prices are set on the computer.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type { InventoryItem } from '../../api/contracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import { ListRow, Notice, Screen, SearchField } from '../../components';
import { t } from '../../i18n';
import { rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { PagedList } from './PagedList';
import { editablePriceFields, grantedPriceFields, mayEditField, sellPrice } from './pricingView';
import { useDebounced } from './useDebounced';
import { usePaged } from './usePaged';

export function PricingScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shopData = useShopData();
  const { tokens } = useTheme();
  const [text, setText] = useState('');
  const query = useDebounced(text, SEARCH_DEBOUNCE_MS);
  const access = shopData.state.status === 'ready' ? shopData.state.data.access : null;
  // Anything on the price screen this user may change: a price, GST, the sale discount or a rate.
  const mayOther = ['sgst', 'saleAdditionalDiscount', 'rates', 'defaultRate'].some((field) =>
    mayEditField(access, field),
  );
  const mayEdit = grantedPriceFields(access).length > 0 || mayOther;
  const paged = usePaged(
    async (n) => {
      const page = await client.search(query, 'product-search', n);
      return {
        rows: page.data ?? [],
        more: (page.page?.page ?? n) + 1 < (page.page?.totalPages ?? 0),
      };
    },
    (item) => item.id,
    [client, query],
  );
  useFocusReload(paged.refresh);

  return (
    <Screen
      title={t('pricing.title')}
      onBack={() => navigation.goBack()}
      backTestID="pricing-back"
      testID="pricing"
    >
      <View style={{ flex: 1, gap: tokens.space.md }}>
        <PagedList
          paged={paged}
          keyOf={(item) => item.id}
          header={
            <>
              {access && !mayEdit ? (
                <Notice tone="info" title={t('pricing.viewOnly')} testID="pricing-view-only" />
              ) : null}
              <SearchField
                value={text}
                onChangeText={setText}
                placeholder={t('products.searchPlaceholder')}
                label={t('pricing.search')}
                clearLabel={t('common.clear')}
                testID="pricing-search"
              />
            </>
          }
          empty={t('products.none')}
          emptyIcon="price"
          renderRow={(item: InventoryItem, last) => {
            const fields = editablePriceFields(access, item);
            return (
              <ListRow
                label={item.name ?? t('common.unnamed')}
                line={dotJoin(
                  item.companyName,
                  item.batchNo ? t('sell.batch', { batch: item.batchNo }) : null,
                  !item.pricingId && mayEdit ? t('pricing.onComputer') : null,
                )}
                amount={rupees(sellPrice(item))}
                amountLine={
                  item.maximumRetailPrice != null
                    ? t('pricing.mrpLine', { price: rupees(item.maximumRetailPrice) })
                    : undefined
                }
                onPress={
                  fields.length > 0 || (item.pricingId && mayOther)
                    ? () => navigation.navigate('PriceEdit', { item })
                    : undefined
                }
                last={last}
                testID={`pricing-${item.id}`}
              />
            );
          }}
          testID="pricing-list"
        />
      </View>
    </Screen>
  );
}
