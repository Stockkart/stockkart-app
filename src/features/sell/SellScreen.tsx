/**
 * Sell: make a bill at the counter. Scan with the camera (the barcode button) or type a name or a
 * barcode; a typed barcode with one exact match goes straight into the bill (the web's rule), any
 * other text shows the matching batches to pick from. The bill below lists each line with − / +,
 * and the server's totals. "Pay" opens the payment screen.
 *
 * Every change goes to the server at once (`billController`), so the bill survives closing the app
 * and the totals are always the server's. A cafe shop sees that its billing is on the computer.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CartLine, InventoryItem } from '../../api/contracts';
import { useBill, useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  ConfirmSheet,
  EmptyState,
  Icon,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  QuantityStepper,
  SCREEN_PADDING,
  SearchField,
  SkeletonList,
  SummaryBar,
  TextButton,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { useFocusReload } from '../../lib/useFocusReload';
import type { RootNavigation, TabParams } from '../../navigation/routes';
import { typeScale, useTheme } from '../../theme';
import { actionRefused, itemAdded } from '../../theme/haptics';
// wave 7: cafe
import { CafeOrdersTab } from '../cafe/CafeOrdersTab';
import { stockLine } from '../products/productView';
import { lineItemId, type LineEdit } from './billController';
import { ChargesSheet } from './ChargesSheet';
import { LineSheet } from './LineSheet';
import { chargesLine, heldBills, lineTerms } from './sellView';
import { looksLikeBarcode, pickDirectAddMatch, SEARCH_DEBOUNCE_MS } from './directAdd';

export type Results =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'ready'; items: InventoryItem[]; total: number }
  | { status: 'failed'; error: unknown };

export function SellScreen() {
  const shop = useShop();
  // wave 7: a cafe's Sell tab is its Orders (tables, menu, kitchen tickets).
  if (shop.verticalId === 'cafe') return <CafeOrdersTab />;
  return <SellCounter />;
}

function SellCounter() {
  const { client } = useServices();
  const { bill, state } = useBill();
  const navigation = useNavigation<RootNavigation>();
  const route = useRoute<RouteProp<TabParams, 'Sell'>>();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Results>({ status: 'idle' });
  const [failure, setFailure] = useState<unknown>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const searchRun = useRef(0);
  // Parity (selling): a line's price sheet, the charges sheet, and how many bills are held.
  const [editing, setEditing] = useState<CartLine | null>(null);
  const [charging, setCharging] = useState(false);
  const [heldCount, setHeldCount] = useState(0);
  const billId = state.bill?.purchaseId ?? null;
  const [heldRun, setHeldRun] = useState(0);
  // Back on this screen (from Held bills, an estimate, a payment): count again.
  useFocusReload(() => setHeldRun((n) => n + 1));
  useEffect(() => {
    if (state.restoring) return;
    let live = true;
    client.openBills().then(
      (open) => {
        if (live) setHeldCount(heldBills(open, billId).length);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [client, billId, heldRun, state.restoring]);

  // A scan with several matches comes back here with its barcode in the search box.
  const routeQuery = route.params?.query;
  const routeNonce = route.params?.nonce;
  useEffect(() => {
    if (routeQuery) setQuery(routeQuery);
  }, [routeQuery, routeNonce]);

  // Debounced search; a newer keystroke cancels an older answer.
  useEffect(() => {
    const text = query.trim();
    const id = ++searchRun.current;
    if (text === '') {
      setResults({ status: 'idle' });
      return;
    }
    setResults({ status: 'searching' });
    const timer = setTimeout(() => {
      client.search(text, 'scan-sell').then(
        (answer) => {
          if (id !== searchRun.current) return;
          setResults({
            status: 'ready',
            items: answer.data ?? [],
            total: answer.page?.totalItems ?? 0,
          });
        },
        (error: unknown) => {
          if (id !== searchRun.current) return;
          setResults({ status: 'failed', error });
        },
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, client]);

  async function act(work: () => Promise<void>) {
    setFailure(null);
    try {
      await work();
    } catch (error) {
      void actionRefused();
      setFailure(error);
    }
  }

  function add(item: InventoryItem) {
    setQuery('');
    void act(async () => {
      await bill.add(item);
      void itemAdded();
    });
  }

  // Enter on a typed barcode: one exact match goes straight in (the web's rule).
  function submit() {
    const text = query.trim();
    if (!looksLikeBarcode(text)) return;
    void act(async () => {
      const answer = await client.search(text, 'scan-sell');
      const match = pickDirectAddMatch(text, answer.data ?? [], answer.page?.totalItems);
      if (match) {
        setQuery('');
        await bill.add(match);
        void itemAdded();
      }
    });
  }

  const current = state.bill;
  const lines = current?.items ?? [];
  const searching = query.trim() !== '';
  const failureText = failure ? errorText(failure) : null;

  return (
    <View style={{ flex: 1, backgroundColor: tokens.color.bgCanvas }} testID="sell">
      <View
        style={{
          paddingTop: insets.top + SCREEN_PADDING,
          paddingHorizontal: SCREEN_PADDING,
          gap: tokens.space.md,
          paddingBottom: tokens.space.sm,
        }}
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <AppText variant="title" accessibilityRole="header">
            {t('sell.title')}
          </AppText>
          {state.busy ? (
            <ActivityIndicator
              color={tokens.color.brand}
              accessibilityLabel={t('sell.saving')}
              testID="sell-busy"
            />
          ) : null}
        </View>
        <SearchField
          value={query}
          onChangeText={setQuery}
          onSubmit={submit}
          placeholder={t('sell.searchPlaceholder')}
          label={t('sell.searchLabel')}
          clearLabel={t('common.clear')}
          action={{
            icon: 'scan',
            label: t('sell.scan'),
            onPress: () => navigation.navigate('Scanner'),
            testID: 'sell-scan',
          }}
          testID="sell-search"
        />
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="sell-error"
          />
        ) : null}
      </View>

      {searching ? (
        <SearchResults results={results} onPick={add} />
      ) : state.restoring ? (
        <View style={{ paddingHorizontal: SCREEN_PADDING }}>
          <SkeletonList rows={3} testID="sell-skeleton" />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: SCREEN_PADDING,
            gap: tokens.space.md,
            paddingBottom: SCREEN_PADDING,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <ListCard>
            <ListRow
              icon="person"
              label={current?.customerName ? current.customerName : t('sell.addCustomer')}
              line={
                current?.customerName
                  ? current.customerPhone ?? undefined
                  : t('sell.customerOptional')
              }
              onPress={() => navigation.navigate('Customer')}
              last
              testID="sell-customer"
            />
          </ListCard>
          {lines.length === 0 ? (
            <>
              <EmptyState sentence={t('sell.empty')} testID="sell-empty" />
              {heldCount > 0 ? (
                <ListCard>
                  <ListRow
                    icon="sell"
                    label={t('sell.held')}
                    line={tn('sell.heldCount', heldCount)}
                    onPress={() => navigation.navigate('HeldBills')}
                    last
                    testID="sell-held"
                  />
                </ListCard>
              ) : null}
            </>
          ) : (
            <>
              <Card flush testID="sell-lines">
                {lines.map((line, i) => (
                  <BillLine
                    key={lineItemId(line)}
                    line={line}
                    last={i === lines.length - 1}
                    onMinus={() => void act(() => bill.change(line, -1))}
                    onPlus={() => void act(() => bill.change(line, 1))}
                    onEdit={() => setEditing(line)}
                    index={i}
                  />
                ))}
              </Card>
              <Card testID="sell-totals">
                <TotalRow label={t('sell.subTotal')} value={rupees(current?.subTotal)} />
                <TotalRow label={t('sell.gst')} value={rupees(current?.taxTotal)} />
                {current?.discountTotal ? (
                  <TotalRow label={t('sell.discount')} value={rupees(current.discountTotal)} />
                ) : null}
                {current?.deliveryCharge ? (
                  <TotalRow
                    label={t('sell.deliveryCharge')}
                    value={rupees(current.deliveryCharge)}
                  />
                ) : null}
                {current?.otherCharges ? (
                  <TotalRow label={t('sell.otherCharges')} value={rupees(current.otherCharges)} />
                ) : null}
              </Card>
              <ListCard testID="sell-options">
                <ListRow
                  icon="plus"
                  label={t('sellCharges.row')}
                  line={chargesLine(current)}
                  onPress={() => setCharging(true)}
                  testID="sell-charges"
                />
                <ListRow
                  icon="clock"
                  label={t('sell.hold')}
                  line={t('sell.holdLine')}
                  onPress={() => void act(() => bill.hold())}
                  last={heldCount === 0}
                  testID="sell-hold"
                />
                {heldCount > 0 ? (
                  <ListRow
                    icon="sell"
                    label={t('sell.held')}
                    line={tn('sell.heldCount', heldCount)}
                    onPress={() => navigation.navigate('HeldBills')}
                    last
                    testID="sell-held"
                  />
                ) : null}
              </ListCard>
              <TextButton
                label={t('sell.discard')}
                onPress={() => setConfirmDiscard(true)}
                testID="sell-discard"
              />
            </>
          )}
        </ScrollView>
      )}

      {!searching && lines.length > 0 ? (
        <View
          style={{
            paddingHorizontal: SCREEN_PADDING,
            paddingVertical: tokens.space.sm,
            borderTopWidth: 1,
            borderTopColor: tokens.color.borderDefault,
            backgroundColor: tokens.color.bgCanvas,
          }}
        >
          <SummaryBar
            text={tn('sell.itemCount', itemCount(lines))}
            amount={rupees(current?.grandTotal)}
            loading={state.busy}
            testID="sell-bar"
          >
            <PrimaryButton
              label={t('sell.payNow')}
              onPress={() => navigation.navigate('Pay')}
              disabled={state.busy}
              testID="sell-pay"
            />
          </SummaryBar>
        </View>
      ) : null}

      <ConfirmSheet
        visible={confirmDiscard}
        question={t('sell.discardQuestion')}
        explanation={t('sell.discardExplanation')}
        confirmLabel={t('sell.discardConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setConfirmDiscard(false);
          void act(() => bill.discard());
        }}
        onCancel={() => setConfirmDiscard(false)}
        testID="sell-discard-sheet"
      />
      <LineSheet
        line={editing}
        onClose={() => setEditing(null)}
        onSave={async (line: CartLine, edit: LineEdit) => {
          setEditing(null);
          await act(() => bill.editLine(line, edit));
        }}
        onRemove={(line) => {
          setEditing(null);
          void act(() => bill.remove(line));
        }}
        testID="sell-line-sheet"
      />
      <ChargesSheet
        visible={charging}
        bill={current}
        onClose={() => setCharging(false)}
        onSave={async (charges) => {
          setCharging(false);
          await act(() => bill.setCharges(charges));
        }}
        testID="sell-charges-sheet"
      />
    </View>
  );
}

function SearchResults({
  results,
  onPick,
}: {
  results: Results;
  onPick: (item: InventoryItem) => void;
}) {
  if (results.status === 'searching' || results.status === 'idle') {
    return (
      <View style={{ paddingHorizontal: SCREEN_PADDING }}>
        <SkeletonList rows={4} testID="sell-results-loading" />
      </View>
    );
  }
  if (results.status === 'failed') {
    const text = errorText(results.error);
    return (
      <View style={{ paddingHorizontal: SCREEN_PADDING }}>
        <Notice tone="danger" title={text.title} line={text.line} testID="sell-results-error" />
      </View>
    );
  }
  if (results.items.length === 0) {
    return <EmptyState sentence={t('sell.noMatch')} testID="sell-no-match" />;
  }
  return (
    <ScrollView
      style={{ flex: 1 }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: SCREEN_PADDING, paddingBottom: SCREEN_PADDING }}
      testID="sell-results"
    >
      <ListCard>
        {results.items.map((item, i) => (
          <ListRow
            key={item.id}
            label={item.name ?? t('common.unnamed')}
            line={resultLine(item)}
            amount={rupees(item.priceToRetail)}
            onPress={() => onPick(item)}
            accessibilityLabel={t('sell.addItem', {
              name: item.name ?? t('common.unnamed'),
              price: rupees(item.priceToRetail),
            })}
            last={i === results.items.length - 1}
            testID={`sell-result-${item.id}`}
          />
        ))}
      </ListCard>
    </ScrollView>
  );
}

/** A search row's second line: company, stock left, batch. */
export function resultLine(item: InventoryItem): string {
  return dotJoin(
    item.companyName,
    stockLine(item),
    item.batchNo ? t('sell.batch', { batch: item.batchNo }) : null,
  );
}

