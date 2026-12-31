/**
 * Turn an entry estimate into a vendor bill, in one screen.
 *
 * The estimate is already on the phone as the stock draft (set by the estimate list or the
 * estimate editor, with `estimateId`). The screen checks it and shows ONLY what is missing, each
 * with its control right there:
 * - the vendor (opens the vendor picker);
 * - a product's HSN code and GST rate (typed and tapped in place; a catalog product's are filled
 *   from its last purchase first; "Same GST for all" sets every open one at once);
 * - anything else on a product (a missing price, a required shop field) opens that product;
 * - the server's warning when the prices do not match the vendor's usual GST treatment.
 * Under that sit the two answers every bill needs, with safe starting values: the bill number
 * and date, and how the vendor was paid. The pinned bar shows the server's total and "Save bill".
 *
 * Saving is `POST /inventory/bulk`, then `mark-converted`. There is no lock step: the server
 * takes an open estimate for conversion. The phone adds nothing up; every amount is the preview's.
 */
import { useNavigation } from '@react-navigation/native';
import { sanitizeHsn } from '@stockkart/shop-rules';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import type { TaxTreatment } from '../../api/contracts';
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
  Icon,
  ListCard,
  ListRow,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  Screen,
  SkeletonList,
  SummaryBar,
  type Choice,
  type Option,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';
import { addDays } from '../../lib/today';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import {
  billCheck,
  fillFromLastPurchase,
  linesToAsk,
  productsToLookUp,
  setGstWhereEmpty,
  type CheckLine,
} from './estimateBill';
import { unitWord } from './lineText';
import { draftProblemText, itemProblemText } from './problemText';
import { useDraftContext } from './stockContext';
import { useStockDraft } from './StockDraftContext';
import {
  draftToBulk,
  draftToEstimate,
  draftToPreview,
  lineAmounts,
  num,
  previewLineKeys,
  type DraftContext,
  type DraftLine,
  type StockDraft,
} from './stockDraft';
import { gstChoices, GST_RATES } from './StockLineScreen';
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

const SAME_RATES: readonly Choice<string>[] = GST_RATES.map((r) => ({ value: r, label: `${r}%` }));

export function EstimateToBillScreen() {
  const navigation = useNavigation<RootNavigation>();
  const shopData = useShopData();
  const { state } = useStockDraft();
  const ctx = useDraftContext(shopData.state.status === 'ready' ? shopData.state.data : null);
  const [saved, setSaved] = useState<SavedStock | null>(null);
  const back = () => navigation.goBack();

  if (saved) return <StockSaved saved={saved} onBack={back} />;
  if (shopData.state.status === 'failed') {
    const text = errorText(shopData.state.error);
    return (
      <Screen title={t('toBill.title')} onBack={back} testID="to-bill">
        <Notice
          tone="danger"
          title={text.title}
          line={text.line}
          action={{ label: t('common.retry'), icon: 'refresh', onPress: shopData.reload }}
          testID="to-bill-shop-error"
        />
      </Screen>
    );
  }
  if (!ctx || state.restoring) {
    return (
      <Screen title={t('toBill.title')} onBack={back} testID="to-bill">
        <SkeletonList rows={4} testID="to-bill-loading" />
      </Screen>
    );
  }
  if (!state.draft || !state.draft.estimateId) {
    return (
      <Screen title={t('toBill.title')} onBack={back} testID="to-bill">
        <Notice tone="warning" title={t('toBill.gone')} testID="to-bill-gone" />
      </Screen>
    );
  }
  return <ToBillForm draft={state.draft} ctx={ctx} onSaved={setSaved} />;
}

