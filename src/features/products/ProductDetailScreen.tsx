/**
 * One batch of a product: stock, prices, barcode, batch and expiry, HSN and GST. Opened from a
 * search row (drawn at once from the row's data, then refreshed) or a Home low-stock row (loaded).
 * The name heads the card (the top bar says "Product"); under the facts, the two things a
 * shopkeeper does next from here: add stock and change the price.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { View } from 'react-native';

import { useServices } from '../../app/services';
import { AppText, Card, ListCard, ListRow, Notice, Screen, SkeletonList } from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { detailRows } from './productView';

export function ProductDetailScreen() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'ProductDetail'>>();
  const { tokens } = useTheme();
  const params = route.params;
  const id = 'item' in params ? params.item.id : params.id;
  const { state, reload } = useLoad(() => client.inventoryItem(id), [client, id]);
  const item = state.data ?? ('item' in params ? params.item : null);
  const failure = state.status === 'failed' ? errorText(state.error) : null;

  return (
    <Screen
      title={t('product.title')}
      onBack={() => navigation.goBack()}
      backTestID="product-back"
      scroll
      testID="product"
    >
      <View style={{ gap: tokens.space.md }}>
        {failure && !item ? (
          <Notice
            tone="danger"
            title={failure.title}
            action={
              failure.retry
                ? { label: t('common.retry'), icon: 'refresh', onPress: reload }
                : undefined
            }
            testID="product-error"
          />
        ) : null}
        {item ? (
          <AppText variant="heading" accessibilityRole="header" testID="product-name">
            {item.name ?? t('common.unnamed')}
          </AppText>
        ) : null}
        {item ? (
          <Card flush testID="product-card">
            {detailRows(item).map((row, i, rows) => (
              <View
                key={row.label}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  gap: tokens.space.md,
                  padding: tokens.space.md,
                  borderBottomWidth: i === rows.length - 1 ? 0 : 1,
                  borderBottomColor: tokens.color.borderDefault,
                }}
              >
                <AppText color="textSecondary">{row.label}</AppText>
                <AppText style={{ flexShrink: 1 }} align="right">
                  {row.value}
                </AppText>
              </View>
            ))}
          </Card>
        ) : state.status === 'loading' ? (
          <SkeletonList rows={6} testID="product-loading" />
        ) : null}
        {item ? (
          <ListCard testID="product-actions">
            <ListRow
              icon="addStock"
              label={t('product.addStock')}
              line={t('product.addStockLine')}
              onPress={() => navigation.navigate('StockEntry')}
              testID="product-add-stock"
            />
            <ListRow
              icon="price"
              label={t('product.changePrice')}
              onPress={() => navigation.navigate('PriceEdit', { item })}
              last
              testID="product-change-price"
            />
          </ListCard>
        ) : null}
      </View>
    </Screen>
  );
}
