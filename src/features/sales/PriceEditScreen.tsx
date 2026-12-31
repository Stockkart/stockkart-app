/**
 * Change one batch's selling price, MRP or cost. The labels are plain words ("Selling price",
 * "Cost price"); a shop on the full pricing style (PTR / PTS, as distributors and pharmacies
 * say) keeps those terms in brackets. Only the boxes this user may change show
 * (`editablePriceFields`); Save sends only what changed (`PUT /inventory/{id}`), and the answer's
 * selling price (what a bill now charges) is shown.
 *
 * Parity (the rest of the web's Edit price page): "GST and discount" holds the batch's GST rate as
 * chips (the usual rates; SGST and CGST are its two halves) and the discount given on every sale;
 * they save with the prices in the same request. "Rates" lists the batch's named prices and which
 * one a bill uses (`RatesCard`), each change saved at once. Every part shows only when the user's
 * product-edit access allows that field (`mayEditField`); stock without GST shows no GST chips.
 * Rate rules themselves are set up on the computer.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  ChoiceChips,
  Collapsible,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  useFormErrors,
} from '../../components';
import { t, type StringId } from '../../i18n';
import { errorText } from '../../lib/errors';
import { count, rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { webLink } from '../featureMap';
import {
  editablePriceFields,
  gstChoices,
  mayEditField,
  priceChanges,
  priceFormOf,
  sellPrice,
  taxChanges,
  taxFormOf,
  type PriceField,
  type PriceForm,
  type PriceProblem,
  type TaxForm,
} from './pricingView';
import { RatesCard } from './RatesCard';

const LABEL: Record<PriceField, StringId> = {
  priceToRetail: 'pricing.selling',
  maximumRetailPrice: 'pricing.mrp',
  costPrice: 'pricing.cost',
};

/** The same boxes for a shop that prices the trade way (PTR to the retailer, PTS to the stockist). */
const TRADE_LABEL: Record<PriceField, StringId> = {
  priceToRetail: 'pricing.sellingTrade',
  maximumRetailPrice: 'pricing.mrp',
  costPrice: 'pricing.costTrade',
};

