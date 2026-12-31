/**
 * The plain choices of the web Profile page that are not layout editors: how bills print by
 * default, the note at the foot of a bill, and which details a GST bill and an estimate show
 * (`/shops/active-shop/invoice-settings`); and the signed-in person's own name, phone and
 * password. Pure.
 *
 * Facts it follows (`InvoiceSettingsService`, `AuthService`, inventory-api `main` 2fdc0593):
 * - A field list that is sent replaces the stored one (missing flags fall back to the server's
 *   defaults, not to what was stored), so the phone sends the whole list it read with its changes.
 * - `branding` is never sent: the images and their placement stay on the computer.
 * - The server lets every member save these; the phone offers Save to the owner, admins and
 *   managers.
 * - `PUT /users/me/profile` needs a 10-digit Indian mobile; `POST /auth/change-password` needs
 *   the current password and ends the account's other sessions (this phone stays signed in).
 */
import type {
  InvoiceFieldFlags,
  InvoiceFieldKey,
  InvoicePrintSettings,
  InvoicePrintSettingsUpdate,
} from '../../api/setupContracts';
import { t, type StringId } from '../../i18n';
import { normalisePhone } from '../../lib/phone';

export type DocKind = 'regular' | 'basic';

export const PRINTER_CHOICES = ['NORMAL', 'THERMAL_3INCH', 'DOT_MATRIX'] as const;
export type PrinterChoice = (typeof PRINTER_CHOICES)[number];

const PRINTER_LABEL: Record<PrinterChoice, StringId> = {
  NORMAL: 'printSettings.printerA4',
  THERMAL_3INCH: 'printSettings.printerThermal',
  DOT_MATRIX: 'printSettings.printerDotMatrix',
};

const PRINTER_LINE: Record<PrinterChoice, StringId> = {
  NORMAL: 'printSettings.printerA4Line',
  THERMAL_3INCH: 'printSettings.printerThermalLine',
  DOT_MATRIX: 'printSettings.printerDotMatrixLine',
};

export function printerOptions() {
  return PRINTER_CHOICES.map((value) => ({
    value,
    label: t(PRINTER_LABEL[value]),
    line: t(PRINTER_LINE[value]),
  }));
}

export function printerLabel(value: string | null | undefined): string {
  const known = PRINTER_CHOICES.find((p) => p === value);
  return known ? t(PRINTER_LABEL[known]) : t(PRINTER_LABEL.NORMAL);
}

/** Who may save the print settings on the phone. */
export function canEditPrintSettings(role: string | null | undefined): boolean {
  return role === 'OWNER' || role === 'ADMIN' || role === 'MANAGER';
}

export interface FieldGroup {
  title: string;
  rows: Array<{ key: InvoiceFieldKey; label: string }>;
}

const GROUPS: ReadonlyArray<{
  title: StringId;
  rows: ReadonlyArray<{ key: InvoiceFieldKey; label: StringId }>;
}> = [
  {
    title: 'printSettings.groupShop',
    rows: [
      { key: 'showShopAddress', label: 'printSettings.fAddress' },
      { key: 'showShopTagline', label: 'printSettings.fTagline' },
      { key: 'showShopPhone', label: 'printSettings.fPhone' },
      { key: 'showShopEmail', label: 'printSettings.fEmail' },
      { key: 'showShopGstin', label: 'printSettings.fGstin' },
      { key: 'showShopPan', label: 'printSettings.fPan' },
      { key: 'showShopDlNo', label: 'printSettings.fDl' },
      { key: 'showShopFssai', label: 'printSettings.fFssai' },
    ],
  },
  {
    title: 'printSettings.groupCustomer',
    rows: [
      { key: 'showCustomerName', label: 'printSettings.fName' },
      { key: 'showCustomerAddress', label: 'printSettings.fAddress' },
      { key: 'showCustomerPhone', label: 'printSettings.fPhone' },
      { key: 'showCustomerEmail', label: 'printSettings.fEmail' },
      { key: 'showCustomerGstin', label: 'printSettings.fGstin' },
      { key: 'showCustomerPan', label: 'printSettings.fPan' },
      { key: 'showCustomerDlNo', label: 'printSettings.fDl' },
    ],
  },
  {
    title: 'printSettings.groupMoney',
    rows: [
      { key: 'showPaymentMethod', label: 'printSettings.fPaymentMethod' },
      { key: 'showCashReceived', label: 'printSettings.fCashReceived' },
      { key: 'showTaxDetails', label: 'printSettings.fTaxDetails' },
      { key: 'showAmountInWords', label: 'printSettings.fAmountInWords' },
      { key: 'showAmountSaved', label: 'printSettings.fAmountSaved' },
      { key: 'showAdditionalDiscount', label: 'printSettings.fAdditionalDiscount' },
    ],
  },
];

