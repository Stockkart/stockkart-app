/**
 * The rarely used parts of a product on a stock entry, one row each under "Offers and reminders":
 * the vendor's offer on this delivery, the offer the shop gives customers, other selling rates
 * (shops that price with PTR and MRP only) and reminders for this batch. A row shows the current
 * answer and opens a small sheet; the sheet keeps its own text and writes to the line only when
 * "Done" finds nothing wrong, so a half-typed offer never reaches the server.
 *
 * Offers and other rates are for shops with a selling price (`pricing` is not `simple`), as on the
 * web. Reminders are saved with the stock, so an estimate does not offer them.
 */
import { useState } from 'react';
import { View } from 'react-native';

import {
  AppText,
  BottomSheet,
  ChoiceChips,
  Collapsible,
  DateSheet,
  dayLabel,
  FieldRow,
  FormField,
  ListCard,
  ListRow,
  PickerField,
  PrimaryButton,
  TextButton,
  type Choice,
} from '../../components';
import { t, tn, type StringId } from '../../i18n';
import { rupees } from '../../lib/money';
import { dotJoin, nb } from '../../lib/text';
import { addDays } from '../../lib/today';
import { useTheme } from '../../theme';
import {
  emptyExtras,
  extrasEmpty,
  offerIsSet,
  offerProblems,
  rateProblems,
  type LineExtras,
  type LineReminder,
  type Offer,
  type OfferKind,
  type OfferProblem,
  type RateProblem,
  type RateTier,
} from './lineExtras';
import type { DraftContext, DraftLine } from './stockDraft';

const OFFER_KINDS: readonly Choice<OfferKind>[] = [
  { value: 'none', label: t('extras.offerNone') },
  { value: 'free', label: t('extras.offerFree') },
  { value: 'percent', label: t('extras.offerPercent') },
];

const OFFER_TEXT: Record<OfferProblem, StringId> = {
  'offer.payForWhole': 'extras.problemWhole',
  'offer.freeWhole': 'extras.problemWhole',
  'offer.freeNeeded': 'extras.problemFree',
  'offer.percentRange': 'extras.problemPercent',
  'offer.discountRange': 'extras.problemDiscount',
};

const RATE_TEXT: Record<RateProblem, StringId> = {
  'rate.nameNeeded': 'extras.problemRateName',
  'rate.priceNeeded': 'extras.problemRatePrice',
  'rate.nameTwice': 'extras.problemRateTwice',
};

/** The most reminders one batch takes on the phone. */
export const MAX_REMINDERS = 3;
/** The most extra rates one batch takes on the phone. */
export const MAX_RATES = 6;

/** "10 + 2 free", "5% off", with "extra 2%" when set; undefined when nothing is. */
export function offerText(offer: Offer): string | undefined {
  if (!offerIsSet(offer)) return undefined;
  return dotJoin(
    offer.kind === 'free'
      ? nb(t('extras.offerFreeText', { payFor: offer.payFor, free: offer.free }))
      : offer.kind === 'percent'
      ? nb(t('extras.offerPercentText', { percent: offer.percent }))
      : null,
    offer.extraDiscount.trim()
      ? nb(t('extras.extraDiscountText', { percent: offer.extraDiscount.trim() }))
      : null,
  );
}

/** What the closed section says: the parts that are set. */
export function extrasSummary(extras: LineExtras | undefined): string {
  if (extrasEmpty(extras) || !extras) return t('extras.none');
  return dotJoin(
    offerIsSet(extras.buy) ? t('extras.vendorOfferShort') : null,
    offerIsSet(extras.sell) ? t('extras.customerOfferShort') : null,
    extras.rates.length > 0 ? nb(tn('extras.ratesCount', extras.rates.length)) : null,
    extras.reminders.length > 0 ? nb(tn('extras.remindersCount', extras.reminders.length)) : null,
  );
}

type Sheet = null | 'buy' | 'sell' | 'rates' | 'reminders';

