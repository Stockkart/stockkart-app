/**
 * Parity calls for stock entry, contacts, team and shop set-up, part of {@link ShopClient}. Kept in
 * their own file like `teamPlanCalls.ts`; `shopClient.ts` spreads them in.
 *
 * Gates the callers follow (checked in the Java source, inventory-api `main` 2fdc0593):
 * - `/taxation/gstin/*` needs the `taxes` module (`RbacModuleInterceptor`).
 * - `/shops/{shop}/rbac*` is owner only (`RbacService.requireOwner`).
 * - `PATCH /shops/{shop}/users/{user}` needs only `manageShopUsers` on the server and would take
 *   any role, so {@link SetupCalls.changeMemberRole} refuses everything but Cashier, Manager and
 *   Admin before it sends, and the screens offer it to the owner only.
 * - `DELETE /shops/{shop}/users/{user}` is NOT here on purpose: it switches the person's whole
 *   account off (every shop, no way back for a shop owner), which is not "remove from this shop".
 * - `/plans/shop/transactions` and `/plans/orders/{id}/receipt` need the `paymentPlan` module.
 *
 * Pure apart from the injected calls: no Expo or React Native import.
 */
import type { CreditEntry } from './contracts';
import type {
  AccessAdmin,
  BarcodeLabel,
  CreditChargeRequest,
  DetailedSettlementRequest,
  GivableRole,
  GstinLookup,
  InvoicePrintSettings,
  InvoicePrintSettingsUpdate,
  InvoiceSeries,
  MemberAccess,
  MemberModules,
  MyAccount,
  PlanPayment,
  ShopAddOn,
} from './setupContracts';
import type { HttpMethod } from './transport';

export const GIVABLE_ROLES: readonly GivableRole[] = ['CASHIER', 'MANAGER', 'ADMIN'];

/** The most codes one label request takes on the phone (the server's own cap is higher). */
export const MAX_LABEL_CODES = 100;

export interface SetupCalls {
  /** `GET /taxation/gstin/{gstin}`: always answers; `valid` / `verified` say what it found. */
  gstinLookup(gstin: string): Promise<GstinLookup>;
  /** `POST /credit/charge`: adds to what is owed. */
  recordCharge(request: CreditChargeRequest): Promise<CreditEntry>;
  /** `POST /credit/settlement` with a date, a reference or a write-off. */
  recordDetailedSettlement(request: DetailedSettlementRequest): Promise<CreditEntry>;
  /** `GET /shops/{shop}/rbac`: every member with their switches. Owner only. */
  accessAdmin(): Promise<AccessAdmin>;
  /** `PATCH /shops/{shop}/rbac/members/{user}`: the whole set of module switches. Owner only. */
  saveMemberModules(userId: string, modules: MemberModules): Promise<MemberAccess>;
  /** `PATCH /shops/{shop}/users/{user}` with a role; throws before sending for any other role. */
  changeMemberRole(userId: string, role: GivableRole): Promise<void>;
  invoicePrintSettings(): Promise<InvoicePrintSettings>;
  saveInvoicePrintSettings(update: InvoicePrintSettingsUpdate): Promise<InvoicePrintSettings>;
  invoiceSeries(): Promise<InvoiceSeries>;
  /** `GET /auth/me`. */
  myAccount(): Promise<MyAccount>;
  /** `PUT /users/me/profile`: the phone number is required by the server. */
  saveMyAccount(name: string, phone: string): Promise<MyAccount>;
  /** `POST /auth/change-password`: this phone stays signed in, other sessions end. */
  changePassword(currentPassword: string, password: string): Promise<void>;
  /** `GET /plans/shop/transactions`. */
  planPayments(): Promise<PlanPayment[]>;
  /** `GET /plans/shop/addons`. */
  shopAddOns(): Promise<ShopAddOn[]>;
  /** `GET /plans/orders/{order}/receipt`: the receipt PDF of a paid order. */
  planReceiptPdf(orderId: string): { url: string; headers: Record<string, string> };
  /** `POST /barcodes/labels`: what each code's label says. */
  barcodeLabels(codes: readonly string[]): Promise<BarcodeLabel[]>;
}