/** A price box's label for the shop's pricing style. */
export function priceLabel(field: PriceField, style: 'simple' | 'retail' | 'full' | null): string {
  return t(style === 'full' ? TRADE_LABEL[field] : LABEL[field]);
}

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
  const [tax, setTax] = useState<TaxForm>(() => taxFormOf(start));
  const errors = useFormErrors<PriceField | 'discount'>();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const inFlight = useRef(false);
  const access = shopData.state.status === 'ready' ? shopData.state.data.access : null;
  const fields = editablePriceFields(access, item);
  const style = shopData.state.status === 'ready' ? shopData.state.data.pricing : null;
  // Parity: GST, sale discount and rates, each gated like the server gates that field.
  const priced = Boolean(item.pricingId);
  const mayGst =
    priced &&
    item.billingMode !== 'BASIC' &&
    mayEditField(access, 'sgst') &&
    mayEditField(access, 'cgst');
  const mayDiscount = priced && mayEditField(access, 'saleAdditionalDiscount');
  const mayRates = priced && mayEditField(access, 'rates');
  const mayDefault = priced && mayEditField(access, 'defaultRate');

  async function save() {
    const prices = priceChanges(item, form, fields);
    const taxes = taxChanges(item, tax, { gst: mayGst, discount: mayDiscount });
    const update = { ...prices.update, ...taxes.update };
    const found = prices.problems;
    setSaved(null);
    setFailure(null);
    const shown = errors.show({
      priceToRetail: found.priceToRetail ? t(PROBLEM[found.priceToRetail]) : undefined,
      maximumRetailPrice: found.maximumRetailPrice
        ? t(PROBLEM[found.maximumRetailPrice])
        : undefined,
      costPrice: found.costPrice ? t(PROBLEM[found.costPrice]) : undefined,
      discount: taxes.problems.discount ? t('pricing.discountProblem') : undefined,
    });
    if (!shown) return;
    if (Object.keys(update).length === 0) {
      setSaved(t('pricing.nothingChanged'));
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      const answer = await client.updatePrices(item.id, update);
      const { clearFields, ...changed } = update;
      const next = {
        ...item,
        ...changed,
        ...(clearFields?.includes('saleAdditionalDiscount')
          ? { saleAdditionalDiscount: null }
          : {}),
        ...(answer?.sellingPrice !== undefined ? { sellingPrice: answer.sellingPrice } : {}),
        ...(answer?.priceToRetail != null ? { priceToRetail: answer.priceToRetail } : {}),
        ...(answer?.maximumRetailPrice != null
          ? { maximumRetailPrice: answer.maximumRetailPrice }
          : {}),
      };
      setItem(next);
      setForm(priceFormOf(next));
      setTax(taxFormOf(next));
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
      title={t('pricing.editTitle')}
      onBack={() => navigation.goBack()}
      backTestID="price-edit-back"
      scroll
      scrollRef={errors.scrollRef}
      testID="price-edit"
      footer={
        fields.length > 0 || mayGst || mayDiscount ? (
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
          <AppText variant="heading" testID="price-edit-name">
            {item.name ?? t('common.unnamed')}
          </AppText>
          <AppText variant="secondary" color="textSecondary">
            {dotJoin(
              item.companyName,
              item.batchNo ? t('sell.batch', { batch: item.batchNo }) : null,
              t('product.inStockLine', { count: count(item.currentCount) }),
            )}
          </AppText>
          <AppText style={{ marginTop: tokens.space.sm }} testID="price-edit-now">
            {t('pricing.billCharges', { price: rupees(sellPrice(item)) })}
          </AppText>
        </Card>
        {fields.length === 0 && !mayGst && !mayDiscount && !mayRates && !mayDefault ? (
          <Notice tone="info" title={t('pricing.viewOnly')} testID="price-edit-view-only" />
        ) : (
          fields.map((field) => (
            <FormField
              key={field}
              label={priceLabel(field, style)}
              value={form[field] ?? ''}
              onChangeText={errors.changing(field, (v: string) =>
                setForm((f) => ({ ...f, [field]: v.replace(/[^0-9.]/g, '') })),
              )}
              numeric="decimal"
              prefix={t('payment.rupeeSign')}
              {...errors.field(field)}
              testID={`price-edit-${field}`}
            />
          ))
        )}
        {mayGst || mayDiscount ? (
          <Collapsible
            title={t('pricing.gstTitle')}
            summary={dotJoin(
              item.billingMode === 'BASIC'
                ? t('pricing.noGst')
                : tax.gst != null
                ? t('pricing.gstSummary', { rate: count(tax.gst) })
                : null,
              tax.discount ? t('pricing.discountSummary', { percent: tax.discount }) : null,
            )}
            open={errors.errors.discount ? true : undefined}
            testID="price-edit-tax"
          >
            <View style={{ gap: tokens.space.md }}>
              {mayGst ? (
                <View style={{ gap: tokens.space.sm }}>
                  <AppText variant="secondary" color="textSecondary">
                    {t('pricing.gst')}
                  </AppText>
                  <ChoiceChips
                    choices={gstChoices(item).map((rate) => ({
                      value: String(rate),
                      label: t('pricing.gstPercent', { rate: count(rate) }),
                    }))}
                    value={tax.gst != null ? String(tax.gst) : null}
                    onChange={(value: string) => setTax((f) => ({ ...f, gst: Number(value) }))}
                    label={t('pricing.gst')}
                    layout="scroll"
                    testID="price-edit-gst"
                  />
                </View>
              ) : null}
              {mayDiscount ? (
                <FormField
                  label={t('pricing.saleDiscount')}
                  value={tax.discount}
                  onChangeText={errors.changing('discount', (v: string) =>
                    setTax((f) => ({ ...f, discount: v.replace(/[^0-9.]/g, '') })),
                  )}
                  numeric="decimal"
                  suffix={t('sellLine.percent')}
                  helper={t('pricing.saleDiscountHelper')}
                  {...errors.field('discount')}
                  testID="price-edit-discount"
                />
              ) : null}
            </View>
          </Collapsible>
        ) : null}
        {item.pricingId && (mayRates || mayDefault) ? (
          <RatesCard
            pricingId={item.pricingId}
            mayEditRates={mayRates}
            mayEditDefault={mayDefault}
            trade={style === 'full'}
            onChanged={(pricing) => {
              setItem((current) => ({ ...current, sellingPrice: pricing.sellingPrice }));
              setSaved(t('pricing.saved', { price: rupees(pricing.sellingPrice) }));
            }}
          />
        ) : null}
        <ListCard>
          <ListRow
            icon="computer"
            label={t('pricing.rulesOnComputer')}
            line={t('pricing.rulesOnComputerLine')}
            onPress={() => openUrl(webLink(webUrl, { path: '/dashboard/pricing' }))}
            last
            testID="price-edit-computer"
          />
        </ListCard>
      </View>
    </Screen>
  );
}