/**
 * The switches of one document. A flag the server did not send is left out (a newer or older
 * server may not have it), and an estimate has no GST breakdown to show.
 */
export function fieldGroups(fields: InvoiceFieldFlags | null | undefined): FieldGroup[] {
  const sent = fields ?? {};
  return GROUPS.map((group) => ({
    title: t(group.title),
    rows: group.rows
      .filter((row) => typeof sent[row.key] === 'boolean')
      .map((row) => ({ key: row.key, label: t(row.label) })),
  })).filter((group) => group.rows.length > 0);
}

export interface PrintForm {
  printer: string;
  footerNote: string;
  regular: InvoiceFieldFlags;
  basic: InvoiceFieldFlags;
}

export function printFormOf(settings: InvoicePrintSettings): PrintForm {
  return {
    printer: settings.defaultPrinterType || 'NORMAL',
    footerNote: settings.footerNote ?? '',
    regular: { ...(settings.regularFields ?? {}) },
    basic: { ...(settings.basicFields ?? {}) },
  };
}

function flagsChanged(a: InvoiceFieldFlags, b: InvoiceFieldFlags): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) if (a[key] !== b[key]) return true;
  return false;
}

/** What to send: only the parts that changed, a changed field list whole. Null: nothing changed. */
export function printUpdate(
  was: InvoicePrintSettings,
  form: PrintForm,
): InvoicePrintSettingsUpdate | null {
  const before = printFormOf(was);
  const update: InvoicePrintSettingsUpdate = {};
  if (form.printer !== before.printer) update.defaultPrinterType = form.printer;
  if (form.footerNote.trim() !== before.footerNote.trim())
    update.footerNote = form.footerNote.trim();
  if (flagsChanged(form.regular, before.regular)) update.regularFields = form.regular;
  if (flagsChanged(form.basic, before.basic)) update.basicFields = form.basic;
  return Object.keys(update).length > 0 ? update : null;
}

// --- my account ---

export interface AccountErrors {
  name?: string;
  phone?: string;
}

export function accountErrors(name: string, phone: string): AccountErrors {
  const errors: AccountErrors = {};
  if (name.trim() === '') errors.name = t('myAccount.nameMissing');
  if (!normalisePhone(phone)) errors.phone = t('customer.phoneInvalid');
  return errors;
}

export interface PasswordErrors {
  current?: string;
  next?: string;
  again?: string;
}

/** The phone's own checks; the server checks the current password and its own rules. */
export const MIN_PASSWORD = 8;

export function passwordErrors(current: string, next: string, again: string): PasswordErrors {
  const errors: PasswordErrors = {};
  if (current === '') errors.current = t('myAccount.currentMissing');
  if (next.length < MIN_PASSWORD) errors.next = t('myAccount.passwordShort', { min: MIN_PASSWORD });
  else if (next === current) errors.next = t('myAccount.passwordSame');
  if (again !== next) errors.again = t('myAccount.passwordMismatch');
  return errors;
}
