/**
 * Change one batch's selling price (PTR), MRP or cost. Only the boxes this user may change show
 * (`editablePriceFields`); Save sends only what changed (`PUT /inventory/{id}`), and the answer's
 * selling price (what a bill now charges) is shown. GST, the sale discount and rate tiers stay on
 * the computer (a wrong tap there changes every bill's tax).
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { webLink } from '../featureMap';
import {
  editablePriceFields,
  priceChanges,
  priceFormOf,
  sellPrice,
  type PriceField,
  type PriceForm,
  type PriceProblem,
} from './pricingView';

const LABEL: Record<PriceField, StringId> = {
  priceToRetail: 'pricing.selling',
  maximumRetailPrice: 'pricing.mrp',
  costPrice: 'pricing.cost',
};

const PROBLEM: Record<PriceProblem, StringId> = {
  missing: 'pricing.missing',
  notNumber: 'pricing.notNumber',
};

export function PriceEditScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { item: start } = useRoute<RouteProp<RootParams, 'PriceEdit'>>().params;
  const { client, openUrl, webUrl } = useServices();
  const shopData = useShopData();
  const { tokens } = useTheme();
  const [item, setItem] = useState(start);
  const [form, setForm] = useState<PriceForm>(() => priceFormOf(start));
  const [problems, setProblems] = useState<Partial<Record<PriceField, PriceProblem>>>({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const inFlight = useRef(false);
  const access = shopData.state.status === 'ready' ? shopData.state.data.access : null;
  const fields = editablePriceFields(access, item);

  async function save() {
    const { update, problems: found } = priceChanges(item, form, fields);
    setProblems(found);
    setSaved(null);
    setFailure(null);
    if (Object.keys(found).length > 0) return;
    if (Object.keys(update).length === 0) {
      setSaved(t('pricing.nothingChanged'));
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      const answer = await client.updatePrices(item.id, update);
      const next = {
        ...item,
        ...update,
        ...(answer?.sellingPrice !== undefined ? { sellingPrice: answer.sellingPrice } : {}),
        ...(answer?.priceToRetail != null ? { priceToRetail: answer.priceToRetail } : {}),
        ...(answer?.maximumRetailPrice != null
          ? { maximumRetailPrice: answer.maximumRetailPrice }
          : {}),
      };
      setItem(next);
      setForm(priceFormOf(next));
      setSaved(t('pricing.saved', { price: rupees(sellPrice(next)) }));
    } catch (error) {
      setFailure(error);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  return (
    <Screen
      title={item.name ?? t('pricing.title')}
      onBack={() => navigation.goBack()}
      backTestID="price-edit-back"
      scroll
      testID="price-edit"
      footer={
        fields.length > 0 ? (
          <PrimaryButton
            label={t('pricing.save')}
            onPress={() => void save()}
            loading={saving}
            testID="price-edit-save"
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
            testID="price-edit-error"
          />
        ) : null}
        {saved ? <Notice tone="success" title={saved} testID="price-edit-saved" /> : null}
        <Card testID="price-edit-head">
          <AppText variant="heading">{rupees(sellPrice(item))}</AppText>
          <AppText variant="secondary" color="textSecondary">
            {[
              t('pricing.billCharges'),
              item.companyName,
              item.batchNo ? t('sell.batch', { batch: item.batchNo }) : null,
              t('product.inStockLine', { count: count(item.currentCount) }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        </Card>
        {fields.length === 0 ? (
          <Notice tone="info" title={t('pricing.viewOnly')} testID="price-edit-view-only" />
        ) : (
          fields.map((field) => (
            <FormField
              key={field}
              label={t(LABEL[field])}
              value={form[field] ?? ''}
              onChangeText={(v) => setForm((f) => ({ ...f, [field]: v.replace(/[^0-9.]/g, '') }))}
              keyboardType="decimal-pad"
              error={problems[field] ? t(PROBLEM[problems[field] as PriceProblem]) : undefined}
              testID={`price-edit-${field}`}
            />
          ))
        )}
        <ListCard>
          <ListRow
            icon="computer"
            label={t('pricing.moreOnComputer')}
            line={t('pricing.moreOnComputerLine')}
            onPress={() => openUrl(webLink(webUrl, { path: '/dashboard/pricing' }))}
            last
            testID="price-edit-computer"
          />
        </ListCard>
      </View>
    </Screen>
  );
}
