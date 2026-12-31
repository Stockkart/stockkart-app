/**
 * Customers and vendors on the phone: the form checks the web runs before saving
 * (`core/user/src/pages/CustomersPage.tsx`, `VendorsPage.tsx`, `ui/VendorEditForm.tsx`), the
 * request bodies (only what changed on an edit, never a blank name), and how a vendor's balance
 * reads. Pure.
 *
 * Server facts this relies on (inventory-api `CustomerService`, `VendorService`, Dec 2026):
 * - A blank text field in a PATCH clears it, the customer's name included; a missing one is kept.
 * - `postalAddress` in a PATCH replaces the whole address.
 * - A vendor must keep a GSTIN or an address state on every save (`validatePlace`).
 * - For a VENDOR credit account, `currentBalance > 0` means the shop owes the vendor: the opposite
 *   reading from a customer (`core/credit/src/model/credit-utils.ts`).
 */
import type {
  CreditAccount,
  CreditEntry,
  CustomerFull,
  CustomerInput,
  CustomerPartyType,
  PostalAddress,
  VendorFull,
  VendorInput,
} from '../../api/contracts';
import { t } from '../../i18n';
import { GST_STATES, gstinShapeOk } from '../../lib/gstStates';
import { rupees } from '../../lib/money';
import { normalisePhone } from '../../lib/phone';
import { dotJoin } from '../../lib/text';
import { BALANCE_EPS, methodLabel, plainNote } from '../credit/creditView';
import { shortDate } from '../products/productView';

// --- shared ---

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The web's `PARTY_NAME_LETTERS_MESSAGE` rule: a name has at least one letter. */
export function nameHasLetters(name: string): boolean {
  return /\p{L}/u.test(name);
}

/** Digits only, at most 6 (the pincode field). */
export function pincodeInput(text: string): string {
  return text.replace(/\D/g, '').slice(0, 6);
}

/** The state a valid GSTIN is registered in (its first two digits), else null. */
export function gstinState(gstin: string): string | null {
  const g = gstin.trim().toUpperCase();
  return gstinShapeOk(g) ? g.slice(0, 2) : null;
}

export function stateName(code: string | null | undefined): string {
  return GST_STATES.find((s) => s.code === code)?.name ?? '';
}

/** `line1, city, State - pincode`, or the free-text address when there is no postal one. */
export function addressLine(
  postal: PostalAddress | null | undefined,
  address?: string | null,
): string | null {
  const state = stateName(postal?.stateCode);
  const place = [state, postal?.pincode].filter(Boolean).join(' - ');
  const text = [postal?.line1, postal?.city, place]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(', ');
  return text || address?.trim() || null;
}

const trim = (v: string | null | undefined) => (v ?? '').trim();

// --- customers ---

export const CUSTOMER_TYPES: readonly CustomerPartyType[] = [
  'CONSUMER',
  'RETAILER',
  'DISTRIBUTOR',
  'WHOLESALER',
];

export function partyTypeLabel(type: CustomerPartyType | null | undefined): string {
  switch (type) {
    case 'RETAILER':
      return t('customers.typeRetailer');
    case 'DISTRIBUTOR':
      return t('customers.typeDistributor');
    case 'WHOLESALER':
      return t('customers.typeWholesaler');
    default:
      return t('customers.typeConsumer');
  }
}

export interface CustomerForm {
  name: string;
  phone: string;
  email: string;
  partyType: CustomerPartyType;
  gstin: string;
  line1: string;
  city: string;
  stateCode: string;
  pincode: string;
  dlNo: string;
  pan: string;
}

export type CustomerFormErrors = Partial<Record<keyof CustomerForm, string>>;

/** The form for a new customer (none given) or for editing one. PAN shows `pan ?? panNo`. */
export function customerFormOf(customer?: CustomerFull | null): CustomerForm {
  return {
    name: trim(customer?.name),
    phone: trim(customer?.phone),
    email: trim(customer?.email),
    partyType: customer?.partyType ?? 'CONSUMER',
    gstin: trim(customer?.gstin),
    line1: trim(customer?.postalAddress?.line1),
    city: trim(customer?.postalAddress?.city),
    stateCode: trim(customer?.postalAddress?.stateCode),
    pincode: trim(customer?.postalAddress?.pincode),
    dlNo: trim(customer?.dlNo),
    pan: trim(customer?.pan ?? customer?.panNo),
  };
}

/** True when a "More details" field has a value (the edit form opens them). */
export function customerHasMore(form: CustomerForm): boolean {
  return [
    form.email,
    form.gstin,
    form.line1,
    form.city,
    form.stateCode,
    form.pincode,
    form.dlNo,
    form.pan,
  ].some((v) => v.trim() !== '');
}

