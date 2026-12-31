/**
 * History (the web's History page): Sales, Purchases and Returns as chips over one list each.
 *
 * - Sales: `GET /purchases/search`, newest first, by date chip (Today, 7 days, 30 days, All) and
 *   one search box (an invoice number, or a customer's name / phone). Only paid and cancelled bills
 *   with a number show (`shownSales`). A row opens the bill.
 * - Purchases: the vendor bills (`GET /vendor-purchase-invoices`, the server has no date filter);
 *   a row opens the bill, with Return to vendor and Count this bill.
 * - Returns (when the shop's capabilities allow them): Customer / Supplier, newest first; a tap
 *   on a row shares its credit note or debit note (a line above the list says so).
 *
 * Rows are one name line and one detail line with the amount at the right (`ListRow amount`),
 * all in one card.
 *
 * The same screen opens from More → Return to customer (Sales, paid bills, a row opens the return)
 * and More → Return to vendor (Purchases): the returns start from the bill, as on the web.
 */
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import type {
  CustomerReturn,
  SaleSummary,
  VendorBillSummary,
  VendorReturn,
} from '../../api/contracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  ChoiceChips,
  ListRow,
  Notice,
  Screen,
  SearchField,
  talkbackLabel,
  type Choice,
} from '../../components';
import { t, tn } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { dotJoin } from '../../lib/text';
import { todayIst } from '../../lib/today';
import { useFocusReload } from '../../lib/useFocusReload';
import type { RootNavigation, RootParams } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { PagedList } from './PagedList';
import {
  dateTimeIst,
  methodLabel,
  rowDay,
  saleSearchOf,
  saleStatusLabel,
  shownSales,
  type DateRange,
  type HistoryTab,
  type ReturnSide,
} from './salesView';
import { useDebounced } from './useDebounced';
import { usePaged } from './usePaged';
import { useSharePdf } from './useSharePdf';

type Mode = 'history' | 'pickSale' | 'pickBill';

const RANGES: readonly Choice<DateRange>[] = [
  { value: 'today', label: t('history.today') },
  { value: 'week', label: t('history.week') },
  { value: 'month', label: t('history.month') },
  { value: 'all', label: t('history.all') },
];

export function HistoryScreen() {
  return <History mode="history" />;
}

export function ReturnToCustomerScreen() {
  // From a customer's page the search starts with that customer.
  const search = useRoute<RouteProp<RootParams, 'ReturnToCustomer'>>().params?.search;
  return <History mode="pickSale" search={search} />;
}

export function ReturnToVendorScreen() {
  return <History mode="pickBill" />;
}

/** The shop's return switches; a missing flag means on (the web's `capability-guards.ts`). */
export function useReturnFlags(): { customer: boolean; vendor: boolean; ready: boolean } {
  const shopData = useShopData();
  const features =
    shopData.state.status === 'ready' ? shopData.state.data.capabilities.features : null;
  return {
    customer: features?.customerReturn !== false,
    vendor: features?.vendorReturn !== false,
    ready: shopData.state.status === 'ready',
  };
}

function History({ mode, search }: { mode: Mode; search?: string }) {
  const navigation = useNavigation<RootNavigation>();
  const { tokens } = useTheme();
  const flags = useReturnFlags();
  const [tab, setTab] = useState<HistoryTab>(mode === 'pickBill' ? 'purchases' : 'sales');
  const tabs: Choice<HistoryTab>[] = [
    { value: 'sales', label: t('history.sales') },
    { value: 'purchases', label: t('history.purchases') },
    ...(flags.customer || flags.vendor
      ? [{ value: 'returns' as const, label: t('history.returns') }]
      : []),
  ];
  const title =
    mode === 'pickSale'
      ? t('web.returnToCustomer')
      : mode === 'pickBill'
      ? t('web.returnToVendor')
      : t('history.title');
  const off =
    flags.ready &&
    ((mode === 'pickSale' && !flags.customer) || (mode === 'pickBill' && !flags.vendor));

  return (
    <Screen
      title={title}
      onBack={() => navigation.goBack()}
      backTestID="history-back"
      testID="history"
    >
      <View style={{ flex: 1, gap: tokens.space.md }}>
        {mode === 'history' ? (
          <ChoiceChips
            choices={tabs}
            value={tab}
            onChange={setTab}
            label={t('history.title')}
            layout="fill"
            testID="history-tabs"
          />
        ) : off ? null : (
          <Notice
            tone="info"
            title={mode === 'pickSale' ? t('history.pickSale') : t('history.pickBill')}
            testID="history-pick"
          />
        )}
        {off ? (
          <Notice tone="info" title={t('history.returnsOff')} testID="history-returns-off" />
        ) : tab === 'sales' ? (
          <SalesList pickForReturn={mode === 'pickSale'} search={search} />
        ) : tab === 'purchases' ? (
          <PurchasesList />
        ) : (
          <ReturnsList customer={flags.customer} supplier={flags.vendor} />
        )}
      </View>
    </Screen>
  );
}

