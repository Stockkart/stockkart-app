/**
 * Add or change the items of an open sell estimate, the way the Sell tab builds a bill: type a name
 * or a barcode (a typed barcode with one exact match goes straight in), − / + on each line, and the
 * server's totals. The customer is a name and phone (the server finds or saves that customer).
 * There is no payment here: an estimate is turned into a bill first.
 *
 * It runs the Sell tab's bill controller on this estimate (`POST /cart/upsert` with its id, one
 * change at a time in order); the estimate is read with `GET /estimates/{id}`, which any member of
 * the shop may open, and the Sell tab's own open bill is not touched.
 *
 * Parity: the search box has the camera (one barcode with one exact match goes straight in, like
 * a typed one; several matches show in the list), a line's price, discount and free items open in
 * the same sheet Sell uses, and delivery or other charges can be put on the estimate.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ScrollView, View } from 'react-native';

import type { CartLine, InventoryItem } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  BottomSheet,
  Card,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  ScanCodeSheet,
  Screen,
  SearchField,
  SkeletonList,
  SummaryBar,
  useFormErrors,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused, itemAdded } from '../../theme/haptics';
import { createBillController, lineItemId } from '../sell/billController';
import { ChargesSheet } from '../sell/ChargesSheet';
import { normalisePhone } from '../sell/CustomerScreen';
import { looksLikeBarcode, pickDirectAddMatch, SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { LineSheet } from '../sell/LineSheet';
import { chargesLine } from '../sell/sellView';
import { BillLine, itemCount, resultLine, TotalRow, type Results } from '../sell/SellScreen';
import { estimateStore } from './estimateView';

export function EstimateEditScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { id } = useRoute<RouteProp<RootParams, 'EstimateEdit'>>().params;
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const controller = useMemo(
    () =>
      createBillController({
        client: {
          bill: (purchaseId) => client.sellEstimate(purchaseId),
          changeBill: (request) => client.changeBill(request),
          setBillStatus: (request) => client.setBillStatus(request),
          discardBill: (purchaseId) => client.discardSellEstimate(purchaseId),
          setBillCharges: (request) => client.setBillCharges(request),
          // The estimate exists before this screen opens: never make a sales bill from here.
          createBill: () => Promise.reject(new Error('estimate not loaded')),
        },
        store: estimateStore(id),
        shopId: shop.shopId,
        businessType: shop.verticalId,
      }),
    [client, id, shop.shopId, shop.verticalId],
  );
  const state = useSyncExternalStore(controller.subscribe, controller.state, controller.state);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Results>({ status: 'idle' });
  const [failure, setFailure] = useState<unknown>(null);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [editing, setEditing] = useState<CartLine | null>(null);
  const [charging, setCharging] = useState(false);
  const searchRun = useRef(0);

  useEffect(() => {
    controller.restore().catch((error: unknown) => setFailure(error));
  }, [controller]);

  useEffect(() => {
    const text = query.trim();
    const run = ++searchRun.current;
    if (text === '') {
      setResults({ status: 'idle' });
      return;
    }
    setResults({ status: 'searching' });
    const timer = setTimeout(() => {
      client.search(text, 'scan-sell').then(
        (answer) =>
          run === searchRun.current &&
          setResults({
            status: 'ready',
            items: answer.data ?? [],
            total: answer.page?.totalItems ?? 0,
          }),
        (error: unknown) => run === searchRun.current && setResults({ status: 'failed', error }),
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
      await controller.add(item);
      void itemAdded();
    });
  }

  function submit() {
    const text = query.trim();
    if (!looksLikeBarcode(text)) return;
    void act(async () => {
      const answer = await client.search(text, 'scan-sell');
      const match = pickDirectAddMatch(text, answer.data ?? [], answer.page?.totalItems);
      if (match) {
        setQuery('');
        await controller.add(match);
        void itemAdded();
      }
    });
  }

  // A scanned barcode: one exact match goes straight in; anything else shows in the list.
  function scanned(code: string) {
    setScanOpen(false);
    void act(async () => {
      const answer = await client.search(code, 'scan-sell');
      const match = pickDirectAddMatch(code, answer.data ?? [], answer.page?.totalItems);
      if (match) {
        await controller.add(match);
        void itemAdded();
      } else {
        setQuery(code);
      }
    });
  }

  const estimate = state.bill;
  const lines = estimate?.items ?? [];
  const searching = query.trim() !== '';
  const failureText = failure ? errorText(failure) : null;

  return (
    <Screen
      title={t('sellEstimates.editTitle')}
      onBack={() => navigation.goBack()}
      backTestID="estimate-edit-back"
      testID="estimate-edit"
      footer={
        searching ? undefined : (
          <SummaryBar
            text={dotJoin(estimate?.estimateNo, tn('sell.itemCount', itemCount(lines)))}
            amount={rupees(estimate?.grandTotal)}
            loading={state.busy}
            testID="estimate-edit-bar"
          >
            <PrimaryButton
              label={t('common.done')}
              icon="check"
              disabled={state.busy}
              onPress={() => navigation.goBack()}
              testID="estimate-edit-done"
            />
          </SummaryBar>
        )
      }
    >
      <View style={{ flex: 1, gap: tokens.space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm }}>
          <View style={{ flex: 1 }}>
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
                onPress: () => setScanOpen(true),
                testID: 'estimate-edit-scan',
              }}
              testID="estimate-edit-search"
            />
          </View>
        </View>
        {failureText ? (
          <Notice
            tone="danger"
            title={failureText.title}
            line={failureText.line}
            testID="estimate-edit-error"
          />
        ) : null}
        {searching ? (
          <Picks results={results} onPick={add} />
        ) : state.restoring ? (
          <SkeletonList rows={3} testID="estimate-edit-loading" />
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}
            keyboardShouldPersistTaps="handled"
          >
            <ListCard>
              <ListRow
                icon="person"
                label={estimate?.customerName || t('sell.addCustomer')}
                line={
                  estimate?.customerName
                    ? estimate.customerPhone ?? undefined
                    : t('sell.customerOptional')
                }
                onPress={() => setCustomerOpen(true)}
                disabled={!estimate}
                last
                testID="estimate-edit-customer"
              />
            </ListCard>
            {lines.length === 0 ? (
              <EmptyState sentence={t('sellEstimates.emptyEdit')} testID="estimate-edit-empty" />
            ) : (
              <>
                <Card flush testID="estimate-edit-lines">
                  {lines.map((line, i) => (
                    <BillLine
                      key={lineItemId(line)}
                      line={line}
                      last={i === lines.length - 1}
                      onMinus={() => void act(() => controller.change(line, -1))}
                      onPlus={() => void act(() => controller.change(line, 1))}
                      onEdit={() => setEditing(line)}
                      index={i}
                    />
                  ))}
                </Card>
                <Card testID="estimate-edit-totals">
                  <TotalRow label={t('sell.subTotal')} value={rupees(estimate?.subTotal)} />
                  <TotalRow label={t('sell.gst')} value={rupees(estimate?.taxTotal)} />
                  {estimate?.deliveryCharge ? (
                    <TotalRow
                      label={t('sell.deliveryCharge')}
                      value={rupees(estimate.deliveryCharge)}
                    />
                  ) : null}
                  {estimate?.otherCharges ? (
                    <TotalRow
                      label={t('sell.otherCharges')}
                      value={rupees(estimate.otherCharges)}
                    />
                  ) : null}
                </Card>
                <ListCard>
                  <ListRow
                    icon="plus"
                    label={t('sellCharges.row')}
                    line={chargesLine(estimate)}
                    onPress={() => setCharging(true)}
                    last
                    testID="estimate-edit-charges"
                  />
                </ListCard>
              </>
            )}
          </ScrollView>
        )}
      </View>
      <CustomerSheet
        visible={customerOpen}
        name={estimate?.customerName ?? ''}
        phone={estimate?.customerPhone ?? ''}
        onCancel={() => setCustomerOpen(false)}
        onSave={(name, phone) => {
          setCustomerOpen(false);
          void act(() => controller.setCustomer({ name, ...(phone ? { phone } : {}) }));
        }}
      />
      <ScanCodeSheet
        visible={scanOpen}
        title={t('sell.scan')}
        onCode={scanned}
        onCancel={() => setScanOpen(false)}
        testID="estimate-edit-scan-sheet"
      />
      <LineSheet
        line={editing}
        onClose={() => setEditing(null)}
        onSave={async (line, edit) => {
          setEditing(null);
          await act(() => controller.editLine(line, edit));
        }}
        onRemove={(line) => {
          setEditing(null);
          void act(() => controller.remove(line));
        }}
        testID="estimate-edit-line-sheet"
      />
      <ChargesSheet
        visible={charging}
        bill={estimate}
        onClose={() => setCharging(false)}
        onSave={async (charges) => {
          setCharging(false);
          await act(() => controller.setCharges(charges));
        }}
        testID="estimate-edit-charges-sheet"
      />
    </Screen>
  );
}

/** The batches matching the search; a tap adds one to the estimate. */
function Picks({ results, onPick }: { results: Results; onPick: (item: InventoryItem) => void }) {
  if (results.status === 'idle' || results.status === 'searching') {
    return <SkeletonList rows={4} testID="estimate-edit-results-loading" />;
  }
  if (results.status === 'failed') {
    const text = errorText(results.error);
    return <Notice tone="danger" title={text.title} testID="estimate-edit-results-error" />;
  }
  if (results.items.length === 0) {
    return <EmptyState sentence={t('sell.noMatch')} testID="estimate-edit-no-match" />;
  }
  return (
    <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
      <ListCard testID="estimate-edit-results">
        {results.items.map((item, i) => (
          <ListRow
            key={item.id}
            icon="plus"
            label={item.name ?? t('common.unnamed')}
            line={resultLine(item)}
            amount={rupees(item.priceToRetail)}
            onPress={() => onPick(item)}
            accessibilityLabel={t('sell.addItem', {
              name: item.name ?? t('common.unnamed'),
              price: rupees(item.priceToRetail),
            })}
            last={i === results.items.length - 1}
            testID={`estimate-edit-result-${item.id}`}
          />
        ))}
      </ListCard>
    </ScrollView>
  );
}