export interface SetupDeps {
  call<T>(method: HttpMethod, path: string, body?: unknown): Promise<T>;
  download(path: string, accept: string): { url: string; headers: Record<string, string> };
  shopId(): string | null;
}

export function createSetupCalls(deps: SetupDeps): SetupCalls {
  const { call } = deps;
  const enc = encodeURIComponent;
  const shop = () => enc(deps.shopId() ?? '');

  return {
    gstinLookup: (gstin) =>
      call<GstinLookup>('GET', `/taxation/gstin/${enc(gstin.trim().toUpperCase())}`),
    recordCharge: (request) => call<CreditEntry>('POST', '/credit/charge', request),
    recordDetailedSettlement: (request) => call<CreditEntry>('POST', '/credit/settlement', request),
    async accessAdmin() {
      const admin = await call<AccessAdmin | null>('GET', `/shops/${shop()}/rbac`);
      return {
        productSearchEditMode: admin?.productSearchEditMode ?? 'FULL_EDIT',
        members: admin?.members ?? [],
      };
    },
    saveMemberModules: (userId, modules) =>
      call<MemberAccess>('PATCH', `/shops/${shop()}/rbac/members/${enc(userId)}`, { modules }),
    async changeMemberRole(userId, role) {
      // The server would take OWNER here: the phone never sends anything but these three.
      if (!GIVABLE_ROLES.includes(role)) throw new Error('role not allowed');
      await call<unknown>('PATCH', `/shops/${shop()}/users/${enc(userId)}`, { role });
    },
    async invoicePrintSettings() {
      return (
        (await call<InvoicePrintSettings | null>('GET', '/shops/active-shop/invoice-settings')) ??
        {}
      );
    },
    async saveInvoicePrintSettings(update) {
      // Never `branding`: sending it at all needs another right, and the images stay on the computer.
      const body: InvoicePrintSettingsUpdate = {};
      if (update.defaultPrinterType) body.defaultPrinterType = update.defaultPrinterType;
      if (update.footerNote !== undefined && update.footerNote !== null)
        body.footerNote = update.footerNote;
      if (update.regularFields) body.regularFields = update.regularFields;
      if (update.basicFields) body.basicFields = update.basicFields;
      return (
        (await call<InvoicePrintSettings | null>(
          'PUT',
          '/shops/active-shop/invoice-settings',
          body,
        )) ?? {}
      );
    },
    async invoiceSeries() {
      return (await call<InvoiceSeries | null>('GET', '/shops/active-shop/invoice-series')) ?? {};
    },
    myAccount: () => call<MyAccount>('GET', '/auth/me'),
    saveMyAccount: (name, phone) =>
      call<MyAccount>('PUT', '/users/me/profile', {
        ...(name.trim() ? { name: name.trim() } : {}),
        phone: phone.trim(),
      }),
    async changePassword(currentPassword, password) {
      await call<unknown>('POST', '/auth/change-password', { currentPassword, password });
    },
    async planPayments() {
      return (await call<PlanPayment[] | null>('GET', '/plans/shop/transactions')) ?? [];
    },
    async shopAddOns() {
      return (await call<ShopAddOn[] | null>('GET', '/plans/shop/addons')) ?? [];
    },
    planReceiptPdf: (orderId) =>
      deps.download(`/plans/orders/${enc(orderId)}/receipt`, 'application/pdf'),
    async barcodeLabels(codes) {
      const sent = [...new Set(codes.map((c) => c.trim()).filter(Boolean))].slice(
        0,
        MAX_LABEL_CODES,
      );
      if (sent.length === 0) return [];
      const answer = await call<{ labels?: BarcodeLabel[] | null } | null>(
        'POST',
        '/barcodes/labels',
        { codes: sent },
      );
      return answer?.labels ?? [];
    },
  };
}
