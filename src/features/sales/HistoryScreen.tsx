/**
 * History (the web's History page): Sales, Purchases and Returns as chips over one list each.
 *
 * - Sales: `GET /purchases/search`, newest first, by date chip (Today, 7 days, 30 days, All) and
 *   one search box (an invoice number, or a customer's name / phone). Only paid and cancelled bills
 *   with a number show (`shownSales`). A row opens the bill.
 * - Purchases: the vendor bills (`GET /vendor-purchase-invoices`, the server has no date filter);
 *   a row opens the bill, with Return to vendor and Count this bill.
 * - Returns (when the shop's capabilities allow them): Customer / Supplier, newest first; a row
 *   shares its credit note or debit note.
 *
 * The same screen opens from More → Return to customer (Sales, paid bills, a row opens the return)
 * and More → Return to vendor (Purchases): the returns start from the bill, as on the web.
 */
import { useNavigation } from '@react-navigation/native';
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
  ListCard,
  ListRow,
  Notice,
  Screen,
  SearchField,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { rupees } from '../../lib/money';
import { todayIst } from '../../lib/today';
import { useFocusReload } from '../../lib/useFocusReload';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { shortDate } from '../products/productView';
import { SEARCH_DEBOUNCE_MS } from '../sell/directAdd';
import { ActionSheet } from './ActionSheet';
import { PagedList } from './PagedList';
import {
  dateTimeIst,
  methodLabel,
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
  return <History mode="pickSale" />;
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

function History({ mode }: { mode: Mode }) {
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
          <SalesList pickForReturn={mode === 'pickSale'} />
        ) : tab === 'purchases' ? (
          <PurchasesList />
        ) : (
          <ReturnsList customer={flags.customer} supplier={flags.vendor} />
        )}
      </View>
    </Screen>
  );
}

function SalesList({ pickForReturn }: { pickForReturn: boolean }) {
  const { client } = useServices();
  const navigation = useNavigation<RootNavigation>();
  const [text, setText] = useState('');
  const [range, setRange] = useState<DateRange>(pickForReturn ? 'month' : 'week');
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
            testID="sales-range"
          />
        </>
      }
      empty={t('history.noSales')}
      renderRow={(sale: SaleSummary) => (
        <ListCard>
          <ListRow
            icon="receipt"
            label={sale.invoiceNo ?? t('history.noInvoiceNo')}
            line={[
              sale.customerName || t('history.walkIn'),
              dateTimeIst(sale.soldAt),
              methodLabel(sale.paymentMethod),
              sale.status !== 'COMPLETED' ? saleStatusLabel(sale.status) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            lineTone={sale.status === 'CANCELLED' ? 'danger' : 'secondary'}
            trailing={<AppText>{rupees(sale.grandTotal)}</AppText>}
            onPress={() =>
              pickForReturn
                ? navigation.navigate('CustomerReturn', { sale })
                : navigation.navigate('SaleDetail', { sale })
            }
            last
            testID={`sale-${sale.purchaseId}`}
          />
        </ListCard>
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
      renderRow={(bill: VendorBillSummary) => (
        <ListCard>
          <ListRow
            icon="vendor"
            label={bill.vendorName || t('history.noVendor')}
            line={[
              bill.synthetic ? t('history.autoBill') : bill.invoiceNo,
              shortDate(bill.invoiceDate ?? bill.createdAt ?? ''),
              bill.lineCount != null ? t('history.lines', { count: bill.lineCount }) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            trailing={<AppText>{rupees(bill.invoiceTotal)}</AppText>}
            onPress={() => navigation.navigate('VendorBill', { id: bill.id, summary: bill })}
            last
            testID={`bill-${bill.id}`}
          />
        </ListCard>
      )}
      testID="bills-list"
    />
  );
}

type Note =
  | { kind: 'customer'; row: CustomerReturn }
  | { kind: 'supplier'; row: VendorReturn }
  | null;

function ReturnsList({ customer, supplier }: { customer: boolean; supplier: boolean }) {
  const { client } = useServices();
  const { tokens } = useTheme();
  const [side, setSide] = useState<ReturnSide>(customer ? 'customer' : 'supplier');
  const [note, setNote] = useState<Note>(null);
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
    if (!chosen) return;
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
                testID="returns-side"
              />
            ) : null}
            {shareFailure ? (
              <Notice tone="danger" title={shareFailure.title} testID="returns-share-error" />
            ) : null}
          </View>
        }
        empty={t('history.noReturns')}
        renderRow={(r) =>
          'refundId' in r ? (
            <ListCard>
              <ListRow
                icon="returns"
                label={r.creditNoteNo ?? t('history.creditNote')}
                line={[
                  r.customerName || t('history.walkIn'),
                  r.invoiceNo ? t('history.fromBill', { number: r.invoiceNo }) : null,
                  dateTimeIst(r.createdAt),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={<AppText>{rupees(r.refundAmount)}</AppText>}
                onPress={() => setNote({ kind: 'customer', row: r })}
                loading={pdf.sharing}
                last
                testID={`refund-${r.refundId}`}
              />
            </ListCard>
          ) : (
            <ListCard>
              <ListRow
                icon="returns"
                label={r.supplierCreditNoteNo ?? t('history.debitNote')}
                line={[
                  r.vendorName || t('history.noVendor'),
                  r.invoiceNo ? t('history.fromBill', { number: r.invoiceNo }) : null,
                  dateTimeIst(r.createdAt),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={<AppText>{rupees(r.returnAmount)}</AppText>}
                onPress={() => setNote({ kind: 'supplier', row: r })}
                loading={pdf.sharing}
                last
                testID={`vendor-return-${r.returnId}`}
              />
            </ListCard>
          )
        }
        testID="returns-list"
      />
      <ActionSheet
        visible={note !== null && !pdf.sharing}
        title={
          note?.kind === 'customer'
            ? note.row.creditNoteNo ?? t('history.creditNote')
            : note?.kind === 'supplier'
            ? note.row.supplierCreditNoteNo ?? t('history.debitNote')
            : ''
        }
        actions={[
          {
            key: 'share',
            icon: 'share',
            label:
              note?.kind === 'supplier'
                ? t('history.shareDebitNote')
                : t('history.shareCreditNote'),
            onPress: () => share(note),
          },
        ]}
        onClose={() => setNote(null)}
        testID="return-sheet"
      />
    </View>
  );
}
