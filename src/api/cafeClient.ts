/**
 * Wave 7: the cafe calls of the app's one client, kept in their own block so the cafe wave merges
 * as one piece. `shopClient.ts` spreads {@link cafeClientMethods} into its client and its
 * `ShopClient` extends {@link CafeClient}; every call still goes through that client's `call()`
 * (Bearer + `X-Shop-Id`, 401 ends the session).
 *
 * Server facts (inventory-api `origin/main`, Dec 2026):
 * - `POST /cafe/purchases/{id}/kots` needs an `Idempotency-Key` header; the same key answers with
 *   the same tickets, so a retry after a lost answer never cooks twice. No body means dine in.
 * - The phone order's own `…/table-orders/{id}/kot` takes no key: pressing again resumes.
 * - `GET /cafe/kots/{id}/document` answers raw PDF bytes (downloaded like the invoice PDF).
 * - `PATCH /shops/me/menu/availability` changes only the sold-out flags and answers the menu's new
 *   `revision`.
 */
import type {
  CafeBill,
  CafeKitchen,
  CafeOpenBill,
  CafeServed,
  CafeTableGroup,
  CaptainChoices,
  CafeOrderKotResult,
  CafePaymentRequest,
  CafeRefundRequest,
  CafeStockCount,
  CafeStockSheet,
  CafeTable,
  CafeTableBoard,
  CafeTableInput,
  CafeTableOrder,
  CafeWaste,
  CafeOrderType,
  KotTicket,
  RecordCafeWasteRequest,
  SaveCafeStockCountRequest,
  SellCatalog,
  ShopMenu,
} from './cafeContracts';
import type { HttpMethod } from './transport';
import { type CafeMenuCalls, cafeMenuMethods } from './cafeMenuCalls';
import { type CafeOrderCalls, cafeOrderMethods } from './cafeOrderCalls';
import { type CafeTableCalls, cafeTableMethods } from './cafeTableCalls';

export interface CafeClient extends CafeOrderCalls, CafeMenuCalls, CafeTableCalls {
  sellCatalog(): Promise<SellCatalog>;
  /** Send the bill's unsent plates to the kitchen. `key` is the press's idempotency key. */
  punchKot(purchaseId: string, key: string, orderType: CafeOrderType): Promise<KotTicket[]>;
  billKots(purchaseId: string): Promise<KotTicket[]>;
  /** A kitchen ticket PDF's address and the headers a download must send. */
  kotPdf(kotId: string): { url: string; headers: Record<string, string> };
  tableBoard(): Promise<CafeTableBoard>;
  tableOrders(): Promise<CafeTableOrder[]>;
  tableKitchen(): Promise<CafeKitchen>;
  payTableOrder(orderId: string, body: CafePaymentRequest): Promise<CafeTableOrder>;
  refundTableOrder(orderId: string, body: CafeRefundRequest): Promise<CafeTableOrder>;
  rejectTableOrder(orderId: string, reason?: string): Promise<CafeTableOrder>;
  sendTableOrderToKitchen(orderId: string): Promise<CafeOrderKotResult>;
  setTableOrderServed(orderId: string, served: boolean): Promise<CafeTableOrder>;
  /** "Free table": ends the session (waiting orders are rejected; the bill is left alone). */
  closeSession(groupId: string): Promise<void>;
  // --- parity: cafe (sell) ---
  /** The captain picker's lists (`GET /cafe/captain-choices`). */
  captainChoices(): Promise<CaptainChoices>;
  /** Names the guest's captain; a blank name removes it. At most 60 letters. */
  setCaptain(groupId: string, name: string): Promise<void>;
  /** Every open session: the targets of a merge. */
  tableGroups(): Promise<CafeTableGroup[]>;
  /** Merges the guest into another guest of the same table. */
  mergeGroup(groupId: string, intoGroupId: string): Promise<void>;
  /** Moves the guest, with bill and phone orders, to another table. */
  moveGroupToTable(groupId: string, tableId: string): Promise<void>;
  /** Served (`undo` false) or "Not served yet": every round and phone order of the guest. */
  groupServed(groupId: string, key: string, undo?: boolean): Promise<CafeServed>;
  /** A bill with the tax and charge parts the pay sheet's receipt lists. */
  cafeBill(purchaseId: string): Promise<CafeBill>;
  /** This cashier's open bills that belong to no table (the counter's "Open bills"). */
  counterBills(): Promise<CafeOpenBill[]>;
  // --- end parity: cafe (sell) ---
  cafeTables(): Promise<CafeTable[]>;
  createCafeTable(input: CafeTableInput): Promise<CafeTable>;
  updateCafeTable(tableId: string, input: CafeTableInput): Promise<CafeTable>;
  menu(): Promise<ShopMenu>;
  setMenuAvailability(items: Array<{ id: string; available: boolean }>): Promise<{
    revision: number;
  }>;
  throwAway(body: RecordCafeWasteRequest): Promise<CafeWaste>;
  countSheet(): Promise<CafeStockSheet>;
  saveStockCount(body: SaveCafeStockCountRequest): Promise<CafeStockCount>;
  stockCounts(): Promise<CafeStockCount[]>;
}

