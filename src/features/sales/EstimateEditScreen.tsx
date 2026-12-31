/**
 * Add or change the items of an open sell estimate, the way the Sell tab builds a bill: type a name
 * or a barcode (a typed barcode with one exact match goes straight in), − / + on each line, and the
 * server's totals. The customer is a name and phone (the server finds or saves that customer).
 * There is no payment here: an estimate is turned into a bill first.
 *
 * It runs the Sell tab's bill controller on this estimate (`POST /cart/upsert` with its id, one
 * change at a time in order); the estimate is read with `GET /estimates/{id}`, which any member of
 * the shop may open, and the Sell tab's own open bill is not touched.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import type { InventoryItem } from '../../api/contracts';
import { useServices, useShop } from '../../app/services';
import {
  AppText,
  BottomSheet,
  Card,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SearchField,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { actionRefused, itemAdded } from '../../theme/haptics';
import { createBillController, lineItemId } from '../sell/billController';
import { normalisePhone } from '../sell/CustomerScreen';
import { looksLikeBarcode, pickDirectAddMatch, SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { stockLine } from '../products/productView';
import { BillLine, TotalRow, type Results } from '../sell/SellScreen';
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

  const estimate = state.bill;
  const lines = estimate?.items ?? [];
  const searching = query.trim() !== '';
  const failureText = failure ? errorText(failure) : null;

  return (
    <Screen
      title={estimate?.estimateNo ?? t('sellEstimates.editTitle')}
      onBack={() => navigation.goBack()}
      backTestID="estimate-edit-back"
      testID="estimate-edit"
      footer={
        searching ? undefined : (
          <PrimaryButton
            label={t('common.done')}
            icon="check"
            disabled={state.busy}
            onPress={() => navigation.goBack()}
            testID="estimate-edit-done"
          />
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
              testID="estimate-edit-search"
            />
          </View>
          {state.busy ? (
            <ActivityIndicator
              color={tokens.color.brand}
              accessibilityLabel={t('sell.saving')}
              testID="estimate-edit-busy"
            />
          ) : null}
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
                      index={i}
                    />
                  ))}
                </Card>
                <Card testID="estimate-edit-totals">
                  <TotalRow label={t('sell.subTotal')} value={rupees(estimate?.subTotal)} />
                  <TotalRow label={t('sell.gst')} value={rupees(estimate?.taxTotal)} />
                  <TotalRow label={t('sell.total')} value={rupees(estimate?.grandTotal)} strong />
                </Card>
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
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  useEffect(() => {
    if (visible) {
      setName(startName);
      setPhone(startPhone);
      setErrors({});
    }
  }, [visible, startName, startPhone]);

  function save() {
    const trimmed = name.trim();
    const ten = phone.trim() ? normalisePhone(phone) : null;
    const next = {
      ...(trimmed ? {} : { name: t('customer.nameMissing') }),
      ...(phone.trim() && !ten ? { phone: t('customer.phoneInvalid') } : {}),
    };
    setErrors(next);
    if (next.name || next.phone) return;
    onSave(trimmed, ten);
  }

  return (
    <BottomSheet
      visible={visible}
      closeLabel={t('common.cancel')}
      onClose={onCancel}
      testID="estimate-customer"
    >
      <View style={{ gap: tokens.space.md }}>
        <AppText variant="heading" accessibilityRole="header">
          {t('customer.title')}
        </AppText>
        <FormField
          label={t('customer.name')}
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          error={errors.name}
          testID="estimate-customer-name"
        />
        <FormField
          label={t('sellEstimates.phoneOptional')}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          maxLength={14}
          error={errors.phone}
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
