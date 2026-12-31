/**
 * What the GSTIN line under a vendor's or customer's GSTIN says, from `GET /taxation/gstin/{gstin}`
 * (the web's `GstinField`), and what "Use these details" fills. Pure.
 *
 * The lookup needs the `taxes` module (the server's rule for `/taxation/*`); without it the form
 * keeps its offline check only, and the state still follows the GSTIN.
 */
import type { GstinLookup } from '../../api/setupContracts';
import { t } from '../../i18n';
import { dotJoin } from '../../lib/text';

/** Who holds the GSTIN: the warnings read differently for the two sides of a bill. */
export type GstinParty = 'vendor' | 'customer';

export type GstinTone = 'secondary' | 'warning' | 'danger' | 'success';

export interface GstinLine {
  text: string;
  tone: GstinTone;
  /** A verified record whose name and address can be put into the form. */
  usable: boolean;
}

/** Whether the user may ask the GST network (`/shops/me/access` → `modules.taxes`). */
export function canLookUpGstin(modules: Record<string, boolean> | null | undefined): boolean {
  return modules?.taxes === true;
}

/** "Legal name (Trade name) · State", the parts the record has. */
export function gstinRecordName(record: GstinLookup): string {
  const legal = record.legalName?.trim() ?? '';
  const trade = record.tradeName?.trim() ?? '';
  return dotJoin(
    legal && trade && trade !== legal ? `${legal} (${trade})` : legal || trade || null,
    record.stateName?.trim() || null,
  );
}

/** The line under the GSTIN field; null when there is nothing to say. */
export function gstinLine(record: GstinLookup | null, party: GstinParty): GstinLine | null {
  if (!record) return null;
  if (!record.valid) {
    return {
      text: record.problem?.trim() || t('vendor.gstinInvalid'),
      tone: 'danger',
      usable: false,
    };
  }
  if (!record.verificationAvailable) {
    return { text: t('gstin.offlineOnly'), tone: 'secondary', usable: false };
  }
  if (!record.verified) {
    return { text: t('gstin.notConfirmed'), tone: 'secondary', usable: false };
  }
  const name = gstinRecordName(record);
  const status = record.status?.trim() ?? '';
  if (status && status.toLowerCase() !== 'active') {
    return {
      text: dotJoin(
        name || null,
        party === 'vendor'
          ? t('gstin.inactiveVendor', { status })
          : t('gstin.inactiveCustomer', { status }),
      ),
      tone: 'warning',
      usable: true,
    };
  }
  if (record.taxpayerType?.toLowerCase().includes('composition')) {
    return {
      text: dotJoin(
        name || null,
        party === 'vendor' ? t('gstin.compositionVendor') : t('gstin.compositionCustomer'),
      ),
      tone: 'warning',
      usable: true,
    };
  }
  return { text: name || t('gstin.confirmed'), tone: 'success', usable: true };
}

/** The form fields a GST record can fill. The state always follows the GSTIN itself. */
export interface GstinFill {
  name?: string;
  line1?: string;
  city?: string;
  pincode?: string;
}

/** What "Use these details" puts into the form: only the parts the record has. */
export function gstinFill(record: GstinLookup): GstinFill {
  const fill: GstinFill = {};
  const name = (record.tradeName?.trim() || record.legalName?.trim()) ?? '';
  if (name) fill.name = name;
  if (record.address?.trim()) fill.line1 = record.address.trim();
  if (record.city?.trim()) fill.city = record.city.trim();
  const pin = (record.pincode ?? '').replace(/\D/g, '');
  if (pin.length === 6) fill.pincode = pin;
  return fill;
}
