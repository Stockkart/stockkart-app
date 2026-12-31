/**
 * Parity (selling, estimates, returns and pricing) calls, part of {@link ShopClient}. Kept in their
 * own file so the client's other areas merge cleanly; `shopClient.ts` spreads them in.
 *
 * Verified in inventory-api `main`: `CheckoutController` (`/cart/quotations`, `/cart/charges`,
 * `/cart/cash-change`), `PricingController` (`/pricing/{id}`), `VendorPurchaseInvoiceController`
 * (`/{id}/amend-preview`, `PATCH /{id}`). None of them takes an idempotency key: a screen sends
 * one request per tap and never retries.
 *
 * Pure apart from the injected call: no Expo or React Native import.
 */
import type {
  AmendVendorBillPreview,
  AmendVendorBillRequest,
  BillChargesRequest,
  CartResponse,
  OpenBillSummary,
  Pricing,
  PricingPatch,
  VendorBill,
} from './contracts';
import type { HttpMethod } from './transport';

export interface SalesCalls {
  /** `GET /cart/quotations`: this user's open bills (held bills), newest change first. */
  openBills(): Promise<OpenBillSummary[]>;
  /** `PUT /cart/charges`: delivery and other charges on an open bill or estimate. */
  setBillCharges(request: BillChargesRequest): Promise<CartResponse>;
  /** `POST /cart/cash-change`: the change to give back; reads and writes nothing. */
  cashChange(cashDue: number, cashReceived: number): Promise<number | null>;
  /** `GET /pricing/{id}`: a batch's prices, rates and which rate a bill uses. */
  pricing(pricingId: string): Promise<Pricing>;
  /** `PATCH /pricing/{id}`: the whole rate list and / or the default rate. */
  updatePricing(pricingId: string, patch: PricingPatch): Promise<Pricing>;
  /** `POST /vendor-purchase-invoices/{id}/amend-preview`: nothing is saved. */
  previewVendorBillAmend(
    id: string,
    request: AmendVendorBillRequest,
  ): Promise<AmendVendorBillPreview>;
  /** `PATCH /vendor-purchase-invoices/{id}`: corrects the bill's header (not its lines). */
  amendVendorBill(id: string, request: AmendVendorBillRequest): Promise<VendorBill>;
}

export interface SalesCallsDeps {
  /** A signed-in call (a 401 ends the session). */
  call<T>(method: HttpMethod, path: string, body?: unknown): Promise<T>;
}

export function createSalesCalls({ call }: SalesCallsDeps): SalesCalls {
  const enc = encodeURIComponent;
  return {
    async openBills() {
      const answer = await call<{ quotations?: OpenBillSummary[] | null } | null>(
        'GET',
        '/cart/quotations',
      );
      return answer?.quotations ?? [];
    },
    setBillCharges: (request) => call<CartResponse>('PUT', '/cart/charges', request),
    async cashChange(cashDue, cashReceived) {
      const answer = await call<{ changeReturned?: number | null } | null>(
        'POST',
        '/cart/cash-change',
        { cashDue, cashReceived },
      );
      return answer?.changeReturned ?? null;
    },
    pricing: (pricingId) => call<Pricing>('GET', `/pricing/${enc(pricingId)}`),
    updatePricing: (pricingId, patch) =>
      call<Pricing>('PATCH', `/pricing/${enc(pricingId)}`, patch),
    previewVendorBillAmend: (id, request) =>
      call<AmendVendorBillPreview>(
        'POST',
        `/vendor-purchase-invoices/${enc(id)}/amend-preview`,
        request,
      ),
    amendVendorBill: (id, request) =>
      call<VendorBill>('PATCH', `/vendor-purchase-invoices/${enc(id)}`, request),
  };
}