export function LineExtrasCard({
  line,
  ctx,
  estimate,
  onChange,
}: {
  line: DraftLine;
  ctx: DraftContext;
  /** The entry is an estimate: reminders are not kept by it. */
  estimate: boolean;
  onChange: (extras: LineExtras | undefined) => void;
}) {
  const [sheet, setSheet] = useState<Sheet>(null);
  const extras = line.extras ?? emptyExtras();
  const offers = ctx.pricing !== 'simple';
  const tiers = ctx.pricing === 'full';
  const reminders = !estimate;
  if (!offers && !reminders) return null;

  const write = (next: LineExtras) => {
    setSheet(null);
    onChange(extrasEmpty(next) ? undefined : next);
  };
  const rows: Array<{ key: Exclude<Sheet, null>; label: string; answer: string | undefined }> = [
    ...(offers
      ? [
          {
            key: 'buy' as const,
            label: t('extras.vendorOffer'),
            answer: offerText(extras.buy),
          },
          {
            key: 'sell' as const,
            label: t('extras.customerOffer'),
            answer: offerText(extras.sell),
          },
        ]
      : []),
    ...(tiers
      ? [
          {
            key: 'rates' as const,
            label: t('extras.rates'),
            answer:
              extras.rates.length > 0
                ? extras.rates
                    .map((r) => nb(`${r.name.trim()} ${rupees(Number(r.price) || 0)}`))
                    .join(', ')
                : undefined,
          },
        ]
      : []),
    ...(reminders
      ? [
          {
            key: 'reminders' as const,
            label: t('extras.reminders'),
            answer:
              extras.reminders.length > 0
                ? extras.reminders.map((r) => nb(dayLabel(r.day))).join(', ')
                : undefined,
          },
        ]
      : []),
  ];

  return (
    <>
      <Collapsible
        title={t('extras.title')}
        summary={extrasSummary(line.extras)}
        defaultOpen={!extrasEmpty(line.extras)}
        testID="stock-line-extras"
      >
        <ListCard>
          {rows.map((row, i) => (
            <ListRow
              key={row.key}
              label={row.label}
              line={row.answer}
              trailing={
                row.answer ? undefined : (
                  <AppText color="textSecondary" align="right">
                    {t('extras.none')}
                  </AppText>
                )
              }
              onPress={() => setSheet(row.key)}
              last={i === rows.length - 1}
              testID={`stock-line-extra-${row.key}`}
            />
          ))}
        </ListCard>
      </Collapsible>
      {sheet === 'buy' || sheet === 'sell' ? (
        <OfferSheet
          side={sheet}
          start={sheet === 'buy' ? extras.buy : extras.sell}
          onDone={(offer) => write({ ...extras, [sheet]: offer })}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'rates' ? (
        <RatesSheet
          start={extras.rates}
          startDefault={extras.defaultRate}
          onDone={(rates, defaultRate) => write({ ...extras, rates, defaultRate })}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'reminders' ? (
        <RemindersSheet
          start={extras.reminders}
          today={ctx.today}
          onDone={(list) => write({ ...extras, reminders: list })}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </>
  );
}

function OfferSheet({
  side,
  start,
  onDone,
  onClose,
}: {
  side: 'buy' | 'sell';
  start: Offer;
  onDone: (offer: Offer) => void;
  onClose: () => void;
}) {
  const { tokens } = useTheme();
  const [offer, setOffer] = useState<Offer>(start);
  const [tried, setTried] = useState(false);
  const problems = offerProblems(offer, side);
  const error = (field: keyof typeof problems) => {
    const problem = problems[field];
    return tried && problem ? t(OFFER_TEXT[problem]) : undefined;
  };
  const title = side === 'buy' ? t('extras.vendorOffer') : t('extras.customerOffer');
  const id = `stock-line-offer-${side}`;

  return (
    <BottomSheet visible title={title} closeLabel={t('common.done')} onClose={onClose} testID={id}>
      <View style={{ gap: tokens.space.md }}>
        <AppText variant="secondary" color="textSecondary">
          {side === 'buy' ? t('extras.vendorOfferLine') : t('extras.customerOfferLine')}
        </AppText>
        <ChoiceChips
          choices={OFFER_KINDS}
          value={offer.kind}
          onChange={(kind) => setOffer({ ...offer, kind })}
          label={title}
          layout="wrap"
          testID={`${id}-kind`}
        />
        {offer.kind === 'free' ? (
          <FieldRow>
            <FormField
              label={side === 'buy' ? t('extras.payFor') : t('extras.buyFor')}
              value={offer.payFor}
              onChangeText={(v) => setOffer({ ...offer, payFor: v })}
              numeric="whole"
              labelMinLines={2}
              error={error('payFor')}
              testID={`${id}-pay-for`}
            />
            <FormField
              label={t('extras.free')}
              value={offer.free}
              onChangeText={(v) => setOffer({ ...offer, free: v })}
              numeric="whole"
              labelMinLines={2}
              error={error('free')}
              testID={`${id}-free`}
            />
          </FieldRow>
        ) : null}
        {offer.kind === 'percent' ? (
          <FormField
            label={t('extras.percent')}
            value={offer.percent}
            onChangeText={(v) => setOffer({ ...offer, percent: v })}
            numeric="decimal"
            suffix={t('extras.percentSign')}
            error={error('percent')}
            testID={`${id}-percent`}
          />
        ) : null}
        <FormField
          label={t('extras.extraDiscount')}
          value={offer.extraDiscount}
          onChangeText={(v) => setOffer({ ...offer, extraDiscount: v })}
          numeric="decimal"
          suffix={t('extras.percentSign')}
          error={error('extraDiscount')}
          helper={t('extras.amountFromServer')}
          testID={`${id}-discount`}
        />
        <PrimaryButton
          label={t('common.done')}
          onPress={() => {
            setTried(true);
            if (Object.keys(problems).length === 0) onDone(clean(offer));
          }}
          testID={`${id}-done`}
        />
      </View>
    </BottomSheet>
  );
}

/** Only the fields of the chosen kind are kept. */
function clean(offer: Offer): Offer {
  return {
    kind: offer.kind,
    payFor: offer.kind === 'free' ? offer.payFor.trim() : '',
    free: offer.kind === 'free' ? offer.free.trim() : '',
    percent: offer.kind === 'percent' ? offer.percent.trim() : '',
    extraDiscount: offer.extraDiscount.trim(),
  };
}

function RatesSheet({
  start,
  startDefault,
  onDone,
  onClose,
}: {
  start: RateTier[];
  startDefault: string;
  onDone: (rates: RateTier[], defaultRate: string) => void;
  onClose: () => void;
}) {
  const { tokens } = useTheme();
  const [rates, setRates] = useState<RateTier[]>(
    start.length > 0 ? start : [{ name: '', price: '' }],
  );
  const [chosen, setChosen] = useState(startDefault);
  const [tried, setTried] = useState(false);
  // A row left wholly empty is dropped, not a mistake.
  const typed = rates.filter((r) => r.name.trim() !== '' || r.price.trim() !== '');
  const problems = rateProblems(typed);
  const set = (i: number, patch: Partial<RateTier>) =>
    setRates(rates.map((r, at) => (at === i ? { ...r, ...patch } : r)));
  const names = typed.map((r) => r.name.trim()).filter(Boolean);

  return (
    <BottomSheet
      visible
      title={t('extras.rates')}
      closeLabel={t('common.done')}
      onClose={onClose}
      testID="stock-line-rates"
    >
      <View style={{ gap: tokens.space.md }}>
        <AppText variant="secondary" color="textSecondary">
          {t('extras.ratesLine')}
        </AppText>
        {rates.map((rate, i) => {
          const at = typed.indexOf(rate);
          const problem = tried && at >= 0 ? problems[at] : undefined;
          return (
            <View key={i} style={{ gap: tokens.space.xs }}>
              <FieldRow shares={[1.3, 1]}>
                <FormField
                  label={t('extras.rateName')}
                  value={rate.name}
                  onChangeText={(v) => set(i, { name: v })}
                  maxLength={40}
                  error={
                    problem && problem !== 'rate.priceNeeded' ? t(RATE_TEXT[problem]) : undefined
                  }
                  testID={`stock-line-rate-${i}-name`}
                />
                <FormField
                  label={t('extras.ratePrice')}
                  value={rate.price}
                  onChangeText={(v) => set(i, { price: v })}
                  numeric="decimal"
                  prefix={t('stock.rupee')}
                  error={problem === 'rate.priceNeeded' ? t(RATE_TEXT[problem]) : undefined}
                  testID={`stock-line-rate-${i}-price`}
                />
              </FieldRow>
            </View>
          );
        })}
        {rates.length < MAX_RATES ? (
          <TextButton
            label={t('extras.rateAdd')}
            onPress={() => setRates([...rates, { name: '', price: '' }])}
            testID="stock-line-rate-add"
          />
        ) : null}
        {names.length > 0 ? (
          <View style={{ gap: tokens.space.xs }}>
            <AppText variant="secondary" color="textSecondary">
              {t('extras.rateDefault')}
            </AppText>
            <ChoiceChips
              choices={[
                { value: '', label: t('extras.rateDefaultUsual') },
                ...names.map((n) => ({ value: n, label: n })),
              ]}
              value={names.includes(chosen) ? chosen : ''}
              onChange={setChosen}
              label={t('extras.rateDefault')}
              layout="scroll"
              testID="stock-line-rate-default"
            />
          </View>
        ) : null}
        <PrimaryButton
          label={t('common.done')}
          onPress={() => {
            setTried(true);
            if (problems.some((p) => p !== undefined)) return;
            onDone(
              typed.map((r) => ({ name: r.name.trim(), price: r.price.trim() })),
              names.includes(chosen) ? chosen : '',
            );
          }}
          testID="stock-line-rates-done"
        />
      </View>
    </BottomSheet>
  );
}

function RemindersSheet({
  start,
  today,
  onDone,
  onClose,
}: {
  start: LineReminder[];
  today: string;
  onDone: (reminders: LineReminder[]) => void;
  onClose: () => void;
}) {
  const { tokens } = useTheme();
  const [list, setList] = useState<LineReminder[]>(start);
  const [picking, setPicking] = useState<number | null>(null);
  const set = (i: number, patch: Partial<LineReminder>) =>
    setList(list.map((r, at) => (at === i ? { ...r, ...patch } : r)));

  return (
    <>
      <BottomSheet
        visible={picking === null}
        title={t('extras.reminders')}
        closeLabel={t('common.done')}
        onClose={onClose}
        testID="stock-line-reminders"
      >
        <View style={{ gap: tokens.space.md }}>
          <AppText variant="secondary" color="textSecondary">
            {t('extras.remindersLine')}
          </AppText>
          {list.map((reminder, i) => (
            <View key={i} style={{ gap: tokens.space.xs }}>
              <PickerField
                label={t('extras.reminderDay')}
                value={dayLabel(reminder.day)}
                placeholder=""
                icon="calendar"
                onPress={() => setPicking(i)}
                testID={`stock-line-reminder-${i}-day`}
              />
              <FormField
                label={t('extras.reminderNote')}
                value={reminder.note}
                onChangeText={(v) => set(i, { note: v })}
                maxLength={200}
                testID={`stock-line-reminder-${i}-note`}
              />
              <TextButton
                label={t('extras.reminderRemove')}
                onPress={() => setList(list.filter((_, at) => at !== i))}
                testID={`stock-line-reminder-${i}-remove`}
              />
            </View>
          ))}
          {list.length < MAX_REMINDERS ? (
            <TextButton
              label={t('extras.reminderAdd')}
              onPress={() => setList([...list, { day: addDays(today, 30), note: '' }])}
              testID="stock-line-reminder-add"
            />
          ) : null}
          <PrimaryButton
            label={t('common.done')}
            onPress={() => onDone(list.map((r) => ({ day: r.day, note: r.note.trim() })))}
            testID="stock-line-reminders-done"
          />
        </View>
      </BottomSheet>
      <DateSheet
        visible={picking !== null}
        title={t('extras.reminderDay')}
        value={picking !== null ? list[picking]?.day ?? today : today}
        min={today}
        max={addDays(today, 365 * 5)}
        today={today}
        onDone={(day) => {
          if (picking !== null) set(picking, { day });
          setPicking(null);
        }}
        onCancel={() => setPicking(null)}
        testID="stock-line-reminder-date"
      />
    </>
  );
}
