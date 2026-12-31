/**
 * Add stock (the web's Product Entry), one screen for a phone: the vendor, the bill number and
 * date, the products on the bill (each opens its own screen), an optional bill-photo scan that
 * fills the products, charges and discount, the server's totals, and how the vendor was paid.
 * The same screen edits an entry estimate (no payment; Save / Lock) and turns an estimate into a
 * bill. Everything typed is kept on the phone until it is saved.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import type { ChargeGst, TaxTreatment } from '../../api/contracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  ChoiceChips,
  ConfirmSheet,
  DateSheet,
  dayLabel,
  FormField,
  Icon,
  IconButton,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SkeletonList,
  TextButton,
  type Choice,
  type Option,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { addDays } from '../../lib/today';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { preparePages } from './billPhotos';
import { expoPhotoEncoder, pickBillPhotos } from './expoBillPhotos';
import { draftProblemText } from './problemText';
import { useDraftContext } from './stockContext';
import { useStockDraft } from './StockDraftContext';
import {
  draftProblems,
  draftToBulk,
  draftToEstimate,
  draftToPreview,
  emptyDraft,
  emptyLine,
  lineProblems,
  num,
  parsedToLines,
  type DraftContext,
  type DraftLine,
  type StockDraft,
} from './stockDraft';
import { usePreview } from './usePreview';

const TREATMENTS: readonly Choice<'NONE' | TaxTreatment>[] = [
  { value: 'NONE', label: t('stock.treatmentUnsure') },
  { value: 'EXCLUSIVE', label: t('stock.treatmentExclusive') },
  { value: 'INCLUSIVE', label: t('stock.treatmentInclusive') },
];

const PAYMENTS: readonly Choice<StockDraft['payment']>[] = [
  { value: 'CASH', label: t('stock.payCash') },
  { value: 'ONLINE', label: t('stock.payOnline') },
  { value: 'CREDIT', label: t('stock.payLater') },
  { value: 'PART_CASH', label: t('stock.payPart') },
];

const ESTIMATE_GST: readonly Choice<'no' | 'yes'>[] = [
  { value: 'no', label: t('stock.estimateNoGst') },
  { value: 'yes', label: t('stock.estimateWithGst') },
];

/** GST choices for a delivery or other charge (`ChargeGst`). */
export const CHARGE_GST_OPTIONS: readonly Option[] = [
  { value: 'NONE', label: t('stock.chargeGstNone') },
  { value: 'ITEM_RATES', label: t('stock.chargeGstItems') },
  { value: 'FIXED:5', label: t('stock.chargeGstRate', { rate: 5 }) },
  { value: 'FIXED:12', label: t('stock.chargeGstRate', { rate: 12 }) },
  { value: 'FIXED:18', label: t('stock.chargeGstRate', { rate: 18 }) },
  { value: 'FIXED:28', label: t('stock.chargeGstRate', { rate: 28 }) },
  { value: 'FIXED:40', label: t('stock.chargeGstRate', { rate: 40 }) },
  { value: 'OFF_INVOICE', label: t('stock.chargeGstOff'), line: t('stock.chargeGstOffLine') },
];

export function chargeGstValue(gst: ChargeGst | null): string {
  if (!gst) return 'NONE';
  return gst.mode === 'FIXED' ? `FIXED:${gst.ratePct ?? ''}` : gst.mode;
}

export function chargeGstOf(value: string): ChargeGst {
  if (value.startsWith('FIXED:')) return { mode: 'FIXED', ratePct: Number(value.slice(6)) };
  return { mode: value as ChargeGst['mode'] };
}

type Busy = null | 'scan' | 'save' | 'lock';

