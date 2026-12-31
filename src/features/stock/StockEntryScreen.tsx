/**
 * Add stock (the web's Product Entry), built for a phone. One header card holds the vendor and,
 * on its second line, the bill number and date (edited in a small sheet; the date starts as
 * today). The products are the screen: each row shows the name, "24 pieces × ₹ 22.00 · GST 18%"
 * and the server's amount for the line; a tap opens it. "Prices on this bill", "Charges and
 * discount" and "Paid" are one row each that shows the current answer and opens a sheet. A pinned
 * bar shows the count, the server's total and Save, and says in words what is still missing.
 * Scan bill photo and Throw away live under the top bar's more action.
 *
 * The same screen edits an entry estimate (no payment; Save, with Lock under more) and turns an
 * estimate into a bill. Everything typed is kept on the phone until it is saved. The phone never
 * adds up a bill: every amount on this screen is from the server's preview.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import type { ChargeGst, PurchasePreviewLine, TaxTreatment } from '../../api/contracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  BottomSheet,
  Card,
  ChoiceChips,
  ConfirmSheet,
  DateSheet,
  dayLabel,
  FieldRow,
  FormField,
  Icon,
  ListCard,
  ListRow,
  moreAction,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  Screen,
  SkeletonList,
  SummaryBar,
  talkbackLabel,
  MIN_TOUCH,
  type Choice,
  type IconName,
  type Option,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';
import { addDays } from '../../lib/today';
import type { RootNavigation } from '../../navigation/routes';
import { typeScale, useTheme } from '../../theme';
import { preparePages } from './billPhotos';
import { expoPhotoEncoder, pickBillPhotos } from './expoBillPhotos';
import { unitWord } from './lineText';
import { draftProblemText } from './problemText';
import { useDraftContext } from './stockContext';
import { UNDO_MS, useRemovedLine, useStockDraft } from './StockDraftContext';
import {
  draftProblems,
  draftToBulk,
  draftToEstimate,
  draftToPreview,
  emptyDraft,
  emptyLine,
  lineAmounts,
  lineProblems,
  num,
  parsedToLines,
  previewLineKeys,
  type DraftContext,
  type DraftLine,
  type StockDraft,
} from './stockDraft';
import { asBillDraft } from './estimateBill';
import { StockSaved, type SavedStock } from './StockSaved';
import { usePreview } from './usePreview';

const TREATMENTS: readonly Option[] = [
  {
    value: 'EXCLUSIVE',
    label: t('stock.treatmentExclusive'),
    line: t('stock.treatmentExclusiveLine'),
  },
  {
    value: 'INCLUSIVE',
    label: t('stock.treatmentInclusive'),
    line: t('stock.treatmentInclusiveLine'),
  },
  { value: 'NONE', label: t('stock.treatmentUnsure'), line: t('stock.treatmentUnsureLine') },
];

const PAID_NOW: readonly Choice<StockDraft['payment']>[] = [
  { value: 'CASH', label: t('stock.payCash') },
  { value: 'ONLINE', label: t('stock.payOnline') },
];

const PAID_LATER: readonly Choice<StockDraft['payment']>[] = [
  { value: 'CREDIT', label: t('stock.payLater') },
  { value: 'PART_CASH', label: t('stock.payPart') },
];

const PAYMENT_LABEL: Record<StockDraft['payment'], string> = {
  CASH: t('stock.payCash'),
  ONLINE: t('stock.payOnline'),
  CREDIT: t('stock.payLater'),
  PART_CASH: t('stock.payPart'),
};

const ESTIMATE_GST: readonly Option[] = [
  { value: 'no', label: t('stock.estimateNoGst'), line: t('stock.estimateNoGstLine') },
  { value: 'yes', label: t('stock.estimateWithGst'), line: t('stock.estimateWithGstLine') },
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

  const back = () => navigation.goBack();
  if (saved) return <StockSaved saved={saved} onBack={back} onAddMore={() => setSaved(null)} />;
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

type Saved = SavedStock;

type Sheet = null | 'bill' | 'charges' | 'payment' | 'treatment' | 'estimateGst' | 'more';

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
  const { removed, undo, dismiss } = useRemovedLine();
  const { tokens } = useTheme();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [photoSource, setPhotoSource] = useState(false);
  const [gstSheet, setGstSheet] = useState<null | 'shipping' | 'other'>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [triedSave, setTriedSave] = useState(false);

  const estimate = draft.mode === 'estimate';
  const basic = estimate && !draft.withGst;
  const previewRequest = useMemo(() => draftToPreview(draft, ctx), [draft, ctx]);
  const requestKeys = useMemo(() => previewLineKeys(draft), [draft]);
  const {
    preview,
    loading,
    error: previewError,
    lineKeys,
  } = usePreview(previewRequest, requestKeys);
  // A row shows its line as the paper bill prints it: the amount before the bill's own discount
  // and charges are spread over the lines. When any are typed, the lines are asked on their own.
  const hasCharges = [draft.shipping, draft.other, draft.discount, draft.roundOff].some(
    (v) => v.trim() !== '',
  );
  const linesRequest = useMemo(
    () =>
      hasCharges
        ? draftToPreview({ ...draft, shipping: '', other: '', discount: '', roundOff: '' }, ctx)
        : null,
    [hasCharges, draft, ctx],
  );
  const linesOnly = usePreview(linesRequest, requestKeys);
  const amounts = useMemo(
    () =>
      hasCharges
        ? lineAmounts(linesOnly.lineKeys, linesOnly.preview)
        : lineAmounts(lineKeys, preview),
    [hasCharges, linesOnly.lineKeys, linesOnly.preview, lineKeys, preview],
  );
  const problems = draftProblems(draft, ctx, preview);
  const update = (patch: Partial<StockDraft>) => drafts.update((d) => ({ ...d, ...patch }));
  const close = () => setSheet(null);

  // "Removed · Undo" goes away by itself.
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(dismiss, UNDO_MS);
    return () => clearTimeout(timer);
  }, [removed, dismiss]);

  function addLine() {
    const line = emptyLine(ctx.fields);
    drafts.update((d) => ({ ...d, lines: [...d.lines, line] }));
    navigation.navigate('StockLine', { key: line.key });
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
        barcodes: answer.items.map((i) => i.barcode ?? '').filter(Boolean),
        estimateNo: draft.estimateId ? draft.estimateNo : null,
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
    setNotice(null);
    if (draft.lines.length === 0) return;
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

  /** Estimate editor → "Turn into a bill": the estimate is saved as typed, then checked. */
  async function turnIntoBill() {
    setTriedSave(true);
    setNotice(null);
    if (draft.lines.length === 0 || busy !== null) return;
    setBusy('lock');
    setFailure(null);
    try {
      const saved = await client.saveEntryEstimate(
        draft.estimateId,
        draftToEstimate(draft, ctx, preview),
      );
      drafts.update((d) => asBillDraft(d, { id: saved.id, estimateNo: saved.estimateNo }));
      navigation.replace('EstimateToBill');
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
  const dateError =
    triedSave && problems.some((p) => p.code === 'draft.dateWindow')
      ? t('stockProblem.dateWindow')
      : undefined;
  const chargesNeedNumber = problems.some((p) => p.code === 'draft.headerWithoutInvoice');
  const partProblem = problems.find(
    (p) => p.code === 'payment.partAmount' || p.code === 'payment.partTooMuch',
  );

  // What the pinned bar says: what is missing in words, else the server's split of the total.
  const lineCount = draft.lines.length;
  const split =
    preview && !basic
      ? dotJoin(
          nb(t('stock.summaryBeforeGst', { amount: rupees(preview.lineSubTotal) })),
          nb(t('stock.summaryGst', { amount: rupees(preview.taxTotal) })),
        )
      : undefined;
  let message: string | undefined = split;
  let messageTone: 'danger' | 'secondary' = 'secondary';
  if (previewError) {
    message = errorText(previewError).title;
    messageTone = 'danger';
  } else if (estimate) {
    if (lineCount === 0) {
      message = t('stockProblem.noLines');
      messageTone = triedSave ? 'danger' : 'secondary';
    }
  } else {
    // "Wait for the total" matters only once Save was pressed.
    const shown = problems.filter((p) => triedSave || p.code !== 'draft.previewMissing');
    if (shown.length > 0) {
      message = triedSave ? shown.map(draftProblemText).join(' ') : draftProblemText(shown[0]);
      messageTone = triedSave ? 'danger' : 'secondary';
    }
  }
  const summaryText =
    lineCount === 0
      ? t('stock.summaryEmpty')
      : dotJoin(
          nb(tn('stock.summaryCount', lineCount)),
          preview?.totalQuantity
            ? nb(t('stock.summaryQuantity', { count: preview.totalQuantity }))
            : null,
        );

  // The GST answer in use: what was chosen here, else what the server took from the vendor or
  // the prices, else the vendor's usual answer.
  const treatmentShown: TaxTreatment | null =
    draft.taxTreatment ?? preview?.taxTreatment ?? draft.vendor?.defaultTaxTreatment ?? null;
  const treatmentLine =
    draft.taxTreatment || !treatmentShown
      ? undefined
      : preview?.taxTreatmentSource === 'LINES'
      ? t('stock.treatmentFromPrices')
      : t('stock.treatmentFromVendor');
  const chargesLine = dotJoin(
    num(draft.shipping)
      ? nb(t('stock.chargeDelivery', { amount: rupees(num(draft.shipping)) }))
      : null,
    num(draft.other) ? nb(t('stock.chargeOther', { amount: rupees(num(draft.other)) })) : null,
    num(draft.discount)
      ? nb(t('stock.chargeDiscount', { amount: rupees(num(draft.discount)) }))
      : null,
    num(draft.roundOff) ? nb(t('stock.chargeRoundOff', { amount: draft.roundOff.trim() })) : null,
  );
  const paidLine =
    draft.payment === 'PART_CASH' && num(draft.partPaid)
      ? t('stock.paidPartNow', { amount: rupees(num(draft.partPaid)) })
      : undefined;
  const billLine = dotJoin(
    draft.invoiceNo.trim()
      ? t(estimate ? 'stock.estimateRef' : 'stock.billRef', { number: draft.invoiceNo.trim() })
      : t(estimate ? 'stock.estimateNoRef' : 'stock.billNoRef'),
    nb(dayLabel(draft.invoiceDate)),
  );

  const moreOptions: Option[] = [
    ...(lineCount > 0 ? [{ value: 'scan', label: t('stock.scanBill') }] : []),
    ...(estimate && lineCount > 0
      ? [{ value: 'toBill', label: t('estimates.convert'), line: t('stock.toBillLine') }]
      : []),
    // The server's lock: only an estimate without GST gains from it (stock for estimate sales).
    ...(estimate && !draft.withGst
      ? [{ value: 'lock', label: t('estimates.keep'), line: t('estimates.keepLine') }]
      : []),
    {
      value: 'discard',
      label: estimate ? t('stock.discardEstimateDraft') : t('stock.discard'),
    },
  ];

  return (
    <Screen
      title={title}
      onBack={() => navigation.goBack()}
      backTestID="stock-back"
      action={moreAction(() => setSheet('more'), 'stock-more')}
      scroll
      testID="stock"
      footer={
        <View style={{ gap: tokens.space.sm }}>
          {removed ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: tokens.space.sm,
                paddingLeft: tokens.space.md,
                borderRadius: tokens.radius.field,
                backgroundColor: tokens.color.bgMuted,
              }}
              testID="stock-removed"
            >
              <AppText style={{ flex: 1, minWidth: 0 }} accessibilityLiveRegion="polite">
                {t('stock.removed', { name: removed.line.name || t('stock.newProduct') })}
              </AppText>
              <LinkButton label={t('stock.undo')} onPress={undo} testID="stock-undo" />
            </View>
          ) : null}
          <SummaryBar
            text={summaryText}
            amount={preview ? rupees(preview.invoiceTotal) : undefined}
            loading={loading}
            message={message}
            messageTone={messageTone}
            testID="stock-summary"
          >
            {estimate ? (
              <PrimaryButton
                label={t('stock.saveEstimate')}
                onPress={() => void saveEstimate(false)}
                loading={busy === 'save'}
                disabled={busy !== null}
                testID="stock-save-estimate"
              />
            ) : (
              <PrimaryButton
                label={t('stock.save')}
                onPress={() => void saveBill()}
                loading={busy === 'save'}
                disabled={busy !== null}
                testID="stock-save"
              />
            )}
          </SummaryBar>
        </View>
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

        <Card flush testID="stock-vendor">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              draft.vendor
                ? t('stock.vendorChange', { name: draft.vendor.name })
                : t('stock.pickVendor')
            }
            onPress={() => navigation.navigate('VendorPicker')}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: tokens.space.md,
              minHeight: 56,
              paddingHorizontal: tokens.space.md,
              paddingVertical: tokens.space.sm + 2,
              opacity: pressed ? 0.85 : 1,
            })}
            testID="stock-vendor-button"
          >
            <Icon name="vendor" size={20} color={draft.vendor ? 'brand' : 'textSecondary'} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText
                color={draft.vendor ? 'textPrimary' : 'textSecondary'}
                style={
                  draft.vendor ? { fontFamily: typeScale.buttonPrimary.fontFamily } : undefined
                }
                testID="stock-vendor-name"
              >
                {draft.vendor?.name ?? t('stock.pickVendor')}
              </AppText>
              {vendorError ? (
                <AppText
                  variant="secondary"
                  color="danger"
                  accessibilityLiveRegion="polite"
                  testID="stock-vendor-error"
                >
                  {vendorError}
                </AppText>
              ) : null}
            </View>
            <Icon name="chevron" size={20} color="textSecondary" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${billLine}. ${t(
              estimate ? 'stock.estimateDetails' : 'stock.billDetails',
            )}`}
            onPress={() => setSheet('bill')}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: tokens.space.md,
              minHeight: 48,
              paddingHorizontal: tokens.space.md,
              paddingVertical: tokens.space.sm,
              borderTopWidth: 1,
              borderTopColor: tokens.color.borderDefault,
              opacity: pressed ? 0.85 : 1,
            })}
            testID="stock-bill-button"
          >
            <Icon name="receipt" size={20} color="textSecondary" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="secondary" color="textSecondary" testID="stock-bill-line">
                {billLine}
              </AppText>
              {dateError ? (
                <AppText variant="secondary" color="danger" testID="stock-date-error">
                  {dateError}
                </AppText>
              ) : null}
            </View>
            <Icon name="edit" size={18} color="textSecondary" />
          </Pressable>
        </Card>

        {busy === 'scan' ? (
          <Notice tone="info" title={t('stock.scanReading')} testID="stock-scanning" />
        ) : null}

        <View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: 48,
              gap: tokens.space.sm,
            }}
          >
            <AppText variant="heading" accessibilityRole="header" style={{ flex: 1, minWidth: 0 }}>
              {t('stock.products', { count: lineCount })}
            </AppText>
            {busy === 'scan' ? (
              <ActivityIndicator
                color={tokens.color.brand}
                accessibilityLabel={t('stock.scanReading')}
              />
            ) : lineCount > 0 ? (
              <LinkButton
                label={t('stock.add')}
                icon="plus"
                onPress={addLine}
                disabled={busy !== null}
                accessibilityLabel={t('stock.addProduct')}
                testID="stock-add-line"
              />
            ) : null}
          </View>
          {lineCount > 0 ? (
            <ListCard testID="stock-lines">
              {draft.lines.map((line, i) => (
                <LineRow
                  key={line.key}
                  line={line}
                  ctx={ctx}
                  basic={basic}
                  amount={amounts[line.key]}
                  last={i === lineCount - 1}
                  showProblems={triedSave}
                  onOpen={() => navigation.navigate('StockLine', { key: line.key })}
                  index={i}
                />
              ))}
            </ListCard>
          ) : (
            <View style={{ gap: tokens.space.md }}>
              <AppText color="textSecondary">
                {estimate ? t('stock.noProductsEstimate') : t('stock.noProducts')}
              </AppText>
              <View style={{ flexDirection: 'row', gap: tokens.space.sm + 4 }}>
                <Tile
                  icon="plus"
                  label={t('stock.addProduct')}
                  onPress={addLine}
                  disabled={busy !== null}
                  testID="stock-add-line"
                />
                <Tile
                  icon="camera"
                  label={t('stock.scanBill')}
                  onPress={() => setPhotoSource(true)}
                  disabled={busy !== null}
                  testID="stock-scan-bill"
                />
              </View>
            </View>
          )}
        </View>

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

        <ListCard testID="stock-options">
          {estimate ? (
            <ListRow
              label={t('stock.estimateGst')}
              trailing={
                <AnswerText
                  text={draft.withGst ? t('stock.estimateWithGst') : t('stock.estimateNoGst')}
                  testID="stock-estimate-gst-answer"
                />
              }
              onPress={() => setSheet('estimateGst')}
              testID="stock-estimate-gst-row"
            />
          ) : null}
          {!basic ? (
            <ListRow
              label={estimate ? t('stock.treatmentEstimate') : t('stock.treatment')}
              line={treatmentLine}
              trailing={
                <AnswerText
                  text={
                    treatmentShown === 'EXCLUSIVE'
                      ? t('stock.treatmentExclusive')
                      : treatmentShown === 'INCLUSIVE'
                      ? t('stock.treatmentInclusive')
                      : t('stock.treatmentUnsure')
                  }
                  testID="stock-treatment-answer"
                />
              }
              onPress={() => setSheet('treatment')}
              testID="stock-treatment-row"
            />
          ) : null}
          <ListRow
            label={t('stock.charges')}
            line={chargesNeedNumber ? t('stockProblem.headerWithoutInvoice') : chargesLine}
            lineTone={chargesNeedNumber ? 'danger' : 'secondary'}
            trailing={
              chargesLine ? undefined : (
                <AnswerText text={t('stock.chargesNone')} testID="stock-charges-answer" />
              )
            }
            onPress={() => setSheet('charges')}
            last={estimate}
            testID="stock-charges-toggle"
          />
          {!estimate ? (
            <ListRow
              label={t('stock.paid')}
              line={triedSave && partProblem ? draftProblemText(partProblem) : paidLine}
              lineTone={triedSave && partProblem ? 'danger' : 'secondary'}
              trailing={
                <AnswerText text={PAYMENT_LABEL[draft.payment]} testID="stock-payment-answer" />
              }
              onPress={() => setSheet('payment')}
              last
              testID="stock-payment-row"
            />
          ) : null}
        </ListCard>
      </View>

      <BottomSheet
        visible={sheet === 'bill'}
        title={estimate ? t('stock.estimateDetails') : t('stock.billDetails')}
        closeLabel={t('common.done')}
        onClose={close}
        testID="stock-bill-sheet"
      >
        <FormField
          label={estimate ? t('stock.estimateInvoiceNo') : t('stock.invoiceNo')}
          value={draft.invoiceNo}
          onChangeText={(v) => update({ invoiceNo: v })}
          autoCapitalize="characters"
          returnKeyType="done"
          helper={estimate ? t('stock.estimateInvoiceNoHelper') : t('stock.invoiceNoHelper')}
          testID="stock-invoice-no"
        />
        <PickerField
          label={estimate ? t('stock.estimateInvoiceDate') : t('stock.invoiceDate')}
          value={dayLabel(draft.invoiceDate)}
          placeholder=""
          icon="calendar"
          onPress={() => setDateOpen(true)}
          error={dateError}
          testID="stock-date"
        />
        <PrimaryButton label={t('common.done')} onPress={close} testID="stock-bill-done" />
      </BottomSheet>
      <DateSheet
        visible={dateOpen}
        title={estimate ? t('stock.estimateInvoiceDate') : t('stock.invoiceDate')}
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
        visible={sheet === 'estimateGst'}
        title={t('stock.estimateGst')}
        options={ESTIMATE_GST}
        value={draft.withGst ? 'yes' : 'no'}
        onPick={(v) => {
          close();
          update({ withGst: v === 'yes' });
        }}
        onCancel={close}
        testID="stock-estimate-gst"
      />
      <OptionSheet
        visible={sheet === 'treatment'}
        title={estimate ? t('stock.treatmentEstimate') : t('stock.treatment')}
        options={TREATMENTS}
        value={draft.taxTreatment ?? 'NONE'}
        onPick={(v) => {
          close();
          update({
            taxTreatment: v === 'NONE' ? null : (v as TaxTreatment),
            confirmConflict: false,
          });
        }}
        onCancel={close}
        testID="stock-treatment"
      />

      <BottomSheet
        visible={sheet === 'charges'}
        title={t('stock.charges')}
        closeLabel={t('common.done')}
        onClose={close}
        testID="stock-charges-sheet"
      >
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
          <FieldRow>
            <FormField
              label={t('stock.discount')}
              value={draft.discount}
              onChangeText={(v) => update({ discount: v })}
              numeric="decimal"
              prefix={t('stock.rupee')}
              testID="stock-discount"
            />
            <FormField
              label={t('stock.roundOff')}
              value={draft.roundOff}
              onChangeText={(v) => update({ roundOff: v })}
              keyboardType="numbers-and-punctuation"
              prefix={t('stock.rupee')}
              testID="stock-round-off"
            />
          </FieldRow>
          {chargesNeedNumber ? (
            <AppText
              variant="secondary"
              color="danger"
              style={{ marginBottom: tokens.space.md }}
              testID="stock-charges-need-number"
            >
              {t('stockProblem.headerWithoutInvoice')}
            </AppText>
          ) : null}
        </View>
        <PrimaryButton label={t('common.done')} onPress={close} testID="stock-charges-done" />
      </BottomSheet>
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

      <BottomSheet
        visible={sheet === 'payment'}
        title={t('stock.payment')}
        closeLabel={t('common.done')}
        onClose={close}
        testID="stock-payment-sheet"
      >
        <View style={{ gap: tokens.space.sm, marginBottom: tokens.space.md }}>
          <ChoiceChips
            choices={PAID_NOW}
            value={draft.payment}
            onChange={(v) => update({ payment: v })}
            label={t('stock.payment')}
            layout="fill"
            testID="stock-payment"
          />
          <ChoiceChips
            choices={PAID_LATER}
            value={draft.payment}
            onChange={(v) => update({ payment: v })}
            label={t('stock.payment')}
            layout="fill"
            testID="stock-payment"
          />
        </View>
        {draft.payment === 'PART_CASH' ? (
          <FormField
            label={t('stock.paidNow')}
            value={draft.partPaid}
            onChangeText={(v) => update({ partPaid: v })}
            numeric="decimal"
            prefix={t('stock.rupee')}
            returnKeyType="done"
            error={triedSave && partProblem ? draftProblemText(partProblem) : undefined}
            helper={
              preview
                ? t('stock.restOnCredit', {
                    amount: rupees(Math.max(0, preview.invoiceTotal - (num(draft.partPaid) ?? 0))),
                  })
                : undefined
            }
            testID="stock-paid-now"
          />
        ) : (
          <AppText
            variant="secondary"
            color="textSecondary"
            style={{ marginBottom: tokens.space.md }}
            testID="stock-payment-line"
          >
            {draft.payment === 'CREDIT' ? t('stock.payLaterLine') : t('stock.paidFullLine')}
          </AppText>
        )}
        <PrimaryButton label={t('common.done')} onPress={close} testID="stock-payment-done" />
      </BottomSheet>

      <OptionSheet
        visible={sheet === 'more'}
        title={t('common.moreActions')}
        options={moreOptions}
        value={null}
        onPick={(v) => {
          close();
          if (v === 'scan') setPhotoSource(true);
          else if (v === 'toBill') void turnIntoBill();
          else if (v === 'lock') void saveEstimate(true);
          else setConfirmDiscard(true);
        }}
        onCancel={close}
        testID="stock-more-sheet"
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
      <ConfirmSheet
        visible={confirmDiscard}
        question={estimate ? t('stock.discardEstimateQuestion') : t('stock.discardQuestion')}
        explanation={t('stock.discardExplanation')}
        confirmLabel={t('stock.discardConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setConfirmDiscard(false);
          dismiss();
          void drafts.clear().then(() => navigation.goBack());
        }}
        onCancel={() => setConfirmDiscard(false)}
        testID="stock-discard-sheet"
      />
    </Screen>
  );
}

/** The current answer at the end of an option row. */
function AnswerText({ text, testID }: { text: string; testID?: string }) {
  return (
    <AppText color="textSecondary" align="right" testID={testID}>
      {text}
    </AppText>
  );
}

/** One of the two big starts of an empty entry: an icon over a short label. */
function Tile({
  icon,
  label,
  onPress,
  disabled,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled: boolean;
  testID: string;
}) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        minHeight: 112,
        alignItems: 'center',
        justifyContent: 'center',
        gap: tokens.space.sm,
        padding: tokens.space.md,
        borderRadius: tokens.radius.card,
        borderWidth: 1,
        borderColor: tokens.color.borderStrong,
        backgroundColor: tokens.color.bgElevated,
        opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      })}
      testID={testID}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tokens.color.brandSoft,
        }}
      >
        <Icon name={icon} size={22} color="brand" />
      </View>
      <AppText align="center">{label}</AppText>
    </Pressable>
  );
}

/** The share of a product row its name always keeps. */
const NAME_MIN_SHARE = '55%';

function LineRow({
  line,
  ctx,
  basic,
  amount,
  last,
  showProblems,
  onOpen,
  index,
}: {
  line: DraftLine;
  ctx: DraftContext;
  basic: boolean;
  amount: PurchasePreviewLine | undefined;
  last: boolean;
  showProblems: boolean;
  onOpen: () => void;
  index: number;
}) {
  const { tokens } = useTheme();
  const problems = lineProblems(line, ctx, basic);
  const count = num(line.count) ?? 0;
  const cost = num(line.cost);
  const detail = dotJoin(
    nb(
      cost === undefined
        ? t('stock.lineCountOnly', { count, unit: unitWord(line.baseUnit, ctx.units) })
        : t('stock.lineCount', {
            count,
            unit: unitWord(line.baseUnit, ctx.units),
            price: rupees(cost),
          }),
    ),
    line.vertical.batchNo ? nb(t('sell.batch', { batch: line.vertical.batchNo })) : null,
  );
  const needsWork = problems.length > 0 && (showProblems || line.name !== '');
  const name = line.name || t('stock.newProduct');
  // No cost price yet: there is no amount to show, whatever the server made of a missing price.
  const amountText = amount && cost !== undefined ? rupees(amount.taxable) : undefined;
  // The line's GST: the rate chosen, and the server's GST amount once it has answered.
  const gstText =
    basic || line.gstRate === ''
      ? undefined
      : amount && cost !== undefined
      ? nb(t('stock.lineGstAmount', { rate: line.gstRate, amount: rupees(amount.tax) }))
      : nb(t('stock.lineGst', { rate: line.gstRate }));
  const id = `stock-line-${index}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={talkbackLabel(
        name,
        detail,
        amountText,
        gstText,
        needsWork ? tn('stock.lineNeedsWork', problems.length) : undefined,
      )}
      onPress={onOpen}
      style={({ pressed }) => ({
        paddingHorizontal: tokens.space.md,
        paddingVertical: tokens.space.sm + 2,
        gap: tokens.space.xs,
        opacity: pressed ? 0.85 : 1,
        ...(last ? {} : { borderBottomWidth: 1, borderBottomColor: tokens.color.borderDefault }),
      })}
      testID={id}
    >
      {/*
        The name with the server's amount for the line at the right. The name always keeps more
        than half the row: an amount too long for the rest drops under it, still at the right.
      */}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          columnGap: tokens.space.md,
          rowGap: tokens.space.xs,
        }}
      >
        <AppText
          style={{ flexGrow: 1, flexShrink: 1, flexBasis: NAME_MIN_SHARE, minWidth: 0 }}
          testID={`${id}-label`}
        >
          {name}
        </AppText>
        {amountText ? (
          <AppText
            align="right"
            style={{ marginLeft: 'auto', fontFamily: typeScale.buttonPrimary.fontFamily }}
            testID={`${id}-amount`}
          >
            {amountText}
          </AppText>
        ) : null}
      </View>
      {/* "24 pieces × ₹ 22.00", and "+ GST 18% ₹ 95.04" at the right (under it when narrow). */}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          columnGap: tokens.space.md,
          rowGap: tokens.space.xs,
        }}
      >
        <AppText
          variant="secondary"
          color="textSecondary"
          style={{ flexShrink: 1 }}
          testID={`${id}-line`}
        >
          {detail}
        </AppText>
        {gstText ? (
          <AppText
            variant="secondary"
            color="textSecondary"
            align="right"
            style={{ marginLeft: 'auto' }}
            testID={`${id}-amount-line`}
          >
            {gstText}
          </AppText>
        ) : null}
      </View>
      {needsWork ? (
        <View style={{ flexDirection: 'row', gap: tokens.space.xs, alignItems: 'center' }}>
          <Icon name="warning" size={14} color="warning" />
          <AppText variant="secondary" color="warning" testID={`${id}-problem`}>
            {tn('stock.lineNeedsWork', problems.length)}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

/** A small text action inside a row (Add, Undo): as wide as its words, 48 dp to the touch. */
function LinkButton({
  label,
  icon,
  onPress,
  disabled = false,
  accessibilityLabel,
  testID,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID: string;
}) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexShrink: 0,
        minHeight: MIN_TOUCH,
        minWidth: MIN_TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: tokens.space.xs,
        paddingHorizontal: tokens.space.sm + 4,
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      })}
      testID={testID}
    >
      {icon ? <Icon name={icon} size={18} color="brand" /> : null}
      <AppText color="brand" style={{ fontFamily: typeScale.buttonPrimary.fontFamily }}>
        {label}
      </AppText>
    </Pressable>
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
  const gstLabel = CHARGE_GST_OPTIONS.find((o) => o.value === chargeGstValue(gst))?.label ?? '';
  return (
    <FieldRow>
      <FormField
        label={label}
        value={value}
        onChangeText={onValue}
        numeric="decimal"
        prefix={t('stock.rupee')}
        testID={testID}
      />
      {!basic ? (
        <PickerField
          label={t('stock.chargeGst')}
          value={gstLabel}
          placeholder=""
          onPress={onGst}
          testID={`${testID}-gst`}
        />
      ) : null}
    </FieldRow>
  );
}