function CustomerSheet({
  visible,
  name: startName,
  phone: startPhone,
  onCancel,
  onSave,
}: {
  visible: boolean;
  name: string;
  phone: string;
  onCancel: () => void;
  onSave: (name: string, phone: string | null) => void;
}) {
  const { tokens } = useTheme();
  const [name, setName] = useState(startName);
  const [phone, setPhone] = useState(startPhone);
  const form = useFormErrors<'name' | 'phone'>();
  const clearAll = form.clearAll;
  useEffect(() => {
    if (visible) {
      setName(startName);
      setPhone(startPhone);
      clearAll();
    }
  }, [visible, startName, startPhone, clearAll]);

  function save() {
    const trimmed = name.trim();
    const ten = phone.trim() ? normalisePhone(phone) : null;
    const ok = form.show({
      name: trimmed ? undefined : t('customer.nameMissing'),
      phone: phone.trim() && !ten ? t('customer.phoneInvalid') : undefined,
    });
    if (!ok) return;
    onSave(trimmed, ten);
  }

  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      testID="estimate-customer"
      title={t('customer.title')}
    >
      <View style={{ gap: tokens.space.md }}>
        <FormField
          label={t('customer.name')}
          value={name}
          onChangeText={form.changing('name', setName)}
          autoCapitalize="words"
          {...form.field('name')}
          testID="estimate-customer-name"
        />
        <FormField
          label={t('sellEstimates.phoneOptional')}
          value={phone}
          onChangeText={form.changing('phone', setPhone)}
          keyboardType="phone-pad"
          maxLength={14}
          {...form.field('phone')}
          testID="estimate-customer-phone"
        />
        <PrimaryButton
          label={t('sellEstimates.saveCustomer')}
          onPress={save}
          testID="estimate-customer-save"
        />
      </View>
    </BottomSheet>
  );
}