/** Units on the bill (2 Parle-G + 1 salt = 3), for the pinned bar. */
export function itemCount(lines: readonly Pick<CartLine, 'quantity'>[]): number {
  const units = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
  return Math.round(units * 1000) / 1000;
}

export function BillLine({
  line,
  last,
  onMinus,
  onPlus,
  onEdit,
  index,
}: {
  line: CartLine;
  last: boolean;
  onMinus: () => void;
  onPlus: () => void;
  /** Opens the line's price and discount sheet; without it the line only shows its price. */
  onEdit?: () => void;
  index: number;
}) {
  const { tokens } = useTheme();
  // A cafe dish is priced on the menu: only a stock line's price is changed on the bill.
  const editable = Boolean(onEdit) && line.sellMode !== 'menu';
  return (
    <View
      style={{
        paddingHorizontal: tokens.space.md,
        paddingTop: tokens.space.sm,
        paddingBottom: tokens.space.xs,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: tokens.color.borderDefault,
      }}
      testID={`sell-line-${index}`}
    >
      <View style={{ flexDirection: 'row', gap: tokens.space.md }}>
        <AppText style={{ flex: 1 }}>{line.name}</AppText>
        <AppText
          align="right"
          style={{ fontFamily: typeScale.buttonPrimary.fontFamily }}
          testID={`sell-line-${index}-total`}
        >
          {rupees(line.totalAmount)}
        </AppText>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: tokens.space.sm,
        }}
      >
        {editable ? (
          <Pressable
            onPress={onEdit}
            accessibilityRole="button"
            accessibilityLabel={t('sellLine.edit', { name: line.name })}
            hitSlop={8}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: tokens.space.xs,
              minHeight: 44,
            }}
            testID={`sell-line-${index}-edit`}
          >
            <AppText variant="secondary" color="brand" style={{ flexShrink: 1 }}>
              {lineTerms(line)}
            </AppText>
            <Icon name="edit" size={16} color="brand" />
          </Pressable>
        ) : (
          <AppText variant="secondary" color="textSecondary" style={{ flex: 1 }}>
            {lineTerms(line)}
          </AppText>
        )}
        <QuantityStepper
          quantity={line.quantity}
          onMinus={onMinus}
          onPlus={onPlus}
          minusLabel={
            line.quantity <= 1
              ? t('sell.removeLine', { name: line.name })
              : t('sell.oneLess', { name: line.name, count: line.quantity })
          }
          plusLabel={t('sell.oneMore', { name: line.name, count: line.quantity })}
          testID={`sell-line-${index}-qty`}
        />
      </View>
    </View>
  );
}

export function TotalRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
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
        variant={strong ? 'heading' : 'body'}
        color={strong ? 'textPrimary' : 'textSecondary'}
      >
        {label}
      </AppText>
      <AppText variant={strong ? 'heading' : 'body'}>{value}</AppText>
    </View>
  );
}
