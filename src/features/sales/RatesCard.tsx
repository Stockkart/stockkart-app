/**
 * A batch's rates (the web's "Rates" on Edit price): the named prices a bill line can be put on
 * (Wholesale, Retail…), and which price a bill uses by default. A hand-typed rate is added,
 * changed or removed in a sheet; each change is saved at once (`PATCH /pricing/{id}` takes the
 * whole list) and the server answers the price a bill now charges. A rate made by a rate rule
 * shows its terms and is changed on the computer, where the rules are.
 */
import { useRef, useState } from 'react';
import { View } from 'react-native';

import type { Pricing, PricingPatch, PricingRate } from '../../api/contracts';
import { useServices } from '../../app/services';
import {
  AppText,
  BottomSheet,
  FieldRow,
  FormField,
  ListCard,
  ListRow,
  Notice,
  OptionSheet,
  PrimaryButton,
  SkeletonList,
  TextButton,
  useFormErrors,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { useLoad } from '../../lib/useLoad';
import { useTheme } from '../../theme';
import { BUILT_IN_RATES, isRuleRate, removeRatePatch, withRate } from './pricingView';

/** A default-rate name in words. */
export function rateName(name: string | null | undefined, trade: boolean): string {
  switch (name) {
    case 'priceToRetail':
      return t(trade ? 'pricing.sellingTrade' : 'pricing.selling');
    case 'maximumRetailPrice':
      return t('pricing.mrp');
    case 'costPrice':
      return t(trade ? 'pricing.costTrade' : 'pricing.cost');
    default:
      return name?.trim() || t('pricing.selling');
  }
}

export interface RatesCardProps {
  pricingId: string;
  /** May add, change and remove rates. */
  mayEditRates: boolean;
  /** May choose which price a bill uses. */
  mayEditDefault: boolean;
  /** The shop prices the trade way (PTR / PTS in the labels). */
  trade: boolean;
  /** The server's answer after a change, for the screen's "A bill charges" line. */
  onChanged: (pricing: Pricing) => void;
}

export function RatesCard({
  pricingId,
  mayEditRates,
  mayEditDefault,
  trade,
  onChanged,
}: RatesCardProps) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const { state, reload } = useLoad(() => client.pricing(pricingId), [client, pricingId]);
  const [saved, setSaved] = useState<Pricing | null>(null);
  const [editing, setEditing] = useState<{ index: number | null } | null>(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const errors = useFormErrors<'name' | 'price'>();
  const inFlight = useRef(false);

  const pricing = saved ?? state.data;
  const rates = pricing?.rates ?? [];

  async function send(patch: PricingPatch) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const answer = await client.updatePricing(pricingId, patch);
      setSaved(answer);
      onChanged(answer);
      setEditing(null);
    } catch (error) {
      setFailure(error);
      setEditing(null);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function open(index: number | null) {
    const rate = index == null ? null : rates[index];
    setName(rate?.name ?? '');
    setPrice(rate ? String(rate.price) : '');
    errors.clearAll();
    setEditing({ index });
  }

  function saveRate() {
    if (!editing) return;
    const built = withRate(rates, editing.index, name, price);
    const ok = errors.show({
      name: built.problems.name
        ? t('rates.nameProblem')
        : built.problems.nameTaken
        ? t('rates.nameTaken')
        : undefined,
      price: built.problems.price ? t('pricing.notNumber') : undefined,
    });
    if (!ok || !built.rates) return;
    void send({ rates: built.rates });
  }

  if (state.status === 'loading' && !pricing) {
    return <SkeletonList rows={2} testID="rates-loading" />;
  }
  if (!pricing) {
    const text = errorText(state.error);
    return (
      <Notice
        tone="danger"
        title={text.title}
        action={{ label: t('common.retry'), icon: 'refresh', onPress: reload }}
        testID="rates-error"
      />
    );
  }

  const options = pricing.defaultRateOptions ?? [...BUILT_IN_RATES];
  const current = pricing.defaultRate ?? 'priceToRetail';
  const failureText = failure ? errorText(failure) : null;
  const warnings = pricing.warnings ?? [];

  return (
    <View style={{ gap: tokens.space.sm }} testID="rates">
      <AppText variant="heading" accessibilityRole="header">
        {t('rates.title')}
      </AppText>
      {failureText ? (
        <Notice
          tone="danger"
          title={failureText.title}
          line={failureText.line}
          testID="rates-failed"
        />
      ) : null}
      {warnings.length > 0 ? (
        <Notice
          tone="warning"
          title={t('rates.belowCost', { names: warnings.map((w) => w.name).join(', ') })}
          testID="rates-warning"
        />
      ) : null}
      <ListCard testID="rates-list">
        <ListRow
          icon="price"
          label={t('rates.billUses')}
          line={rateName(current, trade)}
          amount={rupees(pricing.sellingPrice)}
          onPress={mayEditDefault ? () => setChoosing(true) : undefined}
          disabled={busy}
          testID="rates-default"
        />
        {rates.map((rate: PricingRate, i) => (
          <ListRow
            key={`${rate.name}-${i}`}
            label={rate.name}
            line={isRuleRate(rate) ? rate.termsText ?? t('rates.fromRule') : undefined}
            amount={rupees(rate.price)}
            onPress={mayEditRates && !isRuleRate(rate) ? () => open(i) : undefined}
            disabled={busy}
            last={!mayEditRates && i === rates.length - 1}
            testID={`rates-row-${i}`}
          />
        ))}
        {mayEditRates ? (
          <ListRow
            icon="plus"
            label={t('rates.add')}
            line={rates.length === 0 ? t('rates.addLine') : undefined}
            onPress={() => open(null)}
            disabled={busy}
            last
            testID="rates-add"
          />
        ) : null}
      </ListCard>
      <BottomSheet
        visible={editing !== null}
        closeLabel={t('common.cancel')}
        onClose={() => setEditing(null)}
        title={editing?.index == null ? t('rates.add') : t('rates.change')}
        testID="rates-sheet"
      >
        <View style={{ gap: tokens.space.md }}>
          <FieldRow shares={[1.3, 1]}>
            <FormField
              label={t('rates.name')}
              value={name}
              onChangeText={errors.changing('name', setName)}
              autoCapitalize="words"
              placeholder={t('rates.namePlaceholder')}
              {...errors.field('name')}
              testID="rates-sheet-name"
            />
            <FormField
              label={t('rates.price')}
              value={price}
              onChangeText={errors.changing('price', (v: string) =>
                setPrice(v.replace(/[^0-9.]/g, '')),
              )}
              numeric="decimal"
              prefix={t('payment.rupeeSign')}
              {...errors.field('price')}
              testID="rates-sheet-price"
            />
          </FieldRow>
          <PrimaryButton
            label={t('rates.save')}
            onPress={saveRate}
            loading={busy}
            testID="rates-sheet-save"
          />
          {editing?.index != null ? (
            <TextButton
              label={t('rates.remove')}
              onPress={() => {
                if (editing.index != null && pricing) {
                  void send(removeRatePatch(pricing, editing.index));
                }
              }}
              testID="rates-sheet-remove"
            />
          ) : null}
        </View>
      </BottomSheet>
      <OptionSheet
        visible={choosing}
        title={t('rates.billUses')}
        options={options.map((value) => ({ value, label: rateName(value, trade) }))}
        value={current}
        onPick={(value: string) => {
          setChoosing(false);
          if (value !== current) void send({ defaultRate: value });
        }}
        onCancel={() => setChoosing(false)}
        testID="rates-default-sheet"
      />
    </View>
  );
}
