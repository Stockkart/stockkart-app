/**
 * Shop profile (the web's Profile page, Shop tab, `core/user/src/pages/ProfilePage.tsx`): the
 * shop's details as rows, and the edit form for the two things that can change, the tagline and
 * the address. Name, contact and tax ids are read-only, as on the web.
 *
 * Pure: no Expo or React Native import.
 */
import type { ShopDetail, ShopLocation, UpdateShopRequest } from '../../api/contracts';
import { t, type StringId } from '../../i18n';
import { GST_STATES } from '../../lib/gstStates';
import { instantLabel } from '../../lib/instant';

/** The address as one line: "12 Main Rd, Near bus stand, Delhi, Delhi 110001". */
export function addressLine(location: ShopLocation | null | undefined): string {
  if (!location) return '';
  const cityLine = [location.city, [location.state, location.pin].filter(Boolean).join(' ')]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(', ');
  return [location.primaryAddress, location.secondaryAddress, cityLine]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(', ');
}

const SHOP_TYPE: Record<string, StringId> = {
  RETAILER: 'profile.retailer',
  DISTRIBUTOR: 'profile.distributor',
  WHOLESALER: 'profile.wholesaler',
};

function titleCase(text: string): string {
  const lower = text.trim().toLowerCase().replace(/[_-]+/g, ' ');
  return lower ? lower[0].toUpperCase() + lower.slice(1) : '';
}

/** "Retailer · Grocery · Active". */
export function shopKindLine(shop: ShopDetail): string {
  const type = shop.shopType ? SHOP_TYPE[shop.shopType] : undefined;
  return [
    type ? t(type) : titleCase(shop.shopType ?? ''),
    titleCase(shop.verticalId ?? ''),
    titleCase(shop.status ?? ''),
  ]
    .filter(Boolean)
    .join(' · ');
}

export interface DetailRow {
  key: string;
  label: string;
  value: string;
}

/** The rows that have a value, in the web's order. */
export function detailRows(shop: ShopDetail): DetailRow[] {
  const rows: Array<[string, StringId, string | null | undefined]> = [
    ['opened', 'profile.opened', instantLabel(shop.createdAt)],
    ['phone', 'profile.phone', shop.contactPhone],
    ['email', 'profile.email', shop.contactEmail],
    ['gstin', 'profile.gstin', shop.gstinNo],
    ['pan', 'profile.pan', shop.panNo],
    ['dl', 'profile.dl', shop.dlNo],
    ['fssai', 'profile.fssai', shop.fssai],
    ['address', 'profile.address', addressLine(shop.location)],
  ];
  return rows
    .filter(([, , value]) => Boolean(value?.trim()))
    .map(([key, label, value]) => ({ key, label: t(label), value: (value ?? '').trim() }));
}

export interface ProfileForm {
  tagline: string;
  primaryAddress: string;
  secondaryAddress: string;
  city: string;
  state: string;
  pin: string;
}

export function formOf(shop: ShopDetail): ProfileForm {
  const l = shop.location;
  return {
    tagline: shop.tagline ?? '',
    primaryAddress: l?.primaryAddress ?? '',
    secondaryAddress: l?.secondaryAddress ?? '',
    city: l?.city ?? '',
    state: l?.state ?? '',
    pin: l?.pin ?? '',
  };
}

export type ProfileErrors = Partial<Record<keyof ProfileForm, string>>;

/** The server's own rules (`ShopValidator`): an address needs line 1, city, state and PIN. */
export function profileErrors(form: ProfileForm): ProfileErrors {
  const errors: ProfileErrors = {};
  if (!form.primaryAddress.trim()) errors.primaryAddress = t('profile.addressMissing');
  if (!form.city.trim()) errors.city = t('profile.cityMissing');
  if (!form.state.trim()) errors.state = t('profile.stateMissing');
  if (!/^\d{6}$/.test(form.pin.trim())) errors.pin = t('profile.pinBad');
  return errors;
}

/** Only digits, at most 6 (an Indian PIN code). */
export function pinInput(text: string): string {
  return text.replace(/\D/g, '').slice(0, 6);
}

/**
 * What to send: the tagline (`""` clears it; the web cannot clear one) and the whole address
 * (a sent `location` replaces it). The country is kept as stored, `IND` when there is none.
 */
export function updateRequest(form: ProfileForm, shop: ShopDetail): UpdateShopRequest {
  const secondary = form.secondaryAddress.trim();
  return {
    tagline: form.tagline.trim(),
    location: {
      primaryAddress: form.primaryAddress.trim(),
      ...(secondary ? { secondaryAddress: secondary } : { secondaryAddress: null }),
      city: form.city.trim(),
      state: form.state.trim(),
      pin: form.pin.trim(),
      country: shop.location?.country?.trim() || 'IND',
    },
  };
}

/**
 * The state picker's options: the same list the vendor and customer forms use (by name, since the
 * shop stores the state's name). A state already saved in other words stays first, so opening the
 * form never changes it.
 */
export function stateOptions(current: string): Array<{ value: string; label: string }> {
  const names = GST_STATES.map((s) => s.name);
  const saved = current.trim();
  const known = names.some((n) => n.toLowerCase() === saved.toLowerCase());
  return [...(saved && !known ? [saved] : []), ...names].map((n) => ({ value: n, label: n }));
}
