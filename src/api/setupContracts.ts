/**
 * Types for the "parity: stock entry, contacts, team and shop set-up" calls (`setupCalls.ts`).
 * Field names are copied from the Java DTOs on inventory-api `main` (2fdc0593); each block names
 * the web file it mirrors. Only the fields the phone reads or sends. Money is a JSON number.
 */
import type { CreditPartyType, PrinterType, UserRole } from './contracts';

// --- GSTIN lookup: `core/user/src/model/gstin-lookup.types.ts` (`GstinLookupResponse`) ---

/** (`GET /taxation/gstin/{gstin}`) Offline validity, then what the GST network knows. */
export interface GstinLookup {
  gstin: string;
  /** Passes the shape and check-character test. */
  valid: boolean;
  /** The GST network has a record for it. */
  verified: boolean;
  /** A lookup provider is set up on the server. */
  verificationAvailable: boolean;
  /** Why it is not valid, in the server's words. */
  problem?: string | null;
  status?: string | null;
  legalName?: string | null;
  tradeName?: string | null;
  taxpayerType?: string | null;
  stateCode?: string | null;
  stateName?: string | null;
  cancellationDate?: string | null;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
}

// --- credit: `core/credit/src/model` (`CreateCreditChargeRequest`, `CreateCreditSettlementRequest`) ---

/** What a hand entry on a credit account is. */
export type CreditEntryKind = 'payment' | 'charge' | 'writeOff';

/** (`POST /credit/charge`) Adds to what the party owes (a vendor: to what the shop owes). */
export interface CreditChargeRequest {
  partyType: CreditPartyType;
  partyId: string;
  partyDisplayName: string;
  partyPhone?: string;
  amount: number;
  note?: string;
  /** One id per attempt: the server returns the entry it already has for a key it has seen. */
  sourceKey?: string;
  /** `yyyy-MM-dd`; the server takes today when it is left out. */
  txnDate?: string;
}

/** (`POST /credit/settlement`) with the fields the first version left on the computer. */
export interface DetailedSettlementRequest extends CreditChargeRequest {
  /** `ADJUSTMENT` is a write-off: no money moved. */
  paymentMethod: 'CASH' | 'UPI' | 'BANK' | 'CARD' | 'ADJUSTMENT';
  /** A UPI / bank / card reference, at most 128 characters. */
  bankRef?: string;
}

// --- access control: `platform/access/src/shop-access.ts` (`ShopRbacAdminResponse`) ---

/** The module switches of one member (`MemberModulePermissions`). */
export interface MemberModules {
  accounting?: boolean;
  analytics?: boolean;
  mis?: boolean;
  taxes?: boolean;
  stockCorrection?: boolean;
  marketing?: boolean;
  paymentPlan?: boolean;
  productSearchEdit?: boolean;
  rateRulesEdit?: boolean;
  hr?: boolean;
}

export type MemberModuleKey = keyof MemberModules;

/** (`ShopMemberAccessDto`) One member as the owner's Access control sees them. */
export interface MemberAccess {
  userId: string;
  name?: string | null;
  email?: string | null;
  role: UserRole | string;
  relationship?: 'OWNER' | 'INVITED' | string | null;
  active: boolean;
  joinedAt?: string | null;
  permissions?: {
    modules?: MemberModules | null;
    productSearchEditableFields?: string[] | null;
  } | null;
  effectiveAccess?: { modules?: Record<string, boolean> | null } | null;
}

/** (`GET /shops/{shop}/rbac`) Owner only. */
export interface AccessAdmin {
  productSearchEditMode: 'FULL_EDIT' | 'PERMISSION_BASED' | string;
  members: MemberAccess[];
}

/** The roles the phone lets an owner give. Never OWNER, WORKER or SUPER_USER. */
export type GivableRole = 'CASHIER' | 'MANAGER' | 'ADMIN';

// --- invoice settings: `core/user/src/api/shops.api.ts` (`InvoiceSettingsResponse`) ---

/** (`InvoiceFieldVisibility`) What a printed bill shows; a missing flag reads as shown. */
export type InvoiceFieldFlags = Partial<Record<InvoiceFieldKey, boolean | null>> &
  Record<string, unknown>;

export type InvoiceFieldKey =
  | 'showSellerDetails'
  | 'showShopName'
  | 'showShopAddress'
  | 'showShopTagline'
  | 'showShopPhone'
  | 'showShopEmail'
  | 'showShopGstin'
  | 'showShopPan'
  | 'showShopDlNo'
  | 'showShopFssai'
  | 'showBuyerDetails'
  | 'showCustomerName'
  | 'showCustomerAddress'
  | 'showCustomerPhone'
  | 'showCustomerEmail'
  | 'showCustomerGstin'
  | 'showCustomerPan'
  | 'showCustomerDlNo'
  | 'showPaymentMethod'
  | 'showCashReceived'
  | 'showTokenNo'
  | 'showTaxDetails'
  | 'showAmountInWords'
  | 'showAmountSaved'
  | 'showAdditionalDiscount';

/** (`GET` / `PUT /shops/active-shop/invoice-settings`) Without the branding images. */
export interface InvoicePrintSettings {
  defaultPrinterType?: PrinterType | string | null;
  footerNote?: string | null;
  regularFields?: InvoiceFieldFlags | null;
  basicFields?: InvoiceFieldFlags | null;
}

/** A partial update: a field left out is not changed. `branding` is never sent by the phone. */
export type InvoicePrintSettingsUpdate = InvoicePrintSettings;

/** (`GET /shops/active-shop/invoice-series`) Read-only on the phone. */
export interface InvoiceSeries {
  prefix?: string | null;
  nextPreview?: string | null;
  locked?: boolean;
  currentFy?: string | null;
}

// --- the signed-in person: `core/user` (`UserResponse`, `ChangePasswordRequest`) ---

/** (`GET /auth/me`, `PUT /users/me/profile`) */
export interface MyAccount {
  userId: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
}

// --- plan history: `core/plan/src/model` (`PlanTransactionResponse`, `ShopAddOnResponse`) ---

export interface PlanPurchaseLine {
  type?: string | null;
  code?: string | null;
  name?: string | null;
  quantity?: number | null;
  years?: number | null;
  lineTotal?: number | null;
}

/** (`GET /plans/shop/transactions`) One payment, newest first. */
export interface PlanPayment {
  id: string;
  planName?: string | null;
  amount?: number | null;
  totalAmount?: number | null;
  walletAmount?: number | null;
  gatewayAmount?: number | null;
  paymentMethod?: string | null;
  kind?: string | null;
  status?: string | null;
  createdAt?: string | null;
  refundedAt?: string | null;
  termStartsAt?: string | null;
  termEndsAt?: string | null;
  items?: PlanPurchaseLine[] | null;
  paymentOrderId?: string | null;
  receiptAvailable?: boolean;
  receiptNumber?: string | null;
}

/** (`GET /plans/shop/addons`) An add-on the shop has. */
export interface ShopAddOn {
  id: string;
  addOnCode?: string | null;
  name?: string | null;
  quantity?: number | null;
  remainingCredits?: number | null;
  purchasedAt?: string | null;
  expiresAt?: string | null;
  live?: boolean;
}

// --- barcode labels: `core/product/src/api/barcodes.api.ts` (`BarcodeLabelsResponse`) ---

/** (`POST /barcodes/labels`) What a label for a code prints. There is no label file on the server. */
export interface BarcodeLabel {
  code: string;
  name?: string | null;
  companyName?: string | null;
  price?: number | null;
  productId?: string | null;
}