function ToBillForm({
  draft,
  ctx,
  onSaved,
}: {
  draft: StockDraft;
  ctx: DraftContext;
  onSaved: (saved: SavedStock) => void;
}) {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { drafts } = useStockDraft();
  const { tokens } = useTheme();
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [treatmentOpen, setTreatmentOpen] = useState(false);
  const [filled, setFilled] = useState<string[]>([]);
  const [looking, setLooking] = useState(true);

  // The draft as a bill with GST, whatever the estimate was.
  const bill = useMemo<StockDraft>(() => ({ ...draft, mode: 'bill', withGst: true }), [draft]);
  const previewRequest = useMemo(() => draftToPreview(bill, ctx), [bill, ctx]);
  const requestKeys = useMemo(() => previewLineKeys(bill), [bill]);
  const {
    preview,
    loading,
    error: previewError,
    lineKeys,
  } = usePreview(previewRequest, requestKeys);
  const amounts = useMemo(() => lineAmounts(lineKeys, preview), [lineKeys, preview]);
  const check = billCheck(bill, ctx, preview);
  const update = (patch: Partial<StockDraft>) => drafts.update((d) => ({ ...d, ...patch }));
  const patchLine = (key: string, patch: Partial<DraftLine>) =>
    drafts.update((d) => ({
      ...d,
      lines: d.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    }));

  // Once, on opening: a catalog product's empty HSN and GST come from its last purchase.
  const lookedUp = useRef(false);
  useEffect(() => {
    if (lookedUp.current) return;
    lookedUp.current = true;
    const ids = productsToLookUp(bill);
    if (ids.length === 0) {
      setLooking(false);
      return;
    }
    let live = true;
    void Promise.all(
      ids.map((id) =>
        client.lastInventory(id).then(
          (last) => [id, last] as const,
          () => [id, null] as const,
        ),
      ),
    ).then((pairs) => {
      if (!live) return;
      const last = Object.fromEntries(pairs);
      let keys: string[] = [];
      drafts.update((d) => {
        const result = fillFromLastPurchase(d, last);
        keys = result.filled;
        return result.draft;
      });
      setFilled(keys);
      setLooking(false);
    });
    return () => {
      live = false;
    };
  }, [bill, client, drafts]);

  // The lines asked about stay listed after they are answered, so a wrong tap can be put right.
  const [asked, setAsked] = useState<string[]>([]);
  const askNow = linesToAsk(check);
  const askKey = askNow.join(',');
  useEffect(() => {
    if (looking) return;
    setAsked((prev) => {
      const next = [...prev];
      for (const key of askKey ? askKey.split(',') : []) if (!next.includes(key)) next.push(key);
      return next.length === prev.length ? prev : next;
    });
  }, [askKey, looking]);
  const askedLines = asked
    .map((key) => bill.lines.find((l) => l.key === key))
    .filter((l): l is DraftLine => l !== undefined);
  const gstOpen = askedLines.filter((l) => l.gstRate.trim() === '').map((l) => l.key);
  const otherLines = check.lines.filter((l) => l.others.length > 0);

  async function save() {
    setTried(true);
    if (busy || !check.ready || !preview || !draft.estimateId) return;
    setBusy(true);
    setFailure(null);
    try {
      if (draft.estimateOpen) {
        // An open estimate is saved as the bill will be (GST, vendor), so the record under
        // "Turned into bills" matches the bill. A failure here does not stop the bill.
        await client
          .saveEntryEstimate(draft.estimateId, draftToEstimate(bill, ctx, preview))
          .catch((error: unknown) => console.warn('[stock] estimate before bill', error));
      }
      const answer = await client.addStock(draftToBulk(bill, ctx, preview));
      if (answer.vendorPurchaseInvoiceId) {
        // The stock is in. A failed mark leaves the estimate open; it is not a reason to fail.
        await client
          .markEntryEstimateConverted(draft.estimateId, answer.vendorPurchaseInvoiceId)
          .catch((error: unknown) => console.warn('[stock] mark converted', error));
      }
      onSaved({
        count: answer.createdCount ?? answer.totalCreated ?? answer.items.length,
        total: preview.invoiceTotal,
        barcodes: answer.items.map((i) => i.barcode ?? '').filter(Boolean),
        estimateNo: draft.estimateNo,
      });
      await drafts.clear();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  const treatmentShown: TaxTreatment | null =
    draft.taxTreatment ?? preview?.taxTreatment ?? draft.vendor?.defaultTaxTreatment ?? null;
  const partProblem = check.rest.find(
    (p) => p.code === 'payment.partAmount' || p.code === 'payment.partTooMuch',
  );
  const dateProblem = check.rest.some((p) => p.code === 'draft.dateWindow');
  const conflictOpen = Boolean(preview?.taxTreatmentConflict) && !draft.confirmConflict;
  const failureText = failure ? errorText(failure) : null;
  const nothingMissing = check.missing === 0 && !conflictOpen;
  // Bill problems answered further down the screen (the date, the part-paid amount).
  const restOnly = check.rest.filter((p) => p.code !== 'draft.confirmConflict');

  let message: string | undefined;
  let messageTone: 'danger' | 'secondary' = 'secondary';
  if (previewError) {
    message = errorText(previewError).title;
    messageTone = 'danger';
  } else if (check.missing > 0) {
    message = tn('toBill.missing', check.missing);
    messageTone = tried ? 'danger' : 'secondary';
  } else if (preview) {
    message = dotJoin(
      nb(t('stock.summaryBeforeGst', { amount: rupees(preview.lineSubTotal) })),
      nb(t('stock.summaryGst', { amount: rupees(preview.taxTotal) })),
    );
  }

  return (
    <Screen
      title={t('toBill.title')}
      onBack={() => navigation.goBack()}
      backTestID="to-bill-back"
      scroll
      testID="to-bill"
      footer={
        <SummaryBar
          text={dotJoin(draft.estimateNo, nb(tn('stock.summaryCount', draft.lines.length)))}
          amount={preview ? rupees(preview.invoiceTotal) : undefined}
          loading={loading}
          message={message}
          messageTone={messageTone}
          testID="to-bill-summary"
        >
          <PrimaryButton
            label={t('toBill.save')}
            onPress={() => void save()}
            loading={busy}
            testID="to-bill-save"
          />
        </SummaryBar>
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="to-bill-error"
          />
        ) : null}

        <View style={{ gap: tokens.space.sm }}>
          <AppText variant="heading" accessibilityRole="header">
            {nothingMissing ? t('toBill.readyHeading') : t('toBill.missingHeading')}
          </AppText>
          {looking ? (
            <SkeletonList rows={2} testID="to-bill-looking" />
          ) : nothingMissing && asked.length === 0 ? (
            <Notice
              tone="success"
              icon="check"
              title={t('toBill.nothingMissing')}
              line={t('toBill.nothingMissingLine')}
              testID="to-bill-ready"
            />
          ) : (
            <>
              {check.noLines ? (
                <Notice tone="warning" title={t('stockProblem.noLines')} testID="to-bill-empty" />
              ) : null}
              {check.vendorMissing ? (
                <ListCard testID="to-bill-vendor">
                  <ListRow
                    icon="vendor"
                    label={t('toBill.vendor')}
                    line={tried ? t('stockProblem.vendor') : t('toBill.vendorLine')}
                    lineTone={tried ? 'danger' : 'secondary'}
                    onPress={() => navigation.navigate('VendorPicker')}
                    last
                    testID="to-bill-vendor-pick"
                  />
                </ListCard>
              ) : null}

              {askedLines.length > 0 ? (
                <Card testID="to-bill-gst">
                  <View style={{ gap: tokens.space.md }}>
                    <View style={{ gap: tokens.space.xs }}>
                      <AppText variant="heading">{t('toBill.gstHeading')}</AppText>
                      <AppText variant="secondary" color="textSecondary">
                        {t('toBill.gstLine')}
                      </AppText>
                    </View>
                    {gstOpen.length > 1 ? (
                      <View style={{ gap: tokens.space.xs }}>
                        <AppText variant="secondary" color="textSecondary">
                          {tn('toBill.sameForAll', gstOpen.length)}
                        </AppText>
                        <ChoiceChips
                          choices={SAME_RATES}
                          value={null}
                          onChange={(rate) =>
                            drafts.update((d) => setGstWhereEmpty(d, rate, gstOpen))
                          }
                          label={tn('toBill.sameForAll', gstOpen.length)}
                          layout="scroll"
                          testID="to-bill-gst-all"
                        />
                      </View>
                    ) : null}
                    {askedLines.map((line, i) => (
                      <AskedLine
                        key={line.key}
                        line={line}
                        index={i}
                        ctx={ctx}
                        showErrors={tried}
                        onPatch={(patch) => patchLine(line.key, patch)}
                      />
                    ))}
                  </View>
                </Card>
              ) : null}

              {otherLines.length > 0 ? (
                <ListCard testID="to-bill-others">
                  {otherLines.map((line, i) => (
                    <ListRow
                      key={line.key}
                      icon="warning"
                      label={line.name || t('stock.newProduct')}
                      line={otherLine(line, ctx)}
                      lineTone={tried ? 'danger' : 'secondary'}
                      onPress={() => navigation.navigate('StockLine', { key: line.key })}
                      last={i === otherLines.length - 1}
                      testID={`to-bill-other-${i}`}
                    />
                  ))}
                </ListCard>
              ) : null}

              {restOnly.map((problem) => (
                <AppText
                  key={problem.code}
                  color={tried ? 'danger' : 'textSecondary'}
                  testID={`to-bill-rest-${problem.code}`}
                >
                  {draftProblemText(problem)}
                </AppText>
              ))}
              {preview?.taxTreatmentConflict ? (
                <Notice
                  tone="warning"
                  title={preview.taxTreatmentConflict}
                  line={
                    draft.confirmConflict ? t('stock.conflictConfirmed') : t('stock.conflictLine')
                  }
                  action={
                    draft.confirmConflict
                      ? undefined
                      : {
                          label: t('stock.conflictConfirm'),
                          icon: 'check',
                          onPress: () => update({ confirmConflict: true }),
                        }
                  }
                  testID="to-bill-conflict"
                />
              ) : null}
            </>
          )}
          {!looking && filled.length > 0 ? (
            <AppText variant="secondary" color="textSecondary" testID="to-bill-filled">
              {tn('toBill.filled', filled.length)}
            </AppText>
          ) : null}
        </View>

        <View style={{ gap: tokens.space.sm }}>
          <AppText variant="heading" accessibilityRole="header">
            {t('toBill.billHeading')}
          </AppText>
          <Card testID="to-bill-bill">
            <FieldRow shares={[1, 1.3]}>
              <FormField
                label={t('stock.invoiceNo')}
                value={draft.invoiceNo}
                onChangeText={(v) => update({ invoiceNo: v })}
                autoCapitalize="characters"
                returnKeyType="done"
                testID="to-bill-invoice-no"
              />
              <PickerField
                label={t('stock.invoiceDate')}
                value={dayLabel(draft.invoiceDate)}
                placeholder=""
                icon="calendar"
                onPress={() => setDateOpen(true)}
                error={tried && dateProblem ? t('stockProblem.dateWindow') : undefined}
                testID="to-bill-date"
              />
            </FieldRow>
            <AppText variant="secondary" color="textSecondary">
              {t('toBill.invoiceNoHelper')}
            </AppText>
          </Card>
          <ListCard>
            {draft.vendor ? (
              <ListRow
                icon="vendor"
                label={draft.vendor.name}
                line={t('toBill.vendorChange')}
                onPress={() => navigation.navigate('VendorPicker')}
                testID="to-bill-vendor-row"
              />
            ) : null}
            <ListRow
              label={t('stock.treatment')}
              trailing={
                <AppText color="textSecondary" align="right" testID="to-bill-treatment-answer">
                  {treatmentShown === 'EXCLUSIVE'
                    ? t('stock.treatmentExclusive')
                    : treatmentShown === 'INCLUSIVE'
                    ? t('stock.treatmentInclusive')
                    : t('stock.treatmentUnsure')}
                </AppText>
              }
              onPress={() => setTreatmentOpen(true)}
              last
              testID="to-bill-treatment"
            />
          </ListCard>
        </View>

        <View style={{ gap: tokens.space.sm }}>
          <AppText variant="heading" accessibilityRole="header">
            {t('stock.payment')}
          </AppText>
          <ChoiceChips
            choices={PAID_NOW}
            value={draft.payment}
            onChange={(v) => update({ payment: v })}
            label={t('stock.payment')}
            layout="fill"
            testID="to-bill-payment"
          />
          <ChoiceChips
            choices={PAID_LATER}
            value={draft.payment}
            onChange={(v) => update({ payment: v })}
            label={t('stock.payment')}
            layout="fill"
            testID="to-bill-payment"
          />
          {draft.payment === 'PART_CASH' ? (
            <FormField
              label={t('stock.paidNow')}
              value={draft.partPaid}
              onChangeText={(v) => update({ partPaid: v })}
              numeric="decimal"
              prefix={t('stock.rupee')}
              returnKeyType="done"
              error={tried && partProblem ? draftProblemText(partProblem) : undefined}
              helper={
                preview
                  ? t('stock.restOnCredit', {
                      amount: rupees(
                        Math.max(0, preview.invoiceTotal - (num(draft.partPaid) ?? 0)),
                      ),
                    })
                  : undefined
              }
              testID="to-bill-paid-now"
            />
          ) : (
            <AppText variant="secondary" color="textSecondary" testID="to-bill-payment-line">
              {draft.payment === 'CREDIT' ? t('stock.payLaterLine') : t('stock.paidFullLine')}
            </AppText>
          )}
        </View>

        <Collapsible
          title={tn('toBill.products', draft.lines.length)}
          summary={t('toBill.productsSummary')}
          defaultOpen={false}
          testID="to-bill-products"
        >
          <ListCard>
            {draft.lines.map((line, i) => {
              const amount = amounts[line.key];
              const count = num(line.count) ?? 0;
              const cost = num(line.cost);
              return (
                <ListRow
                  key={line.key}
                  label={line.name || t('stock.newProduct')}
                  line={dotJoin(
                    nb(
                      cost === undefined
                        ? t('stock.lineCountOnly', {
                            count,
                            unit: unitWord(line.baseUnit, ctx.units),
                          })
                        : t('stock.lineCount', {
                            count,
                            unit: unitWord(line.baseUnit, ctx.units),
                            price: rupees(cost),
                          }),
                    ),
                    line.gstRate ? nb(t('stock.lineGst', { rate: line.gstRate })) : null,
                  )}
                  amount={amount && cost !== undefined ? rupees(amount.taxable) : undefined}
                  onPress={() => navigation.navigate('StockLine', { key: line.key })}
                  last={i === draft.lines.length - 1}
                  testID={`to-bill-product-${i}`}
                />
              );
            })}
          </ListCard>
        </Collapsible>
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
        testID="to-bill-date-sheet"
      />
      <OptionSheet
        visible={treatmentOpen}
        title={t('stock.treatment')}
        options={TREATMENTS}
        value={draft.taxTreatment ?? 'NONE'}
        onPick={(v) => {
          setTreatmentOpen(false);
          update({
            taxTreatment: v === 'NONE' ? null : (v as TaxTreatment),
            confirmConflict: false,
          });
        }}
        onCancel={() => setTreatmentOpen(false)}
        testID="to-bill-treatment-sheet"
      />
    </Screen>
  );
}

/** What else a product needs, in words ("Enter the cost price."). */
function otherLine(line: CheckLine, ctx: DraftContext): string {
  return line.others.map((p) => itemProblemText(p, ctx.fields)).join(' ');
}

/** One product whose HSN code or GST rate was missing: both are answered here. */
function AskedLine({
  line,
  index,
  ctx,
  showErrors,
  onPatch,
}: {
  line: DraftLine;
  index: number;
  ctx: DraftContext;
  showErrors: boolean;
  onPatch: (patch: Partial<DraftLine>) => void;
}) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [listed, setListed] = useState<number[]>([]);
  const hsn = line.hsn.trim();
  const hsnOk = /^\d{4,8}$/.test(hsn);
  const gstMissing = line.gstRate.trim() === '';

  // The rates GST lists for the HSN carry a tick, as on the product screen.
  useEffect(() => {
    if (!hsnOk) {
      setListed([]);
      return;
    }
    let live = true;
    client.hsnGstRates(hsn).then(
      (info) => {
        if (live) setListed((info.rates ?? []).map((r) => Number(r.gstRate)));
      },
      () => {
        if (live) setListed([]);
      },
    );
    return () => {
      live = false;
    };
  }, [client, hsn, hsnOk]);

  const count = num(line.count) ?? 0;
  const id = `to-bill-line-${index}`;
  return (
    <View
      style={{
        gap: tokens.space.sm,
        paddingTop: tokens.space.md,
        borderTopWidth: 1,
        borderTopColor: tokens.color.borderDefault,
      }}
      testID={id}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.sm }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText testID={`${id}-name`}>{line.name || t('stock.newProduct')}</AppText>
          <AppText variant="secondary" color="textSecondary">
            {nb(t('stock.lineCountOnly', { count, unit: unitWord(line.baseUnit, ctx.units) }))}
          </AppText>
        </View>
        {hsnOk && !gstMissing ? (
          <Icon name="check" size={20} color="success" testID={`${id}-done`} />
        ) : null}
      </View>
      <FormField
        label={t('toBill.hsn')}
        value={line.hsn}
        onChangeText={(v) => onPatch({ hsn: sanitizeHsn(v) })}
        numeric="whole"
        maxLength={8}
        returnKeyType="done"
        error={
          showErrors && !hsnOk
            ? hsn === ''
              ? t('stockProblem.hsn')
              : t('stockProblem.hsnShape')
            : undefined
        }
        helper={t('toBill.hsnHelper')}
        testID={`${id}-hsn`}
      />
      <View style={{ gap: tokens.space.xs }}>
        <AppText variant="secondary" color="textSecondary">
          {t('toBill.gstRate')}
        </AppText>
        <ChoiceChips
          choices={gstChoices(listed)}
          value={line.gstRate || null}
          onChange={(rate) => onPatch({ gstRate: rate })}
          label={t('toBill.gstRate')}
          layout="scroll"
          testID={`${id}-gst`}
        />
        {showErrors && gstMissing ? (
          <AppText variant="secondary" color="danger" testID={`${id}-gst-error`}>
            {t('stockProblem.gst')}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}
