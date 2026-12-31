/**
 * Throw away (any staff member): find the ingredient (two letters or more), type the whole amount
 * in its unit, pick why (Rotten, Spilled, Expired, Other), add a note if wanted, "Throw away". The
 * server takes it off stock and is never refused for low stock: what it could not take off comes
 * back as a shortfall, and the screen asks for a count soon (web `CafeThrowAwayPage.tsx`).
 *
 * One request id per entry: kept on every retry while the server may have saved it (so a lost
 * answer is stored once), a new one after an answer (`cafeForms.requestIdAfter`).
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { ProductSuggestion } from '../../api/contracts';
import type { CafeWaste, CafeWasteReason } from '../../api/cafeContracts';
import { useServices } from '../../app/services';
import {
  AppText,
  ChoiceChips,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  SkeletonList,
  useFormErrors,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { attemptId } from '../../lib/ids';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused } from '../../theme/haptics';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { requestIdAfter, unitLabel, unitName, WASTE_NOTE_MAX, wasteAmount } from './cafeForms';

const REASONS: readonly Choice<CafeWasteReason>[] = [
  { value: 'ROTTEN', label: t('cafe.rotten') },
  { value: 'SPILLED', label: t('cafe.spilled') },
  { value: 'EXPIRED', label: t('cafe.expired') },
  { value: 'OTHER', label: t('cafe.other') },
];

/** The notice after a save, in the server's numbers. */
export function wasteDoneText(waste: CafeWaste): { title: string; line?: string } {
  const unit = unitLabel(waste.baseUnit);
  const title = t('cafe.wasteDone', {
    name: waste.productName ?? '',
    amount: waste.deducted ?? 0,
    unit,
  });
  return (waste.shortfall ?? 0) > 0
    ? { title, line: t('cafe.wasteShortfall', { amount: waste.shortfall ?? 0, unit }) }
    : { title };
}

export function CafeThrowAwayScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { tokens } = useTheme();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<ProductSuggestion[] | null>(null);
  const [item, setItem] = useState<ProductSuggestion | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState<CafeWasteReason | null>(null);
  const [note, setNote] = useState('');
  const [requestId, setRequestId] = useState(() => attemptId());
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [done, setDone] = useState<CafeWaste | null>(null);
  const form = useFormErrors<'item' | 'amount' | 'reason'>();
  const run = useRef(0);

  useEffect(() => {
    const text = query.trim();
    const id = ++run.current;
    if (text.length < 2) {
      setFound(null);
      return;
    }
    const timer = setTimeout(() => {
      client.suggestProducts(text).then(
        (list) => id === run.current && setFound(list),
        () => id === run.current && setFound([]),
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, client]);

  const quantity = wasteAmount(amount);

  async function save() {
    if (saving) return;
    const ok = form.show({
      item: item ? undefined : t('cafe.pickIngredient'),
      amount: quantity == null ? t('cafe.wholeAmount') : undefined,
      reason: reason ? undefined : t('cafe.pickReason'),
    });
    if (!ok || !item || quantity == null || !reason) return;
    setSaving(true);
    setFailure(null);
    try {
      const saved = await client.throwAway({
        requestId,
        productId: item.id,
        quantity,
        reason,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setDone(saved);
      setItem(null);
      setAmount('');
      setReason(null);
      setNote('');
      setRequestId(attemptId());
    } catch (error) {
      void actionRefused();
      setFailure(error);
      setRequestId(requestIdAfter(error, requestId));
    } finally {
      setSaving(false);
    }
  }

  const failureText = failure ? errorText(failure) : null;
  const doneText = done ? wasteDoneText(done) : null;

  return (
    <Screen
      title={t('web.cafeThrowAway')}
      onBack={() => navigation.goBack()}
      backTestID="waste-back"
      scroll
      scrollRef={form.scrollRef}
      testID="waste"
      footer={
        <PrimaryButton
          label={t('web.cafeThrowAway')}
          onPress={() => void save()}
          loading={saving}
          disabled={saving}
          testID="waste-save"
        />
      }
    >
      <View style={{ gap: tokens.space.md }}>
        {doneText ? (
          <Notice
            tone={(done?.shortfall ?? 0) > 0 ? 'warning' : 'success'}
            title={doneText.title}
            line={doneText.line}
            testID="waste-done"
          />
        ) : null}
        {failureText ? (
          <Notice tone="danger" title={failureText.title} testID="waste-error" />
        ) : null}
        {item ? (
          <ListCard>
            <ListRow
              icon="products"
              label={item.name}
              line={t('cafe.countedIn', { unit: unitName(item.baseUnit) })}
              onPress={() => {
                setItem(null);
                setQuery('');
              }}
              accessibilityLabel={t('cafe.changeIngredient', { name: item.name })}
              last
              testID="waste-item"
            />
          </ListCard>
        ) : (
          <View ref={form.anchor('item')} style={{ gap: tokens.space.sm }}>
            <SearchField
              value={query}
              onChangeText={form.changing('item', setQuery)}
              placeholder={t('cafe.findIngredient')}
              label={t('cafe.findIngredient')}
              clearLabel={t('common.clear')}
              testID="waste-search"
            />
            {query.trim().length >= 2 && found == null ? (
              <SkeletonList rows={2} testID="waste-searching" />
            ) : found && found.length === 0 ? (
              <Notice tone="info" title={t('cafe.noIngredient')} testID="waste-none" />
            ) : found ? (
              <ListCard>
                {found.map((p, i) => (
                  <ListRow
                    key={p.id}
                    label={p.name}
                    line={t('cafe.countedIn', { unit: unitName(p.baseUnit) })}
                    onPress={() => {
                      form.clear('item');
                      setItem(p);
                      setDone(null);
                    }}
                    last={i === found.length - 1}
                    testID={`waste-pick-${p.id}`}
                  />
                ))}
              </ListCard>
            ) : null}
            {form.errors.item ? (
              <AppText
                variant="secondary"
                color="danger"
                accessibilityLiveRegion="polite"
                testID="waste-item-error"
              >
                {form.errors.item}
              </AppText>
            ) : null}
          </View>
        )}
        <FormField
          label={t('cafe.amount')}
          value={amount}
          onChangeText={form.changing('amount', setAmount)}
          numeric="whole"
          suffix={item ? unitLabel(item.baseUnit) : undefined}
          {...form.field('amount')}
          testID="waste-amount"
        />
        <View ref={form.anchor('reason')} style={{ gap: tokens.space.xs }}>
          <AppText variant="secondary" color="textSecondary">
            {t('cafe.why')}
          </AppText>
          <ChoiceChips
            choices={REASONS}
            value={reason}
            onChange={form.changing('reason', setReason)}
            label={t('cafe.why')}
            layout="fill"
            testID="waste-reason"
          />
          {form.errors.reason ? (
            <AppText
              variant="secondary"
              color="danger"
              accessibilityLiveRegion="polite"
              testID="waste-reason-error"
            >
              {form.errors.reason}
            </AppText>
          ) : null}
        </View>
        <FormField
          label={t('cafe.noteOptional')}
          value={note}
          onChangeText={setNote}
          maxLength={WASTE_NOTE_MAX}
          testID="waste-note"
        />
      </View>
    </Screen>
  );
}