/** The web's checks, in its order, plus the phone's own shape checks on what was typed. */
export function customerFormErrors(form: CustomerForm): CustomerFormErrors {
  const errors: CustomerFormErrors = {};
  const name = form.name.trim();
  if (!name) errors.name = t('customer.nameMissing');
  else if (!nameHasLetters(name)) errors.name = t('contacts.nameLetters');
  if (form.phone.trim() && !normalisePhone(form.phone)) errors.phone = t('customer.phoneInvalid');
  if (form.email.trim() && !EMAIL.test(form.email.trim()))
    errors.email = t('contacts.emailInvalid');
  if (form.gstin.trim() && !gstinShapeOk(form.gstin.trim().toUpperCase())) {
    errors.gstin = t('vendor.gstinInvalid');
  }
  if (form.pincode.trim() && !/^\d{6}$/.test(form.pincode.trim())) {
    errors.pincode = t('contacts.pincodeInvalid');
  }
  const hasKey = [form.phone, form.email, form.gstin, form.pan, form.dlNo].some(
    (v) => v.trim() !== '',
  );
  if (!hasKey && !errors.phone) errors.phone = t('customers.needOneKey');
  return errors;
}

/**
 * The address to send. The state follows a valid GSTIN when the GSTIN is new (create) or changed
 * (`gstinChanged`); otherwise it is the picked one.
 */
function customerAddress(
  form: CustomerForm,
  base?: PostalAddress | null,
  gstinChanged = true,
): PostalAddress | null {
  const parts = {
    line1: form.line1.trim(),
    city: form.city.trim(),
    stateCode: (gstinChanged ? gstinState(form.gstin) : null) ?? form.stateCode.trim(),
    pincode: form.pincode.trim(),
  };
  if (!base && !parts.line1 && !parts.city && !parts.stateCode && !parts.pincode) return null;
  const address: PostalAddress = { ...(base ?? {}) };
  for (const [key, value] of Object.entries(parts) as Array<[keyof typeof parts, string]>) {
    if (value) address[key] = value;
    else delete address[key];
  }
  return address;
}

/** `POST /customers`: the filled fields only. The state comes from a valid GSTIN when there is one. */
export function customerCreateBody(form: CustomerForm): CustomerInput {
  const body: CustomerInput = { name: form.name.trim(), partyType: form.partyType };
  const phone = normalisePhone(form.phone);
  if (phone) body.phone = phone;
  if (form.email.trim()) body.email = form.email.trim();
  if (form.gstin.trim()) body.gstin = form.gstin.trim().toUpperCase();
  if (form.dlNo.trim()) body.dlNo = form.dlNo.trim();
  if (form.pan.trim()) body.pan = form.pan.trim().toUpperCase();
  const address = customerAddress(form);
  if (address) body.postalAddress = address;
  return body;
}

/**
 * `PATCH /customers/{id}`: only the fields that changed. A field emptied on the form is sent blank
 * (the server clears it); the name is never sent blank (the form refuses one). The address goes
 * whole when any part of it changed, keeping the parts the phone does not show.
 */
export function customerUpdateBody(original: CustomerFull, form: CustomerForm): CustomerInput {
  const was = customerFormOf(original);
  const body: CustomerInput = {};
  if (form.name.trim() && form.name.trim() !== was.name) body.name = form.name.trim();
  if (form.phone.trim() !== was.phone) body.phone = normalisePhone(form.phone) ?? '';
  if (form.email.trim() !== was.email) body.email = form.email.trim();
  if (form.gstin.trim().toUpperCase() !== was.gstin.toUpperCase()) {
    body.gstin = form.gstin.trim().toUpperCase();
  }
  if (form.dlNo.trim() !== was.dlNo) body.dlNo = form.dlNo.trim();
  if (form.pan.trim().toUpperCase() !== was.pan.toUpperCase()) {
    body.pan = form.pan.trim().toUpperCase();
  }
  if (form.partyType !== was.partyType) body.partyType = form.partyType;
  const address = customerAddress(form, original.postalAddress, body.gstin !== undefined);
  const before = original.postalAddress ?? null;
  const same =
    trim(address?.line1) === trim(before?.line1) &&
    trim(address?.city) === trim(before?.city) &&
    trim(address?.stateCode) === trim(before?.stateCode) &&
    trim(address?.pincode) === trim(before?.pincode);
  if (!same && address) body.postalAddress = address;
  return body;
}

// --- vendors ---

