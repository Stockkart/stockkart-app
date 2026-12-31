/**
 * One product on the stock entry, built so a catalog product takes three steps: search, pick, type
 * how many.
 *
 * - One box on top takes a name or a barcode (with the scan button); catalog products are
 *   suggested under it and a pick fills the line from the product's last batch.
 * - Then the four things every line needs: how many and the unit, the cost price and the price it
 *   sells at (the prices follow the shop's pricing style), and the GST rate, with the rates GST
 *   lists for the HSN marked.
 * - Everything else (HSN, MRP, pack size, barcode, company, the shop's own fields such as batch
 *   and expiry, shelf) is under "More details", which opens by itself when something required in
 *   it is empty or wrong, so nothing required is ever hidden.
 * - The server's amount for the line is at the bottom. "Save & add next" starts the next product
 *   without going back to the bill; "Done" goes back. Leaving with nothing typed drops the line.
 *
 * Changes are kept as you type.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { sanitizeHsn, type SchemaField } from '@stockkart/shop-rules';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { HsnGstRates, ProductSuggestion } from '../../api/contracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  ChoiceChips,
  Collapsible,
  DateSheet,
  dayLabel,
  FieldRow,
  FormField,
  IconButton,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  ScanCodeSheet,
  Screen,
  SecondaryButton,
  SkeletonList,
  TextButton,
  useFieldChain,
  useFormErrors,
  type Choice,
  type FieldChainProps,
} from '../../components';
import { t } from '../../i18n';
import { rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';
import { addDays } from '../../lib/today';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { LineExtrasCard } from './LineExtrasCard';
import { hsnDescription, sentenceCase, unitName, unitOptions, unitWord } from './lineText';
import { fieldErrors } from './problemText';
import { useDraftContext } from './stockContext';
import { useRemovedLine, useStockDraft } from './StockDraftContext';
import {
  emptyLine,
  isBlankLine,
  lastInventoryPatch,
  linePreviewRequest,
  lineProblems,
  problemsInMore,
  suggestionPatch,
  type DraftContext,
  type DraftLine,
  type StockDraft,
} from './stockDraft';
import { usePreview } from './usePreview';

/** The GST rates India uses on goods. */
export const GST_RATES = ['0', '5', '12', '18', '28', '40'] as const;

/** The GST chips; a rate GST lists for the line's HSN carries a tick. */
export function gstChoices(listed: readonly number[]): Choice<string>[] {
  return GST_RATES.map((r) => ({
    value: r,
    label: `${r}%`,
    ...(listed.includes(Number(r)) ? { icon: 'check' as const } : {}),
  }));
}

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
  return <LineForm line={line} ctx={ctx} draft={state.draft} />;
}