function SalesList({ pickForReturn, search }: { pickForReturn: boolean; search?: string }) {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const [text, setText] = useState(search ?? '');
  // A customer's bills can be older than a month: start on All when the search is given.
  const [range, setRange] = useState<DateRange>(search ? 'all' : pickForReturn ? 'month' : 'week');
  const query = useDebounced(text, SEARCH_DEBOUNCE_MS);
  const paged = usePaged(
    async (n) => {
      const page = await client.sales(saleSearchOf(query, range, todayIst()), n + 1);
      const rows = shownSales(page.purchases ?? []);
      return {
        rows: pickForReturn ? rows.filter((r) => r.status === 'COMPLETED') : rows,
        more: (page.page ?? n + 1) < (page.totalPages ?? 0),
      };
    },
    (r) => r.purchaseId,
    [client, query, range, pickForReturn],
  );
  useFocusReload(paged.refresh);

  return (
    <PagedList
      paged={paged}
      keyOf={(r) => r.purchaseId}
      header={
        <>
          <SearchField
            value={text}
            onChangeText={setText}
            placeholder={t('history.salesSearch')}
            label={t('history.salesSearch')}
            clearLabel={t('common.clear')}
            testID="sales-search"
          />
          <ChoiceChips
            choices={RANGES}
            value={range}
            onChange={setRange}
            label={t('history.when')}
            layout="scroll"
            testID="sales-range"
          />
        </>
      }
      empty={t('history.noSales')}
      emptyIcon="receipt"
      renderRow={(sale: SaleSummary, last) => (
        <ListRow
          label={sale.customerName || t('history.walkIn')}
          line={saleLine(sale)}
          lineTone={sale.status === 'CANCELLED' ? 'danger' : 'secondary'}
          amount={rupees(sale.grandTotal)}
          amountLine={methodLabel(sale.paymentMethod) ?? undefined}
          onPress={() =>
            pickForReturn
              ? navigation.navigate('CustomerReturn', { sale })
              : navigation.navigate('SaleDetail', { sale })
          }
          last={last}
          testID={`sale-${sale.purchaseId}`}
        />
      )}
      testID="sales-list"
    />
  );
}

function PurchasesList() {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const [text, setText] = useState('');
  const query = useDebounced(text, SEARCH_DEBOUNCE_MS);
  const paged = usePaged(
    async (n) => {
      const page = await client.vendorBills(query, n);
      return {
        rows: page.invoices ?? [],
        more: (page.page?.page ?? n) + 1 < (page.page?.totalPages ?? 0),
      };
    },
    (b) => b.id,
    [client, query],
  );
  useFocusReload(paged.refresh);

  return (
    <PagedList
      paged={paged}
      keyOf={(b) => b.id}
      header={
        <SearchField
          value={text}
          onChangeText={setText}
          placeholder={t('history.billsSearch')}
          label={t('history.billsSearch')}
          clearLabel={t('common.clear')}
          testID="bills-search"
        />
      }
      empty={t('history.noBills')}
      emptyIcon="vendor"
      renderRow={(bill: VendorBillSummary, last) => (
        <ListRow
          label={bill.vendorName || t('history.noVendor')}
          line={purchaseLine(bill)}
          amount={rupees(bill.invoiceTotal)}
          amountLine={bill.lineCount != null ? tn('history.lines', bill.lineCount) : undefined}
          onPress={() => navigation.navigate('VendorBill', { id: bill.id, summary: bill })}
          last={last}
          testID={`bill-${bill.id}`}
        />
      )}
      testID="bills-list"
    />
  );
}

/** A sale row's detail line: bill number, when, and its status when it is not a plain paid bill. */
export function saleLine(sale: SaleSummary): string {
  return dotJoin(
    sale.invoiceNo ?? t('history.noInvoiceNo'),
    dateTimeIst(sale.soldAt),
    sale.status !== 'COMPLETED' ? saleStatusLabel(sale.status) : null,
  );
}

