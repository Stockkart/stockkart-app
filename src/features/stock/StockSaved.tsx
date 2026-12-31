/**
 * "Stock added": what was saved, the server's bill total, and the barcodes of the new batches as
 * a list to share (the server has no label file; labels in the shop's layout print from the
 * computer). Used by Add stock and by "Turn into a bill".
 */
import { useState } from 'react';
import { Share, View } from 'react-native';

import { useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  Icon,
  Notice,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useTheme } from '../../theme';
import { labelCodes, labelListText } from './labelShare';

export interface SavedStock {
  count: number;
  total: number;
  /** The barcodes of the batches just saved. */
  barcodes?: string[];
  /** The estimate this bill came from. */
  estimateNo?: string | null;
}

export function StockSaved({
  saved,
  onBack,
  onAddMore,
}: {
  saved: SavedStock;
  onBack: () => void;
  onAddMore?: () => void;
}) {
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const [sharing, setSharing] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const codes = labelCodes(saved.barcodes ?? []);

  async function shareLabels() {
    if (sharing) return;
    setSharing(true);
    setFailure(null);
    try {
      const labels = await client.barcodeLabels(codes);
      await Share.share({ message: labelListText(shop.shopName, codes, labels) });
    } catch (error) {
      setFailure(error);
    } finally {
      setSharing(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  return (
    <Screen
      title={t('stock.savedTitle')}
      onBack={onBack}
      testID="stock-saved"
      footer={
        <View style={{ gap: tokens.space.sm }}>
          {onAddMore ? (
            <PrimaryButton
              label={t('stock.addMore')}
              icon="plus"
              onPress={onAddMore}
              testID="stock-add-more"
            />
          ) : null}
          {onAddMore ? (
            <SecondaryButton label={t('common.done')} onPress={onBack} testID="stock-done" />
          ) : (
            <PrimaryButton label={t('common.done')} onPress={onBack} testID="stock-done" />
          )}
        </View>
      }
    >
      <View style={{ gap: tokens.space.md }}>
        <Card>
          <View style={{ alignItems: 'center', gap: tokens.space.sm }}>
            <Icon name="check" size={56} color="success" />
            <AppText variant="title" align="center">
              {tn('stock.savedLine', saved.count)}
            </AppText>
            <AppText color="textSecondary" align="center">
              {t('stock.savedTotal', { amount: rupees(saved.total) })}
            </AppText>
            {saved.estimateNo ? (
              <AppText color="textSecondary" align="center" testID="stock-saved-estimate">
                {t('toBill.savedFrom', { number: saved.estimateNo })}
              </AppText>
            ) : null}
          </View>
        </Card>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="stock-saved-error"
          />
        ) : null}
        {codes.length > 0 ? (
          <Card>
            <View style={{ gap: tokens.space.sm }}>
              <AppText variant="heading">{t('labels.heading')}</AppText>
              <AppText variant="secondary" color="textSecondary">
                {tn('labels.line', codes.length)}
              </AppText>
              <SecondaryButton
                label={t('labels.share')}
                icon="share"
                loading={sharing}
                onPress={() => void shareLabels()}
                testID="stock-share-labels"
              />
            </View>
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}