function LineForm({ line, ctx, draft }: { line: DraftLine; ctx: DraftContext; draft: StockDraft }) {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { drafts } = useStockDraft();
  const { remove } = useRemovedLine();
  const { tokens } = useTheme();
  const basic = draft.mode === 'estimate' && !draft.withGst;
  /** A line opened with nothing on it is being added; anything else is being edited. */
  const adding = useRef(isBlankLine(line, ctx.fields)).current;
  const [suggestions, setSuggestions] = useState<ProductSuggestion[]>([]);
  const [scanMatches, setScanMatches] = useState<ProductSuggestion[]>([]);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [nameFocused, setNameFocused] = useState(false);
  const [barcodeMatches, setBarcodeMatches] = useState<ProductSuggestion[]>([]);
  const [scanOpen, setScanOpen] = useState(false);
  const [unitOpen, setUnitOpen] = useState(false);
  const [hsnInfo, setHsnInfo] = useState<HsnGstRates | null>(null);
  const [dateField, setDateField] = useState<SchemaField | null>(null);
  const [enumField, setEnumField] = useState<SchemaField | null>(null);
  const [showErrors, setShowErrors] = useState(!adding);
  const [moreChoice, setMoreChoice] = useState<boolean | null>(null);
  const suggestRun = useRef(0);
  const form = useFormErrors<string>();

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

  /** A line nothing was typed on does not stay on the entry. */
  const dropIfBlank = useCallback(() => {
    const current = drafts.state().draft?.lines.find((l) => l.key === line.key);
    if (current && isBlankLine(current, ctx.fields)) {
      drafts.update((d) => ({ ...d, lines: d.lines.filter((l) => l.key !== line.key) }));
    }
  }, [drafts, line.key, ctx.fields]);
  // The phone's own back button and gesture leave through here too.
  useEffect(() => navigation.addListener('beforeRemove', dropIfBlank), [navigation, dropIfBlank]);

  // Catalog suggestions for the typed name or barcode (from 2 characters), like the web.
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
    setScanMatches([]);
    setScanNote(null);
    setBarcodeMatches([]);
    setNameFocused(false);
    const filled = { ...line, ...suggestionPatch(suggestion) };
    patch(suggestionPatch(suggestion));
    chain.focus('count');
    const last = await client.lastInventory(suggestion.id).catch(() => null);
    patch(lastInventoryPatch(last, filled));
  }

  /** A typed barcode (under More details): offers the product that has it. */
  async function lookUpBarcode(code: string) {
    const text = code.trim();
    if (!text) return;
    const matches = await client.productsByBarcode(text).catch(() => []);
    setBarcodeMatches(matches.filter((m) => m.id !== line.productId));
  }

  /** A scanned barcode: the product that has it is picked; a new code is kept for a new product. */
  async function scanned(code: string) {
    setScanOpen(false);
    const text = code.trim();
    if (!text) return;
    const matches = await client.productsByBarcode(text).catch(() => []);
    if (matches.length === 1) {
      void pick(matches[0]);
      return;
    }
    if (matches.length > 1) {
      setScanNote(null);
      setScanMatches(matches.slice(0, 6));
      return;
    }
    patch({ barcode: text });
    setScanMatches([]);
    setScanNote(t('stockLine.scanNew', { code: text }));
  }

  const problems = lineProblems(line, ctx, basic);
  const errors = showErrors ? fieldErrors(problems, ctx.fields) : {};
  const unit = ctx.units.find((u) => u.uqc === line.baseUnit.toUpperCase());
  const packAllowed = !unit || unit.allowsUnitsPerPack || unit.sellUnitRule === 'PACK_ONLY';
  const options = useMemo(() => unitOptions(ctx.units), [ctx.units]);
  // The degree is asked only for a DEGREE item, as on the web.
  const verticalFields = ctx.fields.filter((f) => {
    const key = f.apiKey || f.key;
    if (key === 'companyName') return false;
    return key !== 'itemTypeDegree' || line.vertical.itemType === 'DEGREE';
  });
  const companyField = ctx.fields.find((f) => (f.apiKey || f.key) === 'companyName');
  const mrpInMore = ctx.pricing === 'retail';

  // "More details" opens by itself when something required in it is empty or wrong. It never
  // closes by itself: a field must not vanish while it is being filled.
  const hsnUnknown = hsnInfo !== null && !hsnInfo.known;
  const needsMore = problemsInMore(problems, ctx.pricing).length > 0 || hsnUnknown;
  const [autoMore, setAutoMore] = useState(!adding && needsMore);
  const named = line.name.trim() !== '';
  useEffect(() => {
    if (!nameFocused && named && needsMore) setAutoMore(true);
  }, [nameFocused, named, needsMore]);
  const moreOpen = showErrors && needsMore ? true : moreChoice ?? autoMore;

  const order = [
    'name',
    'count',
    'cost',
    'selling',
    'ptr',
    ...(mrpInMore ? [] : ['mrp']),
    'hsn',
    ...(mrpInMore ? ['mrp'] : []),
    'pack',
    'barcode',
    'company',
    ...verticalFields.map((f) => `v:${f.apiKey || f.key}`),
    'location',
  ];
  const chain = useFieldChain(order);

  // The server's amount for this line alone.
  const amountRequest = useMemo(() => linePreviewRequest(draft, line, ctx), [draft, line, ctx]);
  const { preview: linePreview, loading: amountLoading } = usePreview(amountRequest);
  const amount = linePreview
    ? linePreview.lines?.[0] ?? { taxable: linePreview.lineSubTotal, tax: linePreview.taxTotal }
    : null;

  /** Shows what is missing; true when the line can go on the bill as it is. */
  function check(): boolean {
    setShowErrors(true);
    if (problems.length === 0) return true;
    const messages = fieldErrors(problems, ctx.fields);
    // After the next draw, so a field under "More details" that just opened can be scrolled to.
    setTimeout(() => form.show(messages), 0);
    return false;
  }

  function back() {
    dropIfBlank();
    navigation.goBack();
  }

  function done() {
    if (isBlankLine(line, ctx.fields)) {
      back();
      return;
    }
    if (check()) navigation.goBack();
  }

  function saveAndNext() {
    if (isBlankLine(line, ctx.fields)) {
      check();
      chain.focus('name');
      return;
    }
    if (!check()) return;
    const next = emptyLine(ctx.fields);
    drafts.update((d) => ({ ...d, lines: [...d.lines, next] }));
    navigation.replace('StockLine', { key: next.key });
  }

  function removeThis() {
    remove(line.key);
    navigation.goBack();
  }

  const money = (v: string) => v.replace(/[^0-9.]/g, '');
  const listed = hsnInfo?.rates.map((r) => r.gstRate) ?? [];
  const listedText = listed.map((r) => `${r}%`).join(', ');
  const offList =
    listed.length > 0 && line.gstRate !== '' && !listed.includes(Number(line.gstRate));
  const shown = scanMatches.length > 0 ? scanMatches : suggestions;
  const moreSummary =
    dotJoin(
      hsn ? nb(t('stockLine.summaryHsn', { hsn })) : null,
      line.unitsPerPack ? nb(t('stockLine.summaryPack', { count: line.unitsPerPack })) : null,
      line.vertical.batchNo ? nb(t('sell.batch', { batch: line.vertical.batchNo })) : null,
    ) || t('stockLine.moreSummary');

  const mrpField = (
    <FormField
      label={mrpInMore ? t('stockLine.mrpOptional') : t('stockLine.mrp')}
      value={line.mrp}
      onChangeText={(v) => patch({ mrp: money(v) })}
      numeric="decimal"
      prefix={t('stock.rupee')}
      selectTextOnFocus
      error={errors.maximumRetailPrice}
      anchorRef={form.anchor('maximumRetailPrice')}
      {...chain.field('mrp')}
      testID="stock-line-mrp"
    />
  );
  const packField = packAllowed ? (
    <FormField
      label={t('stockLine.perPack')}
      value={line.unitsPerPack}
      onChangeText={(v) => patch({ unitsPerPack: v.replace(/[^0-9]/g, '') })}
      numeric="whole"
      helper={t('stockLine.perPackHelper', { unit: unitWord(line.baseUnit, ctx.units) })}
      {...chain.field('pack')}
      testID="stock-line-pack"
    />
  ) : null;

  return (
    <Screen
      title={adding ? t('stockLine.addTitle') : t('stockLine.editTitle')}
      onBack={back}
      backTestID="stock-line-back"
      scroll
      scrollRef={form.scrollRef}
      testID="stock-line"
      footer={
        <FieldRow shares={[1.9, 1]}>
          <SecondaryButton
            label={t('stockLine.saveNext')}
            onPress={saveAndNext}
            testID="stock-line-next"
          />
          <PrimaryButton label={t('common.done')} onPress={done} testID="stock-line-done" />
        </FieldRow>
      }
    >
      <View>
        <View style={{ flexDirection: 'row', gap: tokens.space.sm, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <FormField
              label={t('stockLine.name')}
              placeholder={t('stockLine.namePlaceholder')}
              value={line.name}
              onChangeText={(v) => {
                setScanMatches([]);
                patch({ name: v, productId: undefined });
              }}
              onFocus={() => setNameFocused(true)}
              onBlur={() => setNameFocused(false)}
              autoCapitalize="words"
              autoFocus={adding}
              error={errors.name}
              anchorRef={form.anchor('name')}
              {...chain.field('name')}
              testID="stock-line-name"
            />
          </View>
          <View style={{ paddingTop: SCAN_BUTTON_TOP }}>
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
        {shown.length > 0 ? (
          <View style={{ marginBottom: tokens.space.md }}>
            <Card flush testID="stock-line-suggestions">
              {shown.map((s, i) => (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityLabel={t('stockLine.useProduct', { name: s.name })}
                  onPress={() => void pick(s)}
                  style={{
                    paddingHorizontal: tokens.space.md,
                    paddingVertical: tokens.space.sm + 2,
                    borderBottomWidth: i === shown.length - 1 ? 0 : 1,
                    borderBottomColor: tokens.color.borderDefault,
                  }}
                  testID={`stock-line-suggestion-${s.id}`}
                >
                  <AppText>{s.name}</AppText>
                  {s.companyName || s.barcode ? (
                    <AppText variant="secondary" color="textSecondary">
                      {dotJoin(s.companyName, s.barcode)}
                    </AppText>
                  ) : null}
                </Pressable>
              ))}
            </Card>
          </View>
        ) : null}
        {line.productId ? (
          <AppText
            variant="secondary"
            color="success"
            style={{ marginBottom: tokens.space.md }}
            testID="stock-line-linked"
          >
            {t('stockLine.linked')}
          </AppText>
        ) : null}
        {scanNote && !line.productId ? (
          <View style={{ marginBottom: tokens.space.md }}>
            <Notice tone="info" title={scanNote} testID="stock-line-scan-new" />
          </View>
        ) : null}

        <FieldRow>
          <FormField
            label={t('stockLine.count')}
            value={line.count}
            onChangeText={(v) => patch({ count: v.replace(/[^0-9]/g, '') })}
            numeric="whole"
            selectTextOnFocus
            error={errors.count}
            helper={line.unitsPerPack ? t('stockLine.countInPacks') : undefined}
            anchorRef={form.anchor('count')}
            {...chain.field('count')}
            testID="stock-line-count"
          />
          <PickerField
            label={t('stockLine.unit')}
            value={unitName(line.baseUnit, ctx.units)}
            placeholder={t('stockLine.pickUnit')}
            onPress={() => setUnitOpen(true)}
            error={errors.baseUnit}
            anchorRef={form.anchor('baseUnit')}
            testID="stock-line-unit"
          />
        </FieldRow>

        <FieldRow>
          <FormField
            label={ctx.pricing === 'full' ? t('stockLine.pts') : t('stockLine.cost')}
            value={line.cost}
            onChangeText={(v) => patch({ cost: money(v) })}
            numeric="decimal"
            prefix={t('stock.rupee')}
            selectTextOnFocus
            error={errors.costPrice}
            anchorRef={form.anchor('costPrice')}
            {...chain.field('cost')}
            testID="stock-line-cost"
          />
          {ctx.pricing === 'full' ? (
            <FormField
              label={t('stockLine.ptr')}
              value={line.ptr}
              onChangeText={(v) => patch({ ptr: money(v) })}
              numeric="decimal"
              prefix={t('stock.rupee')}
              selectTextOnFocus
              error={errors.priceToRetail}
              anchorRef={form.anchor('priceToRetail')}
              {...chain.field('ptr')}
              testID="stock-line-ptr"
            />
          ) : (
            <FormField
              label={t('stockLine.selling')}
              value={line.selling}
              onChangeText={(v) => patch({ selling: money(v) })}
              numeric="decimal"
              prefix={t('stock.rupee')}
              selectTextOnFocus
              error={errors.sellingPrice}
              helper={ctx.pricing === 'simple' ? t('stockLine.optionalHelper') : undefined}
              anchorRef={form.anchor('sellingPrice')}
              {...chain.field('selling')}
              testID="stock-line-selling"
            />
          )}
        </FieldRow>
        {!mrpInMore && ctx.pricing === 'full' ? (
          <FieldRow>
            {mrpField}
            <View />
          </FieldRow>
        ) : null}

        {!basic ? (
          <View
            ref={form.anchor('sgst')}
            style={{ gap: tokens.space.sm, marginBottom: tokens.space.md }}
            testID="stock-line-gst-block"
          >
            <AppText variant="secondary" color="textSecondary">
              {t('stockLine.gst')}
            </AppText>
            <ChoiceChips
              choices={gstChoices(listed)}
              value={line.gstRate || null}
              onChange={(v) => patch({ gstRate: v })}
              label={t('stockLine.gst')}
              layout="scroll"
              testID="stock-line-gst"
            />
            {errors.sgst ? (
              <AppText
                variant="secondary"
                color="danger"
                accessibilityLiveRegion="polite"
                testID="stock-line-gst-error"
              >
                {errors.sgst}
              </AppText>
            ) : offList ? (
              <AppText variant="secondary" color="warning" testID="stock-line-gst-warning">
                {t('stockLine.gstNotListed', { hsn, rates: listedText, rate: line.gstRate })}
              </AppText>
            ) : listed.length > 0 ? (
              <AppText variant="secondary" color="textSecondary" testID="stock-line-gst-listed">
                {t('stockLine.gstListed', { hsn, rates: listedText })}
              </AppText>
            ) : null}
          </View>
        ) : null}

        <Collapsible
          title={t('stockLine.more')}
          summary={moreSummary}
          open={moreOpen}
          onToggle={setMoreChoice}
          testID="stock-line-more"
        >
          {!basic ? (
            <>
              <FormField
                label={t('stockLine.hsn')}
                value={line.hsn}
                onChangeText={(v) => patch({ hsn: sanitizeHsn(v) })}
                numeric="whole"
                error={errors.hsn}
                helper={hsnDescription(hsnInfo?.description) ?? t('stockLine.hsnHelper')}
                anchorRef={form.anchor('hsn')}
                {...chain.field('hsn')}
                testID="stock-line-hsn"
              />
              {hsnUnknown ? (
                <View style={{ marginBottom: tokens.space.md }}>
                  <Notice
                    tone="warning"
                    title={t('stockLine.hsnUnknown', { hsn })}
                    testID="stock-line-hsn-unknown"
                  />
                </View>
              ) : null}
            </>
          ) : null}
          {mrpInMore && packField ? (
            <FieldRow>
              {mrpField}
              {packField}
            </FieldRow>
          ) : mrpInMore ? (
            mrpField
          ) : (
            packField
          )}
          <FormField
            label={t('stockLine.barcode')}
            value={line.barcode}
            onChangeText={(v) => patch({ barcode: v })}
            onBlur={() => void lookUpBarcode(line.barcode)}
            autoCapitalize="characters"
            {...chain.field('barcode')}
            testID="stock-line-barcode"
          />
          {barcodeMatches.length > 0 ? (
            <View style={{ marginBottom: tokens.space.md }}>
              <Notice
                tone="info"
                title={t('stockLine.barcodeFound', { name: barcodeMatches[0].name })}
                line={
                  barcodeMatches.length > 1
                    ? t('stockLine.barcodeMore', { count: barcodeMatches.length - 1 })
                    : undefined
                }
                action={{
                  label: t('stockLine.useIt'),
                  onPress: () => void pick(barcodeMatches[0]),
                }}
                testID="stock-line-barcode-found"
              />
            </View>
          ) : null}
          <FormField
            label={
              companyField?.label
                ? fieldLabel(companyField, companyField.label)
                : t('stockLine.company')
            }
            value={line.companyName}
            onChangeText={(v) => patch({ companyName: v })}
            autoCapitalize="words"
            error={errors.companyName}
            anchorRef={form.anchor('companyName')}
            {...chain.field('company')}
            testID="stock-line-company"
          />
          {verticalFields.map((field) => {
            const key = field.apiKey || field.key;
            return (
              <VerticalField
                key={field.key}
                field={field}
                value={line.vertical[key] ?? ''}
                error={errors[key]}
                anchorRef={form.anchor(key)}
                chainProps={chain.field(`v:${key}`)}
                onChange={(v) => setVertical(key, v)}
                onPickDate={() => setDateField(field)}
                onPickEnum={() => setEnumField(field)}
              />
            );
          })}
          <FormField
            label={t('stockLine.location')}
            value={line.location}
            onChangeText={(v) => patch({ location: v })}
            helper={t('stockLine.locationHelper')}
            {...chain.field('location')}
            testID="stock-line-location"
          />
        </Collapsible>

        <LineExtrasCard
          line={line}
          ctx={ctx}
          estimate={draft.mode === 'estimate'}
          onChange={(extras) => patch({ extras })}
        />

        <View
          style={{
            marginTop: tokens.space.md,
            paddingTop: tokens.space.md,
            borderTopWidth: 1,
            borderTopColor: tokens.color.borderDefault,
            gap: tokens.space.xs,
          }}
          testID="stock-line-amount"
        >
          {amount ? (
            <>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  columnGap: tokens.space.md,
                }}
              >
                <AppText color="textSecondary">
                  {basic ? t('stockLine.amount') : t('stockLine.amountBeforeGst')}
                </AppText>
                <AppText
                  variant="heading"
                  align="right"
                  style={{ marginLeft: 'auto', opacity: amountLoading ? 0.5 : 1 }}
                  testID="stock-line-amount-value"
                >
                  {rupees(amount.taxable)}
                </AppText>
              </View>
              {!basic ? (
                <AppText
                  variant="secondary"
                  color="textSecondary"
                  align="right"
                  testID="stock-line-amount-gst"
                >
                  {t('stock.linePlusGst', { amount: rupees(amount.tax) })}
                </AppText>
              ) : null}
            </>
          ) : (
            <AppText variant="secondary" color="textSecondary" testID="stock-line-amount-hint">
              {t('stockLine.amountHint')}
            </AppText>
          )}
        </View>

        {!adding ? (
          <View style={{ marginTop: tokens.space.md }}>
            <TextButton
              label={t('stockLine.remove')}
              icon="trash"
              onPress={removeThis}
              testID="stock-line-remove"
            />
          </View>
        ) : null}
      </View>

      <ScanCodeSheet
        visible={scanOpen}
        title={t('stockLine.scanBarcode')}
        onCode={(code) => void scanned(code)}
        onCancel={() => setScanOpen(false)}
        testID="stock-line-scan-sheet"
      />
      <OptionSheet
        visible={unitOpen}
        title={t('stockLine.unit')}
        options={options}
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
        title={dateField ? sentenceCase(dateField.label || '') || t('stockLine.date') : ''}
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
        title={sentenceCase(enumField?.label || '')}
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

/** Lines the scan button up with the search box (which has its label above it). */
const SCAN_BUTTON_TOP = 26;

/** `NORMAL` → `Normal`, `kg` stays `kg`. */
export function enumLabel(value: string): string {
  if (value === value.toUpperCase() && /[A-Z]/.test(value)) {
    return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');
  }
  return value;
}

/** The server's label in sentence case, marked optional when the field is. */
export function fieldLabel(field: Pick<SchemaField, 'required'>, label: string): string {
  const text = sentenceCase(label);
  return field.required ? text : `${text} ${t('stockLine.optional')}`;
}

function VerticalField({
  field,
  value,
  error,
  anchorRef,
  chainProps,
  onChange,
  onPickDate,
  onPickEnum,
}: {
  field: SchemaField;
  value: string;
  error?: string;
  anchorRef: (view: View | null) => void;
  chainProps: FieldChainProps;
  onChange: (v: string) => void;
  onPickDate: () => void;
  onPickEnum: () => void;
}) {
  const { tokens } = useTheme();
  const key = field.apiKey || field.key;
  const label = fieldLabel(field, field.label || key);
  if (field.type === 'date') {
    return (
      <PickerField
        label={label}
        value={value ? dayLabel(value) : ''}
        placeholder={t('stockLine.pickDate')}
        icon="calendar"
        onPress={onPickDate}
        error={error}
        anchorRef={anchorRef}
        testID={`stock-line-field-${key}`}
      />
    );
  }
  if (field.type === 'enum' || field.type === 'boolean' || key === 'sellDirect') {
    const values = field.values && field.values.length > 0 ? field.values : ['no', 'yes'];
    if (values.length <= 3) {
      return (
        <View ref={anchorRef} style={{ marginBottom: tokens.space.md, gap: tokens.space.sm }}>
          <AppText variant="secondary" color="textSecondary">
            {label}
          </AppText>
          <ChoiceChips
            choices={values.map((v) => ({ value: v, label: enumLabel(v) }))}
            value={value || null}
            onChange={onChange}
            label={label}
            layout="fill"
            testID={`stock-line-field-${key}`}
          />
          {error ? (
            <AppText variant="secondary" color="danger" accessibilityLiveRegion="polite">
              {error}
            </AppText>
          ) : null}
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
        anchorRef={anchorRef}
        testID={`stock-line-field-${key}`}
      />
    );
  }
  const numeric = field.type === 'number' || field.type === 'money';
  return (
    <FormField
      label={label}
      value={value}
      onChangeText={onChange}
      numeric={numeric ? 'decimal' : undefined}
      maxLength={field.validation?.maxLength ?? undefined}
      error={error}
      anchorRef={anchorRef}
      {...chainProps}
      testID={`stock-line-field-${key}`}
    />
  );
}