/** A purchase row's detail line: the vendor's bill number (or that there was none) and the day. */
export function purchaseLine(bill: VendorBillSummary): string {
  return dotJoin(
    bill.synthetic ? t('history.autoBill') : bill.invoiceNo,
    rowDay(bill.invoiceDate ?? bill.createdAt),
  );
}

type Note = { kind: 'customer'; row: CustomerReturn } | { kind: 'supplier'; row: VendorReturn };

function ReturnsList({ customer, supplier }: { customer: boolean; supplier: boolean }) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [side, setSide] = useState<ReturnSide>(customer ? 'customer' : 'supplier');
  const pdf = useSharePdf();
  const sides: Choice<ReturnSide>[] = [
    ...(customer ? [{ value: 'customer' as const, label: t('history.fromCustomers') }] : []),
    ...(supplier ? [{ value: 'supplier' as const, label: t('history.toSuppliers') }] : []),
  ];
  const paged = usePaged<CustomerReturn | VendorReturn>(
    async (n) => {
      if (side === 'customer') {
        const page = await client.customerReturns({}, n + 1);
        return { rows: page.refunds ?? [], more: (page.page ?? n + 1) < (page.totalPages ?? 0) };
      }
      const page = await client.vendorReturns(n + 1);
      return { rows: page.returns ?? [], more: (page.page ?? n + 1) < (page.totalPages ?? 0) };
    },
    (r) => ('refundId' in r ? r.refundId : r.returnId),
    [client, side],
  );
  const shareFailure = pdf.failure ? errorText(pdf.failure) : null;

  function share(chosen: Note) {
    if (pdf.sharing) return;
    if (chosen.kind === 'customer') {
      void pdf.share(
        (p) => client.creditNotePdf(chosen.row.refundId, p),
        chosen.row.creditNoteNo ?? chosen.row.refundId,
        'CreditNote',
      );
    } else {
      void pdf.share(
        (p) => client.debitNotePdf(chosen.row.returnId, p),
        chosen.row.supplierCreditNoteNo ?? chosen.row.returnId,
        'DebitNote',
      );
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <PagedList<CustomerReturn | VendorReturn>
        paged={paged}
        keyOf={(r) => ('refundId' in r ? r.refundId : r.returnId)}
        header={
          <View style={{ gap: tokens.space.md }}>
            {sides.length > 1 ? (
              <ChoiceChips
                choices={sides}
                value={side}
                onChange={setSide}
                label={t('history.returns')}
                layout="fill"
                testID="returns-side"
              />
            ) : null}
            {shareFailure ? (
              <Notice tone="danger" title={shareFailure.title} testID="returns-share-error" />
            ) : null}
            <AppText variant="secondary" color="textSecondary" testID="returns-hint">
              {side === 'customer' ? t('history.tapShareCredit') : t('history.tapShareDebit')}
            </AppText>
          </View>
        }
        empty={t('history.noReturns')}
        emptyIcon="returns"
        renderRow={(r, last) =>
          'refundId' in r ? (
            <ListRow
              label={r.customerName || t('history.walkIn')}
              line={dotJoin(
                r.creditNoteNo ?? t('history.creditNote'),
                r.invoiceNo ? t('history.fromBill', { number: r.invoiceNo }) : null,
              )}
              amount={rupees(r.refundAmount)}
              amountLine={rowDay(r.createdAt) || undefined}
              accessibilityLabel={talkbackLabel(
                t('history.shareCreditNote'),
                r.creditNoteNo ?? undefined,
                r.customerName ?? undefined,
                rupees(r.refundAmount),
              )}
              onPress={() => share({ kind: 'customer', row: r })}
              loading={pdf.sharing}
              last={last}
              testID={`refund-${r.refundId}`}
            />
          ) : (
            <ListRow
              label={r.vendorName || t('history.noVendor')}
              line={dotJoin(
                r.supplierCreditNoteNo ?? t('history.debitNote'),
                r.invoiceNo ? t('history.fromBill', { number: r.invoiceNo }) : null,
              )}
              amount={rupees(r.returnAmount)}
              amountLine={rowDay(r.createdAt) || undefined}
              accessibilityLabel={talkbackLabel(
                t('history.shareDebitNote'),
                r.supplierCreditNoteNo ?? undefined,
                r.vendorName ?? undefined,
                rupees(r.returnAmount),
              )}
              onPress={() => share({ kind: 'supplier', row: r })}
              loading={pdf.sharing}
              last={last}
              testID={`vendor-return-${r.returnId}`}
            />
          )
        }
        testID="returns-list"
      />
    </View>
  );
}