/** What the cafe methods need from the client they are spread into. */
export interface CafeClientIo {
  call<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<T>;
  /** `{url, headers}` of a binary GET, signed like every other call. */
  download(path: string, accept: string): { url: string; headers: Record<string, string> };
  // --- parity: cafe (pieces) ---
  /**
   * `{url, headers, method: 'POST'}` of a binary POST (a PDF the server answers to a POST: the
   * stamped ticket reprint, an order's or a round's paper). `headers` adds to the signed ones
   * (`Idempotency-Key`). `InvoiceFiles` downloads it with POST.
   */
  postDownload(
    path: string,
    accept: string,
    headers?: Record<string, string>,
  ): { url: string; headers: Record<string, string>; method: 'POST' };
  // --- end parity: cafe (pieces) ---
}

export function cafeClientMethods(io: CafeClientIo): CafeClient {
  const { call } = io;
  const enc = encodeURIComponent;
  const order = (id: string, rest = '') => `/cafe/table-orders/${enc(id)}${rest}`;
  return {
    ...cafeOrderMethods(io),
    ...cafeMenuMethods(io),
    ...cafeTableMethods(io),
    async sellCatalog() {
      const catalog = await call<SellCatalog>('GET', '/shops/me/sell-catalog');
      return { menu: catalog.menu, directStock: catalog.directStock ?? [] };
    },
    async punchKot(purchaseId, key, orderType) {
      const tickets = await call<KotTicket[]>(
        'POST',
        `/cafe/purchases/${enc(purchaseId)}/kots`,
        orderType === 'TAKE_AWAY' ? { orderType } : undefined,
        { 'Idempotency-Key': key },
      );
      return tickets ?? [];
    },
    async billKots(purchaseId) {
      return (await call<KotTicket[]>('GET', `/cafe/purchases/${enc(purchaseId)}/kots`)) ?? [];
    },
    kotPdf: (kotId) => io.download(`/cafe/kots/${enc(kotId)}/document`, 'application/pdf'),
    tableBoard: () => call<CafeTableBoard>('GET', '/cafe/tables/board'),
    async tableOrders() {
      return (await call<CafeTableOrder[]>('GET', '/cafe/table-orders')) ?? [];
    },
    async tableKitchen() {
      const kitchen = await call<CafeKitchen>('GET', '/cafe/table-orders/kitchen');
      return { cooking: kitchen?.cooking ?? [], delivered: kitchen?.delivered ?? [] };
    },
    payTableOrder: (id, body) => call<CafeTableOrder>('POST', order(id, '/payments'), body),
    refundTableOrder: (id, body) => call<CafeTableOrder>('POST', order(id, '/refunds'), body),
    rejectTableOrder: (id, reason) =>
      call<CafeTableOrder>('POST', order(id, '/reject'), reason?.trim() ? { reason } : {}),
    sendTableOrderToKitchen: (id) => call<CafeOrderKotResult>('POST', order(id, '/kot')),
    setTableOrderServed: (id, served) =>
      call<CafeTableOrder>(served ? 'POST' : 'DELETE', order(id, '/delivered')),
    async closeSession(groupId) {
      await call<unknown>('POST', `/cafe/table-groups/${enc(groupId)}/close`);
    },
    // --- parity: cafe (sell) ---
    async captainChoices() {
      const choices = await call<CaptainChoices>('GET', '/cafe/captain-choices');
      return { people: choices?.people ?? [], recent: choices?.recent ?? [] };
    },
    async setCaptain(groupId, name) {
      await call<unknown>('PUT', `/cafe/table-groups/${enc(groupId)}/captain`, {
        name: name.trim(),
      });
    },
    async tableGroups() {
      return (await call<CafeTableGroup[]>('GET', '/cafe/table-groups')) ?? [];
    },
    async mergeGroup(groupId, intoGroupId) {
      await call<unknown>('POST', `/cafe/table-groups/${enc(groupId)}/merge`, {
        groupId: intoGroupId,
      });
    },
    async moveGroupToTable(groupId, tableId) {
      await call<unknown>('POST', `/cafe/table-groups/${enc(groupId)}/table`, { tableId });
    },
    groupServed: (groupId, key, undo = false) =>
      call<CafeServed>(
        undo ? 'DELETE' : 'POST',
        `/cafe/table-groups/${enc(groupId)}/served`,
        undefined,
        { 'Idempotency-Key': key },
      ),
    cafeBill: (purchaseId) => call<CafeBill>('GET', `/cart?purchaseId=${enc(purchaseId)}`),
    async counterBills() {
      const list = await call<{ quotations?: CafeOpenBill[] | null }>('GET', '/cart/quotations');
      return (list?.quotations ?? []).filter((q) => !q.tableBill);
    },
    // --- end parity: cafe (sell) ---
    async cafeTables() {
      return (await call<CafeTable[]>('GET', '/cafe/tables')) ?? [];
    },
    createCafeTable: (input) => call<CafeTable>('POST', '/cafe/tables', input),
    updateCafeTable: (tableId, input) =>
      call<CafeTable>('PATCH', `/cafe/tables/${enc(tableId)}`, input),
    menu: () => call<ShopMenu>('GET', '/shops/me/menu'),
    setMenuAvailability: (items) =>
      call<{ revision: number }>('PATCH', '/shops/me/menu/availability', { items }),
    throwAway: (body) => call<CafeWaste>('POST', '/cafe/waste', body),
    countSheet: () => call<CafeStockSheet>('GET', '/cafe/counts/sheet'),
    saveStockCount: (body) => call<CafeStockCount>('POST', '/cafe/counts', body),
    async stockCounts() {
      return (await call<CafeStockCount[]>('GET', '/cafe/counts')) ?? [];
    },
  };
}