export function StockEntryScreen() {
  const navigation = useNavigation<RootNavigation>();
  const shopData = useShopData();
  const { drafts, state } = useStockDraft();
  const ctx = useDraftContext(shopData.state.status === 'ready' ? shopData.state.data : null);

  // A new entry when there is none to continue.
  useEffect(() => {
    if (!state.restoring && !state.draft && ctx) drafts.start(emptyDraft('bill', ctx.today));
  }, [state.restoring, state.draft, ctx, drafts]);

  const [saved, setSaved] = useState<Saved | null>(null);
  const { tokens } = useTheme();

  const back = () => navigation.goBack();
  if (saved) {
    return (
      <Screen
        title={t('stock.savedTitle')}
        onBack={back}
        testID="stock-saved"
        footer={
          <View style={{ gap: tokens.space.sm }}>
            <PrimaryButton
              label={t('stock.addMore')}
              icon="plus"
              onPress={() => setSaved(null)}
              testID="stock-add-more"
            />
            <SecondaryButton label={t('common.done')} onPress={back} testID="stock-done" />
          </View>
        }
      >
        <Card>
          <View style={{ alignItems: 'center', gap: tokens.space.sm }}>
            <Icon name="check" size={56} color="success" />
            <AppText variant="title" align="center">
              {t('stock.savedLine', { count: saved.count })}
            </AppText>
            <AppText color="textSecondary" align="center">
              {t('stock.savedTotal', { amount: rupees(saved.total) })}
            </AppText>
          </View>
        </Card>
      </Screen>
    );
  }
  if (shopData.state.status === 'failed') {
    const text = errorText(shopData.state.error);
    return (
      <Screen title={t('stock.title')} onBack={back} testID="stock">
        <Notice
          tone="danger"
          title={text.title}
          line={text.line}
          action={{ label: t('common.retry'), icon: 'refresh', onPress: shopData.reload }}
          testID="stock-shop-error"
        />
      </Screen>
    );
  }
  if (!ctx || !state.draft) {
    return (
      <Screen title={t('stock.title')} onBack={back} testID="stock">
        <SkeletonList rows={4} testID="stock-loading" />
      </Screen>
    );
  }
  return <StockEntryForm draft={state.draft} ctx={ctx} onSaved={setSaved} />;
}

interface Saved {
  count: number;
  total: number;
}