export interface VendorForm {
  name: string;
  phone: string;
  email: string;
  companyName: string;
  gstin: string;
  stateCode: string;
  city: string;
  line1: string;
  pincode: string;
  dlNo: string;
  /** `RETAIL`, `MANUFACTURER`, `DISTRIBUTOR`, `C&F`, or the shop's own word; empty = not set. */
  businessType: string;
}

/** The web's vendor business types; anything else is the shop's own word ("Other"). */
export const VENDOR_BUSINESS_TYPES = ['RETAIL', 'MANUFACTURER', 'DISTRIBUTOR', 'C&F'] as const;

export function isPresetBusinessType(value: string): boolean {
  return (VENDOR_BUSINESS_TYPES as readonly string[]).includes(value.trim().toUpperCase());
}

export type VendorFormErrors = Partial<Record<keyof VendorForm, string>>;

export function vendorFormOf(vendor?: VendorFull | null): VendorForm {
  return {
    name: trim(vendor?.name),
    phone: trim(vendor?.contactPhone),
    email: trim(vendor?.contactEmail),
    companyName: trim(vendor?.companyName),
    gstin: trim(vendor?.gstinUin),
    stateCode: trim(vendor?.postalAddress?.stateCode),
    city: trim(vendor?.postalAddress?.city),
    line1: trim(vendor?.postalAddress?.line1),
    pincode: trim(vendor?.postalAddress?.pincode),
    dlNo: trim(vendor?.dlNo),
    businessType: trim(vendor?.businessType).toUpperCase(),
  };
}

export function vendorHasMore(form: VendorForm): boolean {
  return [
    form.email,
    form.companyName,
    form.line1,
    form.pincode,
    form.dlNo,
    form.businessType,
  ].some((v) => v.trim() !== '');
}

/**
 * The web's vendor checks: a name with letters, a phone or an email, a well-formed GSTIN, and a
 * GSTIN or the state (`VENDOR_PLACE_REQUIRED_MESSAGE`), which the server asks for on every save.
 */
export function vendorFormErrors(form: VendorForm): VendorFormErrors {
  const errors: VendorFormErrors = {};
  const name = form.name.trim();
  if (!name) errors.name = t('vendor.nameMissing');
  else if (!nameHasLetters(name)) errors.name = t('contacts.nameLetters');
  if (form.phone.trim() && !normalisePhone(form.phone)) errors.phone = t('customer.phoneInvalid');
  if (form.email.trim() && !EMAIL.test(form.email.trim()))
    errors.email = t('contacts.emailInvalid');
  if (!form.phone.trim() && !form.email.trim()) errors.phone = t('vendors.needPhoneOrEmail');
  const gstin = form.gstin.trim().toUpperCase();
  if (gstin && !gstinShapeOk(gstin)) errors.gstin = t('vendor.gstinInvalid');
  if (!gstinState(gstin) && !form.stateCode.trim() && !errors.gstin) {
    errors.stateCode = t('vendor.stateMissing');
  }
  if (form.pincode.trim() && !/^\d{6}$/.test(form.pincode.trim())) {
    errors.pincode = t('contacts.pincodeInvalid');
  }
  return errors;
}

/**
 * The address to send. The state follows a valid GSTIN when the GSTIN is new (create) or changed
 * (`gstinChanged`); otherwise it is the picked one.
 */
function vendorAddress(
  form: VendorForm,
  base?: PostalAddress | null,
  gstinChanged = true,
): PostalAddress | null {
  const parts = {
    line1: form.line1.trim(),
    city: form.city.trim(),
    stateCode: (gstinChanged ? gstinState(form.gstin) : null) ?? form.stateCode.trim(),
    pincode: form.pincode.trim(),
  };
  if (!base && !parts.line1 && !parts.city && !parts.stateCode && !parts.pincode) return null;
  const address: PostalAddress = { ...(base ?? {}) };
  for (const [key, value] of Object.entries(parts) as Array<[keyof typeof parts, string]>) {
    if (value) address[key] = value;
    else delete address[key];
  }
  return address;
}

/** `POST /vendors`: the filled fields; the state is the GSTIN's when there is a valid GSTIN. */
export function vendorCreateBody(form: VendorForm): VendorInput & { name: string } {
  const body: VendorInput & { name: string } = { name: form.name.trim() };
  const phone = normalisePhone(form.phone);
  if (phone) body.contactPhone = phone;
  if (form.email.trim()) body.contactEmail = form.email.trim();
  if (form.companyName.trim()) body.companyName = form.companyName.trim();
  if (form.gstin.trim()) body.gstinUin = form.gstin.trim().toUpperCase();
  if (form.dlNo.trim()) body.dlNo = form.dlNo.trim();
  if (form.businessType.trim()) body.businessType = form.businessType.trim().toUpperCase();
  const address = vendorAddress(form);
  if (address) body.postalAddress = address;
  return body;
}

