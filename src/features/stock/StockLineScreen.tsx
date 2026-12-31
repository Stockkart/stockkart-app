/**
 * One product on the stock entry. The name suggests catalog products as you type and a pick fills
 * the line from the product's last batch (prices, GST, HSN, unit); a scanned or typed barcode looks
 * the product up too. Then the quantity and unit, the prices the shop uses, HSN and GST (with the
 * rates GST lists for that HSN), and the shop's own fields (a pharmacy's batch and expiry, a cafe's
 * unit). Changes are kept as you type; Done goes back to the entry.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { sanitizeHsn, type SchemaField } from '@stockkart/shop-rules';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { HsnGstRates, ProductSuggestion } from '../../api/contracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  ChoiceChips,
  DateSheet,
  dayLabel,
  FormField,
  IconButton,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  ScanCodeSheet,
  Screen,
  SkeletonList,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { addDays } from '../../lib/today';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { fieldErrors } from './problemText';
import { useDraftContext } from './stockContext';
import { useStockDraft } from './StockDraftContext';
import {
  lastInventoryPatch,
  lineProblems,
  suggestionPatch,
  type DraftContext,
  type DraftLine,
} from './stockDraft';

/** The GST rates India uses on goods. */
export const GST_RATES = ['0', '5', '12', '18', '28', '40'] as const;

const GST_CHOICES: readonly Choice<string>[] = GST_RATES.map((r) => ({ value: r, label: `${r}%` }));

export function StockLineScreen() {
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<RootParams, 'StockLine'>>();
  const shopData = useShopData();
  const { state } = useStockDraft();
  const ctx = useDraftContext(shopData.state.status === 'ready' ? shopData.state.data : null);
  const line = state.draft?.lines.find((l) => l.key === route.params.key) ?? null;

  if (!ctx || !state.draft) {
    return (
      <Screen title={t('stockLine.title')} onBack={() => navigation.goBack()} testID="stock-line">
        <SkeletonList rows={4} />
      </Screen>
    );
  }
  if (!line) {
    return (
      <Screen title={t('stockLine.title')} onBack={() => navigation.goBack()} testID="stock-line">
        <Notice tone="warning" title={t('stockLine.gone')} testID="stock-line-gone" />
      </Screen>
    );
  }
  return (
    <LineForm
      line={line}
      ctx={ctx}
      basic={state.draft.mode === 'estimate' && !state.draft.withGst}
    />
  );
}