function StockEntryForm({
  draft,
  ctx,
  onSaved,
}: {
  draft: StockDraft;
  ctx: DraftContext;
  onSaved: (saved: Saved) => void;
}) {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { drafts } = useStockDraft();
  const { tokens } = useTheme();
  const [dateOpen, setDateOpen] = useState(false);
  const [photoSource, setPhotoSource] = useState(false);
  const [gstSheet, setGstSheet] = useState<null | 'shipping' | 'other'>(null);
  const [chargesOpen, setChargesOpen] = useState(
    [draft.shipping, draft.other, draft.discount, draft.roundOff].some((v) => v !== ''),
  );
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [triedSave, setTriedSave] = useState(false);

  const estimate = draft.mode === 'estimate';
  const basic = estimate && !draft.withGst;
  const previewRequest = useMemo(() => draftToPreview(draft, ctx), [draft, ctx]);
  const { preview, loading, error: previewError } = usePreview(previewRequest);
  const problems = draftProblems(draft, ctx, preview);
  const update = (patch: Partial<StockDraft>) => drafts.update((d) => ({ ...d, ...patch }));

  function addLine() {
    const line = emptyLine(ctx.fields);
    drafts.update((d) => ({ ...d, lines: [...d.lines, line] }));
    navigation.navigate('StockLine', { key: line.key });
  }

  function removeLine(key: string) {
    drafts.update((d) => ({ ...d, lines: d.lines.filter((l) => l.key !== key) }));
  }

  async function scanBill(source: 'camera' | 'gallery') {
    setPhotoSource(false);
    setFailure(null);
    setNotice(null);
    const picked = await pickBillPhotos(source);
    if (picked.kind === 'denied') {
      setNotice(t('stock.cameraDenied'));
      return;
    }
    if (picked.kind === 'cancelled') return;
    setBusy('scan');
    try {
      const pages = await preparePages(picked.photos, expoPhotoEncoder);
      if (pages.kind !== 'ready') {
        setNotice(pages.kind === 'tooMany' ? t('stock.scanTooMany') : t('stock.scanTooBig'));
        return;
      }
      const parsed = await client.parseBillPhotos(pages.pages);
      const lines = parsedToLines(parsed, ctx);
      if (lines.length === 0) {
        setNotice(t('stock.scanNothing'));
        return;
      }
      drafts.update((d) => ({ ...d, lines: [...d.lines, ...lines] }));
      setNotice(t('stock.scanFound', { count: lines.length }));
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  async function saveBill() {
    setTriedSave(true);
    if (problems.length > 0 || !preview) return;
    setBusy('save');
    setFailure(null);
    try {
      const answer = await client.addStock(draftToBulk(draft, ctx, preview));
      if (draft.estimateId && answer.vendorPurchaseInvoiceId) {
        // The web does this too, and does not undo the stock when it fails.
        await client
          .markEntryEstimateConverted(draft.estimateId, answer.vendorPurchaseInvoiceId)
          .catch((error: unknown) => console.warn('[stock] mark converted', error));
      }
      onSaved({
        count: answer.createdCount ?? answer.totalCreated ?? answer.items.length,
        total: preview.invoiceTotal,
      });
      await drafts.clear();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  async function saveEstimate(lock: boolean) {
    setTriedSave(true);
    if (draft.lines.length === 0) {
      setNotice(t('stockProblem.noLines'));
      return;
    }
    if (lock && draft.withGst && !draft.vendor) {
      setNotice(t('stock.lockNeedsVendor'));
      return;
    }
    setBusy(lock ? 'lock' : 'save');
    setFailure(null);
    try {
      const saved = await client.saveEntryEstimate(
        draft.estimateId,
        draftToEstimate(draft, ctx, preview),
      );
      if (lock) await client.lockEntryEstimate(saved.id);
      await drafts.clear();
      navigation.replace('EntryEstimates');
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(null);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  const title = estimate
    ? draft.estimateNo
      ? t('stock.estimateTitle', { number: draft.estimateNo })
      : t('stock.newEstimateTitle')
    : draft.estimateId
    ? t('stock.convertTitle', { number: draft.estimateNo ?? '' })
    : t('stock.title');
  const vendorError =
    triedSave && !draft.vendor && (!estimate || draft.withGst)
      ? t('stockProblem.vendor')
      : undefined;

  return (
    <Screen
      title={title}
      onBack={() => navigation.goBack()}
      backTestID="stock-back"
      scroll
      testID="stock"
      footer={
        estimate ? (
          <View style={{ gap: tokens.space.sm }}>
            <PrimaryButton
              label={t('stock.saveEstimate')}
              onPress={() => void saveEstimate(false)}
              loading={busy === 'save'}
              disabled={busy !== null}
              testID="stock-save-estimate"
            />
            <SecondaryButton
              label={t('stock.lockEstimate')}
              icon="lock"
              onPress={() => void saveEstimate(true)}
              disabled={busy !== null}
              testID="stock-lock-estimate"
            />
          </View>
        ) : (
          <PrimaryButton
            label={
              preview
                ? t('stock.saveWithTotal', { amount: rupees(preview.invoiceTotal) })
                : t('stock.save')
            }
            onPress={() => void saveBill()}
            loading={busy === 'save'}
            disabled={busy !== null || draft.lines.length === 0}
            testID="stock-save"
          />
        )
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="stock-error"
          />
        ) : null}
        {notice ? <Notice tone="info" title={notice} testID="stock-notice" /> : null}
        {triedSave && problems.length > 0 && !estimate ? (
          <Notice
            tone="warning"
            title={t('stock.fixFirst')}
            line={problems.map(draftProblemText).join(' ')}
            testID="stock-problems"
          />
        ) : null}

        <PickerField
          label={t('stock.vendor')}
          value={draft.vendor?.name ?? ''}
          placeholder={t('stock.pickVendor')}
          icon="vendor"
          onPress={() => navigation.navigate('VendorPicker')}
          error={vendorError}
          testID="stock-vendor"
        />
        <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
          <View style={{ flex: 1 }}>
            <FormField
              label={t('stock.invoiceNo')}
              value={draft.invoiceNo}
              onChangeText={(v) => update({ invoiceNo: v })}
              autoCapitalize="characters"
              helper={t('stock.invoiceNoHelper')}
              testID="stock-invoice-no"
            />
          </View>
          <View style={{ flex: 1 }}>
            <PickerField
              label={t('stock.invoiceDate')}
              value={dayLabel(draft.invoiceDate)}
              placeholder=""
              icon="calendar"
              onPress={() => setDateOpen(true)}
              testID="stock-date"
            />
          </View>
        </View>

        {estimate ? (
          <View style={{ gap: tokens.space.sm }}>
            <AppText variant="secondary" color="textSecondary">
              {t('stock.estimateGst')}
            </AppText>
            <ChoiceChips
              choices={ESTIMATE_GST}
              value={draft.withGst ? 'yes' : 'no'}
              onChange={(v) => update({ withGst: v === 'yes' })}
              label={t('stock.estimateGst')}
              testID="stock-estimate-gst"
            />
          </View>
        ) : null}
        {!basic ? (
          <View style={{ gap: tokens.space.sm }}>
            <AppText variant="secondary" color="textSecondary">
              {t('stock.treatment')}
            </AppText>
            <ChoiceChips
              choices={TREATMENTS}
              value={draft.taxTreatment ?? 'NONE'}
              onChange={(v) =>
                update({ taxTreatment: v === 'NONE' ? null : v, confirmConflict: false })
              }
              label={t('stock.treatment')}
              testID="stock-treatment"
            />
          </View>
        ) : null}

        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <AppText variant="heading" accessibilityRole="header">
            {t('stock.products', { count: draft.lines.length })}
          </AppText>
          {busy === 'scan' ? (
            <ActivityIndicator
              color={tokens.color.brand}
              accessibilityLabel={t('stock.scanReading')}
            />
          ) : null}
        </View>
        {busy === 'scan' ? (
          <Notice tone="info" title={t('stock.scanReading')} testID="stock-scanning" />
        ) : null}
        {draft.lines.length > 0 ? (
          <Card flush testID="stock-lines">
            {draft.lines.map((line, i) => (
              <LineRow
                key={line.key}
                line={line}
                ctx={ctx}
                basic={basic}
                last={i === draft.lines.length - 1}
                showProblems={triedSave}
                onOpen={() => navigation.navigate('StockLine', { key: line.key })}
                onRemove={() => removeLine(line.key)}
                index={i}
              />
            ))}
          </Card>
        ) : (
          <AppText color="textSecondary">{t('stock.noProducts')}</AppText>
        )}
        <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
          <View style={{ flex: 1 }}>
            <SecondaryButton
              label={t('stock.addProduct')}
              icon="plus"
              onPress={addLine}
              disabled={busy !== null}
              testID="stock-add-line"
            />
          </View>
          <View style={{ flex: 1 }}>
            <SecondaryButton
              label={t('stock.scanBill')}
              icon="camera"
              onPress={() => setPhotoSource(true)}
              disabled={busy !== null}
              testID="stock-scan-bill"
            />
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: chargesOpen }}
          onPress={() => setChargesOpen((o) => !o)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: 48,
            gap: tokens.space.sm,
          }}
          testID="stock-charges-toggle"
        >
          <AppText variant="heading" style={{ flex: 1 }}>
            {t('stock.charges')}
          </AppText>
          <Icon name={chargesOpen ? 'monthBack' : 'chevron'} size={20} color="textSecondary" />
        </Pressable>
        {chargesOpen ? (
          <View testID="stock-charges">
            <ChargeRow
              label={t('stock.shipping')}
              value={draft.shipping}
              gst={draft.shippingGst}
              basic={basic}
              onValue={(v) => update({ shipping: v })}
              onGst={() => setGstSheet('shipping')}
              testID="stock-shipping"
            />
            <ChargeRow
              label={t('stock.otherCharges')}
              value={draft.other}
              gst={draft.otherGst}
              basic={basic}
              onValue={(v) => update({ other: v })}
              onGst={() => setGstSheet('other')}
              testID="stock-other"
            />
            <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
              <View style={{ flex: 1 }}>
                <FormField
                  label={t('stock.discount')}
                  value={draft.discount}
                  onChangeText={(v) => update({ discount: v })}
                  keyboardType="decimal-pad"
                  testID="stock-discount"
                />
              </View>
              <View style={{ flex: 1 }}>
                <FormField
                  label={t('stock.roundOff')}
                  value={draft.roundOff}
                  onChangeText={(v) => update({ roundOff: v })}
                  keyboardType="numbers-and-punctuation"
                  testID="stock-round-off"
                />
              </View>
            </View>
          </View>
        ) : null}

        <Card testID="stock-totals">
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <AppText variant="heading">{t('stock.totals')}</AppText>
            {loading ? (
              <ActivityIndicator
                color={tokens.color.brand}
                accessibilityLabel={t('common.loading')}
              />
            ) : null}
          </View>
          {preview ? (
            <>
              <TotalLine label={t('stock.quantity')} value={String(preview.totalQuantity ?? 0)} />
              <TotalLine label={t('stock.beforeTax')} value={rupees(preview.lineSubTotal)} />
              <TotalLine label={t('stock.gst')} value={rupees(preview.taxTotal)} />
              <TotalLine
                label={t('stock.total')}
                value={rupees(preview.invoiceTotal)}
                strong
                testID="stock-total"
              />
            </>
          ) : previewError ? (
            <AppText color="danger" testID="stock-preview-error">
              {errorText(previewError).title}
            </AppText>
          ) : (
            <AppText color="textSecondary">{t('stock.totalsHint')}</AppText>
          )}
        </Card>
        {preview?.taxTreatmentConflict ? (
          <Notice
            tone="warning"
            title={preview.taxTreatmentConflict}
            line={draft.confirmConflict ? t('stock.conflictConfirmed') : t('stock.conflictLine')}
            action={
              draft.confirmConflict
                ? undefined
                : {
                    label: t('stock.conflictConfirm'),
                    icon: 'check',
                    onPress: () => update({ confirmConflict: true }),
                  }
            }
            testID="stock-conflict"
          />
        ) : null}

        {!estimate ? (
          <View style={{ gap: tokens.space.sm }}>
            <AppText variant="heading" accessibilityRole="header">
              {t('stock.payment')}
            </AppText>
            <ChoiceChips
              choices={PAYMENTS}
              value={draft.payment}
              onChange={(v) => update({ payment: v })}
              label={t('stock.payment')}
              testID="stock-payment"
            />
            {draft.payment === 'PART_CASH' ? (
              <FormField
                label={t('stock.paidNow')}
                value={draft.partPaid}
                onChangeText={(v) => update({ partPaid: v })}
                keyboardType="decimal-pad"
                helper={
                  preview
                    ? t('stock.restOnCredit', {
                        amount: rupees(
                          Math.max(0, preview.invoiceTotal - (num(draft.partPaid) ?? 0)),
                        ),
                      })
                    : undefined
                }
                testID="stock-paid-now"
              />
            ) : (
              <AppText variant="secondary" color="textSecondary">
                {draft.payment === 'CREDIT' ? t('stock.payLaterLine') : t('stock.paidFullLine')}
              </AppText>
            )}
          </View>
        ) : null}

        <TextButton
          label={estimate ? t('stock.discardEstimateDraft') : t('stock.discard')}
          onPress={() => setConfirmDiscard(true)}
          testID="stock-discard"
        />
      </View>

      <DateSheet
        visible={dateOpen}
        title={t('stock.invoiceDate')}
        value={draft.invoiceDate}
        min={addDays(ctx.today, -30)}
        max={addDays(ctx.today, 30)}
        today={ctx.today}
        onDone={(day) => {
          setDateOpen(false);
          update({ invoiceDate: day });
        }}
        onCancel={() => setDateOpen(false)}
        testID="stock-date-sheet"
      />
      <OptionSheet
        visible={photoSource}
        title={t('stock.scanBill')}
        options={[
          { value: 'camera', label: t('stock.photoCamera'), line: t('stock.photoCameraLine') },
          { value: 'gallery', label: t('stock.photoGallery'), line: t('stock.photoGalleryLine') },
        ]}
        value={null}
        onPick={(v) => void scanBill(v as 'camera' | 'gallery')}
        onCancel={() => setPhotoSource(false)}
        testID="stock-photo-source"
      />
      <OptionSheet
        visible={gstSheet !== null}
        title={t('stock.chargeGst')}
        options={CHARGE_GST_OPTIONS}
        value={chargeGstValue(gstSheet === 'shipping' ? draft.shippingGst : draft.otherGst)}
        onPick={(v) => {
          update(
            gstSheet === 'shipping'
              ? { shippingGst: chargeGstOf(v) }
              : { otherGst: chargeGstOf(v) },
          );
          setGstSheet(null);
        }}
        onCancel={() => setGstSheet(null)}
        testID="stock-charge-gst"
      />
      <ConfirmSheet
        visible={confirmDiscard}
        question={t('stock.discardQuestion')}
        explanation={t('stock.discardExplanation')}
        confirmLabel={t('stock.discardConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setConfirmDiscard(false);
          void drafts.clear().then(() => navigation.goBack());
        }}
        onCancel={() => setConfirmDiscard(false)}
        testID="stock-discard-sheet"
      />
    </Screen>
  );
}

function LineRow({
  line,
  ctx,
  basic,
  last,
  showProblems,
  onOpen,
  onRemove,
  index,
}: {
  line: DraftLine;
  ctx: DraftContext;
  basic: boolean;
  last: boolean;
  showProblems: boolean;
  onOpen: () => void;
  onRemove: () => void;
  index: number;
}) {
  const { tokens } = useTheme();
  const problems = lineProblems(line, ctx, basic);
  const count = num(line.count) ?? 0;
  const cost = num(line.cost);
  const parts = [
    t('stock.lineCount', { count, price: rupees(cost) }),
    !basic && line.gstRate ? t('stock.lineGst', { rate: line.gstRate }) : null,
    line.vertical.batchNo ? t('sell.batch', { batch: line.vertical.batchNo }) : null,
  ].filter(Boolean);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: tokens.color.borderDefault,
      }}
      testID={`stock-line-${index}`}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${line.name || t('stock.newProduct')}. ${parts.join(', ')}`}
        onPress={onOpen}
        style={({ pressed }) => ({
          flex: 1,
          padding: tokens.space.md,
          opacity: pressed ? 0.85 : 1,
        })}
        testID={`stock-line-${index}-open`}
      >
        <AppText>{line.name || t('stock.newProduct')}</AppText>
        <AppText variant="secondary" color="textSecondary">
          {parts.join(' · ')}
        </AppText>
        {problems.length > 0 && (showProblems || line.name !== '') ? (
          <View style={{ flexDirection: 'row', gap: tokens.space.xs, alignItems: 'center' }}>
            <Icon name="warning" size={14} color="warning" />
            <AppText variant="secondary" color="warning" testID={`stock-line-${index}-problem`}>
              {t('stock.lineNeedsWork', { count: problems.length })}
            </AppText>
          </View>
        ) : null}
      </Pressable>
      <IconButton
        icon="trash"
        size={20}
        color="danger"
        label={t('stock.removeLine', { name: line.name || t('stock.newProduct') })}
        onPress={onRemove}
        testID={`stock-line-${index}-remove`}
      />
    </View>
  );
}

function ChargeRow({
  label,
  value,
  gst,
  basic,
  onValue,
  onGst,
  testID,
}: {
  label: string;
  value: string;
  gst: ChargeGst | null;
  basic: boolean;
  onValue: (v: string) => void;
  onGst: () => void;
  testID: string;
}) {
  const { tokens } = useTheme();
  const gstLabel = CHARGE_GST_OPTIONS.find((o) => o.value === chargeGstValue(gst))?.label ?? '';
  return (
    <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
      <View style={{ flex: 1 }}>
        <FormField
          label={label}
          value={value}
          onChangeText={onValue}
          keyboardType="decimal-pad"
          testID={testID}
        />
      </View>
      {!basic ? (
        <View style={{ flex: 1 }}>
          <PickerField
            label={t('stock.chargeGst')}
            value={gstLabel}
            placeholder=""
            onPress={onGst}
            testID={`${testID}-gst`}
          />
        </View>
      ) : null}
    </View>
  );
}

function TotalLine({
  label,
  value,
  strong = false,
  testID,
}: {
  label: string;
  value: string;
  strong?: boolean;
  testID?: string;
}) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: tokens.space.xs,
      }}
    >
      <AppText
        color={strong ? 'textPrimary' : 'textSecondary'}
        variant={strong ? 'heading' : 'body'}
      >
        {label}
      </AppText>
      <AppText variant={strong ? 'heading' : 'body'} testID={testID}>
        {value}
      </AppText>
    </View>
  );
}
