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
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CartLine, InventoryItem } from '../../api/contracts';
import { useBill, useServices, useShop } from '../../app/services';
import {
  AppText,
  Card,
  ConfirmSheet,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  QuantityStepper,
  SCREEN_PADDING,
  SearchField,
  SkeletonList,
  TextButton,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import type { RootNavigation, TabParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused, itemAdded } from '../../theme/haptics';
import { canSellOnPhone, webLink } from '../featureMap';
import { stockLine } from '../products/productView';
import { lineItemId } from './billController';
import { looksLikeBarcode, pickDirectAddMatch, SEARCH_DEBOUNCE_MS } from './directAdd';

export type Results =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'ready'; items: InventoryItem[]; total: number }
  | { status: 'failed'; error: unknown };

export function SellScreen() {
  const shop = useShop();
  const { openUrl, webUrl } = useServices();
  if (!canSellOnPhone(shop.verticalId)) {
    return (
      <SellFrame>
        <Notice
          tone="info"
          icon="computer"
          title={t('sell.cafeOnComputer')}
          action={{
            label: t('common.openOnComputer'),
            icon: 'external',
            onPress: () => openUrl(webLink(webUrl, { path: '/dashboard/cafe-orders' })),
          }}
          testID="sell-cafe"
        />
      </SellFrame>
    );
  }
  return <SellCounter />;
}

function SellFrame({ children }: { children: ReactNode }) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: tokens.color.bgCanvas,
        paddingTop: insets.top + SCREEN_PADDING,
        paddingHorizontal: SCREEN_PADDING,
        gap: tokens.space.md,
      }}
      testID="sell"
    >
      <AppText variant="title" accessibilityRole="header">
        {t('sell.title')}
      </AppText>
      {children}
    </View>
  );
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
            <EmptyState sentence={t('sell.empty')} testID="sell-empty" />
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
                <View
                  style={{
                    height: 1,
                    backgroundColor: tokens.color.borderDefault,
                    marginVertical: tokens.space.sm,
                  }}
                />
                <TotalRow label={t('sell.total')} value={rupees(current?.grandTotal)} strong />
              </Card>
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
        <View style={{ paddingHorizontal: SCREEN_PADDING, paddingVertical: tokens.space.sm }}>
          <PrimaryButton
            label={t('sell.pay', { amount: rupees(current?.grandTotal) })}
            onPress={() => navigation.navigate('Pay')}
            disabled={state.busy}
            testID="sell-pay"
          />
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
  const { tokens } = useTheme();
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
    <FlatList
      data={results.items}
      keyExtractor={(item) => item.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: SCREEN_PADDING, paddingBottom: SCREEN_PADDING }}
      ItemSeparatorComponent={() => <View style={{ height: tokens.space.sm }} />}
      renderItem={({ item }) => (
        <ListCard>
          <ListRow
            icon="products"
            label={item.name ?? t('common.unnamed')}
            line={[
              item.companyName,
              stockLine(item),
              item.batchNo ? t('sell.batch', { batch: item.batchNo }) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            trailing={<AppText>{rupees(item.priceToRetail)}</AppText>}
            onPress={() => onPick(item)}
            accessibilityLabel={t('sell.addItem', {
              name: item.name ?? t('common.unnamed'),
              price: rupees(item.priceToRetail),
            })}
            last
            testID={`sell-result-${item.id}`}
          />
        </ListCard>
      )}
      testID="sell-results"
    />
  );
}

export function BillLine({
  line,
  last,
  onMinus,
  onPlus,
  index,
}: {
  line: CartLine;
  last: boolean;
  onMinus: () => void;
  onPlus: () => void;
  index: number;
}) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        padding: tokens.space.md,
        gap: tokens.space.sm,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: tokens.color.borderDefault,
      }}
      testID={`sell-line-${index}`}
    >
      <View style={{ flexDirection: 'row', gap: tokens.space.sm }}>
        <AppText style={{ flex: 1 }}>{line.name}</AppText>
        <AppText testID={`sell-line-${index}-total`}>{rupees(line.totalAmount)}</AppText>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppText variant="secondary" color="textSecondary">
          {t('sell.each', { price: rupees(line.priceToRetail) })}
        </AppText>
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