/** `PATCH /vendors/{id}`: only what changed (blank clears a text field; the name never blank). */
export function vendorUpdateBody(original: VendorFull, form: VendorForm): VendorInput {
  const was = vendorFormOf(original);
  const body: VendorInput = {};
  if (form.name.trim() && form.name.trim() !== was.name) body.name = form.name.trim();
  if (form.phone.trim() !== was.phone) body.contactPhone = normalisePhone(form.phone) ?? '';
  if (form.email.trim() !== was.email) body.contactEmail = form.email.trim();
  if (form.companyName.trim() !== was.companyName) body.companyName = form.companyName.trim();
  if (form.gstin.trim().toUpperCase() !== was.gstin.toUpperCase()) {
    body.gstinUin = form.gstin.trim().toUpperCase();
  }
  if (form.dlNo.trim() !== was.dlNo) body.dlNo = form.dlNo.trim();
  // Never sent blank: the server would clear it, and the form has no "none".
  if (form.businessType.trim() && form.businessType.trim().toUpperCase() !== was.businessType) {
    body.businessType = form.businessType.trim().toUpperCase();
  }
  const address = vendorAddress(form, original.postalAddress, body.gstinUin !== undefined);
  const before = original.postalAddress ?? null;
  const same =
    trim(address?.line1) === trim(before?.line1) &&
    trim(address?.city) === trim(before?.city) &&
    trim(address?.stateCode) === trim(before?.stateCode) &&
    trim(address?.pincode) === trim(before?.pincode);
  if (!same && address) body.postalAddress = address;
  return body;
}

// --- credit, per party ---

/** Credit accounts of one party type by party id. */
export function accountsByParty(
  accounts: readonly CreditAccount[] | null | undefined,
  partyType: 'CUSTOMER' | 'VENDOR',
): Map<string, CreditAccount> {
  const byId = new Map<string, CreditAccount>();
  for (const a of accounts ?? []) if (a.partyType === partyType) byId.set(a.partyId, a);
  return byId;
}

/** Vendors the shop owes, the biggest amount first (the "You owe" chip). */
export function owedVendors(
  accounts: readonly CreditAccount[] | null | undefined,
): CreditAccount[] {
  return (accounts ?? [])
    .filter((a) => a.partyType === 'VENDOR' && a.currentBalance >= BALANCE_EPS)
    .slice()
    .sort((a, b) => b.currentBalance - a.currentBalance);
}

export interface VendorBalanceView {
  tone: 'owes' | 'ahead' | 'settled';
  headline: string;
  amount: string;
}

/** A vendor balance: above zero the shop owes them, below zero the shop paid ahead. */
export function vendorBalanceView(balance: number): VendorBalanceView {
  if (Math.abs(balance) < BALANCE_EPS) {
    return { tone: 'settled', headline: t('credit.settled'), amount: rupees(0) };
  }
  if (balance > 0) return { tone: 'owes', headline: t('vendors.youOwe'), amount: rupees(balance) };
  return { tone: 'ahead', headline: t('vendors.paidAhead'), amount: rupees(-balance) };
}

/** A vendor credit entry as one row, in the web's vendor wording. */
export function vendorEntryView(entry: CreditEntry): {
  title: string;
  line: string;
  amount: string;
  tone: 'owes' | 'paid';
} {
  const paid = entry.direction === 'DECREASE_DUE';
  const title =
    entry.entryType === 'SETTLEMENT'
      ? t('vendors.entryPaid')
      : entry.entryType === 'RETURN'
      ? t('vendors.entryReturn')
      : entry.entryType === 'ADJUSTMENT'
      ? t('credit.entryAdjustment')
      : paid
      ? t('vendors.entryPaid')
      : t('vendors.entryOweMore');
  const method = entry.paymentMethod ? methodLabel(entry.paymentMethod) : null;
  return {
    title,
    line: dotJoin(shortDate(entry.createdAt), method, plainNote(entry.note)),
    amount: rupees(entry.amount),
    tone: paid ? 'paid' : 'owes',
  };
}

/** The account Pay vendor records against: the vendor's own, or a new one at zero. */
export function vendorPayAccount(
  vendor: Pick<VendorFull, 'vendorId' | 'name' | 'contactPhone'>,
  account: CreditAccount | null | undefined,
): CreditAccount {
  return (
    account ?? {
      id: '',
      partyType: 'VENDOR',
      partyId: vendor.vendorId,
      partyDisplayName: vendor.name,
      partyPhone: vendor.contactPhone ?? null,
      currentBalance: 0,
    }
  );
}
