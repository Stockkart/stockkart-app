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
import { AppText, ListCard, ListRow, Notice, Screen, SearchField } from '../../components';
import { t } from '../../i18n';
import { rupees } from '../../lib/money';
import { useFocusReload } from '../../lib/useFocusReload';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { PagedList } from './PagedList';
import { editablePriceFields, grantedPriceFields, sellPrice } from './pricingView';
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
  const mayEdit = grantedPriceFields(access).length > 0;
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
          renderRow={(item: InventoryItem) => {
            const fields = editablePriceFields(access, item);
            return (
              <ListCard>
                <ListRow
                  icon="price"
                  label={item.name ?? t('common.unnamed')}
                  line={[
                    item.companyName,
                    item.batchNo ? t('sell.batch', { batch: item.batchNo }) : null,
                    t('pricing.mrpLine', { price: rupees(item.maximumRetailPrice) }),
                    !item.pricingId && mayEdit ? t('pricing.onComputer') : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  trailing={<AppText>{rupees(sellPrice(item))}</AppText>}
                  onPress={
                    fields.length > 0 ? () => navigation.navigate('PriceEdit', { item }) : undefined
                  }
                  last
                  testID={`pricing-${item.id}`}
                />
              </ListCard>
            );
          }}
          testID="pricing-list"
        />
      </View>
    </Screen>
  );
}