function LineForm({ line, ctx, basic }: { line: DraftLine; ctx: DraftContext; basic: boolean }) {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { drafts } = useStockDraft();
  const { tokens } = useTheme();
  const [suggestions, setSuggestions] = useState<ProductSuggestion[]>([]);
  const [nameFocused, setNameFocused] = useState(false);
  const [barcodeMatches, setBarcodeMatches] = useState<ProductSuggestion[]>([]);
  const [scanOpen, setScanOpen] = useState(false);
  const [unitOpen, setUnitOpen] = useState(false);
  const [hsnInfo, setHsnInfo] = useState<HsnGstRates | null>(null);
  const [dateField, setDateField] = useState<SchemaField | null>(null);
  const [enumField, setEnumField] = useState<SchemaField | null>(null);
  const [showErrors, setShowErrors] = useState(line.name !== '');
  const suggestRun = useRef(0);

  const patch = (p: Partial<DraftLine>) =>
    drafts.update((d) => ({
      ...d,
      lines: d.lines.map((l) => (l.key === line.key ? { ...l, ...p } : l)),
    }));
  const setVertical = (key: string, value: string) =>
    drafts.update((d) => ({
      ...d,
      lines: d.lines.map((l) =>
        l.key === line.key ? { ...l, vertical: { ...l.vertical, [key]: value } } : l,
      ),
    }));

  // Catalog suggestions for the typed name (from 2 letters), like the web.
  useEffect(() => {
    const id = ++suggestRun.current;
    const text = line.name.trim();
    if (!nameFocused || text.length < 2 || line.productId) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      client.suggestProducts(text).then(
        (list) => {
          if (id === suggestRun.current) setSuggestions(list.slice(0, 6));
        },
        () => undefined,
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [line.name, line.productId, nameFocused, client]);

  // GST rates for the HSN once it has 4 digits.
  const hsn = sanitizeHsn(line.hsn);
  useEffect(() => {
    if (basic || hsn.length < 4) {
      setHsnInfo(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      client.hsnGstRates(hsn).then(
        (info) => {
          if (!live) return;
          setHsnInfo(info);
          // One listed rate and none chosen yet: take it.
          if (info.rates.length === 1 && line.gstRate === '')
            patch({ gstRate: String(info.rates[0].gstRate) });
        },
        () => live && setHsnInfo(null),
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // patch is stable enough for this: it writes the same line by key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hsn, basic, client]);

  async function pick(suggestion: ProductSuggestion) {
    setSuggestions([]);
    setBarcodeMatches([]);
    setNameFocused(false);
    const filled = { ...line, ...suggestionPatch(suggestion) };
    patch(suggestionPatch(suggestion));
    const last = await client.lastInventory(suggestion.id).catch(() => null);
    patch(lastInventoryPatch(last, filled));
  }

  async function lookUpBarcode(code: string) {
    const text = code.trim();
    if (!text) return;
    const matches = await client.productsByBarcode(text).catch(() => []);
    setBarcodeMatches(matches.filter((m) => m.id !== line.productId));
  }

  const problems = lineProblems(line, ctx, basic);
  const errors = showErrors ? fieldErrors(problems) : {};
  const unit = ctx.units.find((u) => u.uqc === line.baseUnit.toUpperCase());
  const packAllowed = !unit || unit.allowsUnitsPerPack || unit.sellUnitRule === 'PACK_ONLY';
  const unitOptions = useMemo(
    () =>
      ctx.units.map((u) => ({
        value: u.uqc,
        label: `${u.uqc} · ${u.label}`,
        line: u.registrationHint ?? undefined,
      })),
    [ctx.units],
  );
  // The degree is asked only for a DEGREE item, as on the web.
  const verticalFields = ctx.fields.filter((f) => {
    const key = f.apiKey || f.key;
    if (key === 'companyName') return false;
    return key !== 'itemTypeDegree' || line.vertical.itemType === 'DEGREE';
  });
  const companyField = ctx.fields.find((f) => (f.apiKey || f.key) === 'companyName');

  return (
    <Screen
      title={line.name || t('stock.newProduct')}
      onBack={() => navigation.goBack()}
      backTestID="stock-line-back"
      scroll
      testID="stock-line"
      footer={
        <PrimaryButton
          label={t('common.done')}
          onPress={() => navigation.goBack()}
          testID="stock-line-done"
        />
      }
    >
      <View style={{ gap: tokens.space.xs }}>
        <FormField
          label={t('stockLine.name')}
          value={line.name}
          onChangeText={(v) => patch({ name: v, productId: undefined })}
          onFocus={() => setNameFocused(true)}
          onBlur={() => {
            setNameFocused(false);
            setShowErrors(true);
          }}
          autoCapitalize="words"
          error={errors.name}
          testID="stock-line-name"
        />
        {suggestions.length > 0 ? (
          <Card flush testID="stock-line-suggestions">
            {suggestions.map((s, i) => (
              <Pressable
                key={s.id}
                accessibilityRole="button"
                accessibilityLabel={t('stockLine.useProduct', { name: s.name })}
                onPress={() => void pick(s)}
                style={{
                  padding: tokens.space.md,
                  borderBottomWidth: i === suggestions.length - 1 ? 0 : 1,
                  borderBottomColor: tokens.color.borderDefault,
                }}
                testID={`stock-line-suggestion-${s.id}`}
              >
                <AppText>{s.name}</AppText>
                <AppText variant="secondary" color="textSecondary">
                  {[s.companyName, s.barcode].filter(Boolean).join(' · ')}
                </AppText>
              </Pressable>
            ))}
          </Card>
        ) : null}
        {line.productId ? (
          <AppText variant="secondary" color="success" testID="stock-line-linked">
            {t('stockLine.linked')}
          </AppText>
        ) : null}

        <View style={{ flexDirection: 'row', gap: tokens.space.sm, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <FormField
              label={t('stockLine.barcode')}
              value={line.barcode}
              onChangeText={(v) => patch({ barcode: v })}
              onBlur={() => void lookUpBarcode(line.barcode)}
              autoCapitalize="characters"
              testID="stock-line-barcode"
            />
          </View>
          <View style={{ paddingTop: 12 }}>
            <IconButton
              icon="scan"
              size={24}
              color="brand"
              label={t('stockLine.scanBarcode')}
              onPress={() => setScanOpen(true)}
              testID="stock-line-scan"
            />
          </View>
        </View>
        {barcodeMatches.length > 0 ? (
          <Notice
            tone="info"
            title={t('stockLine.barcodeFound', { name: barcodeMatches[0].name })}
            line={
              barcodeMatches.length > 1
                ? t('stockLine.barcodeMore', { count: barcodeMatches.length - 1 })
                : undefined
            }
            action={{ label: t('stockLine.useIt'), onPress: () => void pick(barcodeMatches[0]) }}
            testID="stock-line-barcode-found"
          />
        ) : null}

        <FormField
          label={companyField?.label || t('stockLine.company')}
          value={line.companyName}
          onChangeText={(v) => patch({ companyName: v })}
          autoCapitalize="words"
          error={errors.companyName}
          testID="stock-line-company"
        />

        <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
          <View style={{ flex: 1 }}>
            <FormField
              label={t('stockLine.count')}
              value={line.count}
              onChangeText={(v) => patch({ count: v.replace(/[^0-9]/g, '') })}
              keyboardType="number-pad"
              error={errors.count}
              helper={line.unitsPerPack ? t('stockLine.countInPacks') : undefined}
              testID="stock-line-count"
            />
          </View>
          <View style={{ flex: 1 }}>
            <PickerField
              label={t('stockLine.unit')}
              value={line.baseUnit}
              placeholder={t('stockLine.pickUnit')}
              onPress={() => setUnitOpen(true)}
              error={errors.baseUnit}
              testID="stock-line-unit"
            />
          </View>
        </View>
        {packAllowed ? (
          <FormField
            label={t('stockLine.perPack')}
            value={line.unitsPerPack}
            onChangeText={(v) => patch({ unitsPerPack: v.replace(/[^0-9]/g, '') })}
            keyboardType="number-pad"
            helper={t('stockLine.perPackHelper', { unit: line.baseUnit })}
            testID="stock-line-pack"
          />
        ) : null}

        <PriceFields line={line} ctx={ctx} errors={errors} patch={patch} />

        {!basic ? (
          <>
            <FormField
              label={t('stockLine.hsn')}
              value={line.hsn}
              onChangeText={(v) => patch({ hsn: sanitizeHsn(v) })}
              keyboardType="number-pad"
              error={errors.hsn}
              helper={hsnInfo?.description ?? undefined}
              testID="stock-line-hsn"
            />
            {hsnInfo && !hsnInfo.known ? (
              <Notice
                tone="warning"
                title={t('stockLine.hsnUnknown', { hsn })}
                testID="stock-line-hsn-unknown"
              />
            ) : null}
            <AppText variant="secondary" color={errors.sgst ? 'danger' : 'textSecondary'}>
              {errors.sgst ??
                (hsnInfo && hsnInfo.rates.length > 0
                  ? t('stockLine.gstListed', {
                      rates: hsnInfo.rates.map((r) => `${r.gstRate}%`).join(', '),
                    })
                  : t('stockLine.gst'))}
            </AppText>
            <ChoiceChips
              choices={GST_CHOICES}
              value={line.gstRate || null}
              onChange={(v) => patch({ gstRate: v })}
              label={t('stockLine.gst')}
              testID="stock-line-gst"
            />
          </>
        ) : null}

        <FormField
          label={t('stockLine.location')}
          value={line.location}
          onChangeText={(v) => patch({ location: v })}
          helper={t('stockLine.locationHelper')}
          testID="stock-line-location"
        />

        {verticalFields.map((field) => (
          <VerticalField
            key={field.key}
            field={field}
            value={line.vertical[field.apiKey || field.key] ?? ''}
            error={errors[field.apiKey || field.key]}
            onChange={(v) => setVertical(field.apiKey || field.key, v)}
            onPickDate={() => setDateField(field)}
            onPickEnum={() => setEnumField(field)}
          />
        ))}
      </View>

      <ScanCodeSheet
        visible={scanOpen}
        title={t('stockLine.scanBarcode')}
        onCode={(code) => {
          setScanOpen(false);
          patch({ barcode: code });
          void lookUpBarcode(code);
        }}
        onCancel={() => setScanOpen(false)}
        testID="stock-line-scan-sheet"
      />
      <OptionSheet
        visible={unitOpen}
        title={t('stockLine.unit')}
        options={unitOptions}
        value={line.baseUnit}
        onPick={(v) => {
          setUnitOpen(false);
          patch({ baseUnit: v });
        }}
        onCancel={() => setUnitOpen(false)}
        testID="stock-line-unit-sheet"
      />
      <DateSheet
        visible={dateField !== null}
        title={dateField?.label || t('stockLine.date')}
        value={dateField ? line.vertical[dateField.apiKey || dateField.key] ?? '' : ''}
        today={ctx.today}
        min={dateField?.validation?.notPastOnCreate ? ctx.today : addDays(ctx.today, -3650)}
        max={addDays(ctx.today, 3650)}
        onDone={(day) => {
          if (dateField) setVertical(dateField.apiKey || dateField.key, day);
          setDateField(null);
        }}
        onClear={
          dateField && !dateField.required
            ? () => {
                setVertical(dateField.apiKey || dateField.key, '');
                setDateField(null);
              }
            : undefined
        }
        onCancel={() => setDateField(null)}
        testID="stock-line-date-sheet"
      />
      <OptionSheet
        visible={enumField !== null}
        title={enumField?.label || ''}
        options={(enumField?.values ?? []).map((v) => ({ value: v, label: enumLabel(v) }))}
        value={enumField ? line.vertical[enumField.apiKey || enumField.key] ?? null : null}
        onPick={(v) => {
          if (enumField) setVertical(enumField.apiKey || enumField.key, v);
          setEnumField(null);
        }}
        onCancel={() => setEnumField(null)}
        testID="stock-line-enum-sheet"
      />
    </Screen>
  );
}

/** `NORMAL` → `Normal`, `kg` stays `kg`. */
export function enumLabel(value: string): string {
  if (value === value.toUpperCase() && /[A-Z]/.test(value)) {
    return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');
  }
  return value;
}

function PriceFields({
  line,
  ctx,
  errors,
  patch,
}: {
  line: DraftLine;
  ctx: DraftContext;
  errors: Record<string, string>;
  patch: (p: Partial<DraftLine>) => void;
}) {
  const { tokens } = useTheme();
  const money = (v: string) => v.replace(/[^0-9.]/g, '');
  if (ctx.pricing === 'full') {
    return (
      <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
        <View style={{ flex: 1 }}>
          <FormField
            label={t('stockLine.pts')}
            value={line.cost}
            onChangeText={(v) => patch({ cost: money(v) })}
            keyboardType="decimal-pad"
            error={errors.costPrice}
            testID="stock-line-cost"
          />
        </View>
        <View style={{ flex: 1 }}>
          <FormField
            label={t('stockLine.ptr')}
            value={line.ptr}
            onChangeText={(v) => patch({ ptr: money(v) })}
            keyboardType="decimal-pad"
            error={errors.priceToRetail}
            testID="stock-line-ptr"
          />
        </View>
        <View style={{ flex: 1 }}>
          <FormField
            label={t('stockLine.mrp')}
            value={line.mrp}
            onChangeText={(v) => patch({ mrp: money(v) })}
            keyboardType="decimal-pad"
            error={errors.maximumRetailPrice}
            testID="stock-line-mrp"
          />
        </View>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
      <View style={{ flex: 1 }}>
        <FormField
          label={t('stockLine.cost')}
          value={line.cost}
          onChangeText={(v) => patch({ cost: money(v) })}
          keyboardType="decimal-pad"
          error={errors.costPrice}
          testID="stock-line-cost"
        />
      </View>
      <View style={{ flex: 1 }}>
        <FormField
          label={ctx.pricing === 'simple' ? t('stockLine.sellingOptional') : t('stockLine.selling')}
          value={line.selling}
          onChangeText={(v) => patch({ selling: money(v) })}
          keyboardType="decimal-pad"
          error={errors.sellingPrice}
          testID="stock-line-selling"
        />
      </View>
      {ctx.pricing === 'retail' ? (
        <View style={{ flex: 1 }}>
          <FormField
            label={t('stockLine.mrpOptional')}
            value={line.mrp}
            onChangeText={(v) => patch({ mrp: money(v) })}
            keyboardType="decimal-pad"
            testID="stock-line-mrp"
          />
        </View>
      ) : null}
    </View>
  );
}

function VerticalField({
  field,
  value,
  error,
  onChange,
  onPickDate,
  onPickEnum,
}: {
  field: SchemaField;
  value: string;
  error?: string;
  onChange: (v: string) => void;
  onPickDate: () => void;
  onPickEnum: () => void;
}) {
  const key = field.apiKey || field.key;
  const label = `${field.label || key}${field.required ? '' : ` ${t('stockLine.optional')}`}`;
  if (field.type === 'date') {
    return (
      <PickerField
        label={label}
        value={value ? dayLabel(value) : ''}
        placeholder={t('stockLine.pickDate')}
        icon="calendar"
        onPress={onPickDate}
        error={error}
        testID={`stock-line-field-${key}`}
      />
    );
  }
  if (field.type === 'enum' || field.type === 'boolean' || key === 'sellDirect') {
    const values = field.values && field.values.length > 0 ? field.values : ['no', 'yes'];
    if (values.length <= 3) {
      return (
        <View style={{ marginBottom: 16, gap: 4 }}>
          <AppText variant="secondary" color={error ? 'danger' : 'textSecondary'}>
            {error ?? label}
          </AppText>
          <ChoiceChips
            choices={values.map((v) => ({ value: v, label: enumLabel(v) }))}
            value={value || null}
            onChange={onChange}
            label={label}
            testID={`stock-line-field-${key}`}
          />
        </View>
      );
    }
    return (
      <PickerField
        label={label}
        value={value ? enumLabel(value) : ''}
        placeholder={t('stockLine.pick')}
        onPress={onPickEnum}
        error={error}
        testID={`stock-line-field-${key}`}
      />
    );
  }
  return (
    <FormField
      label={label}
      value={value}
      onChangeText={onChange}
      keyboardType={field.type === 'number' || field.type === 'money' ? 'decimal-pad' : 'default'}
      maxLength={field.validation?.maxLength ?? undefined}
      error={error}
      testID={`stock-line-field-${key}`}
    />
  );
}
