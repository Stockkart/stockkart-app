/**
 * Edit details: the rules of changing a product's details from its page, the way the desktop's
 * product details do it. Which fields this user may change follows the server's own check
 * (`RbacService.validateProductSearchFieldUpdates`): the owner may change all; anyone else needs
 * `productSearch.canEdit`, and with `PERMISSION_BASED` each field must be in `editableFields`.
 *
 * Save sends only what changed (`PUT /inventory/{id}`), so the server never sees a field this
 * user may not edit. An emptied field is named in `clearFields` (a null means "keep" there). A
 * vertical field can be changed but not emptied: the server merges the `verticalFields` bag and
 * keeps the stored value for a null (found by the live contract test), so the form says so
 * instead of pretending. Prices are not here: they are changed on Change price. Pure.
 */
import type { SchemaField } from '@stockkart/shop-rules';

import type { InventoryItem, ShopAccess } from '../../api/contracts';
import type { ProductUpdate } from '../../api/searchCalls';

/** The details every product has, in the order the form shows them. */
export const CORE_FIELDS = [
  'name',
  'companyName',
  'barcode',
  'location',
  'hsn',
  'description',
] as const;

export type CoreField = (typeof CORE_FIELDS)[number];

/** Whether the server would let this user send `field` (an RBAC field key). */
export function canEditField(access: ShopAccess | null | undefined, field: string): boolean {
  if (!access) return false;
  if (access.owner) return true;
  const ps = access.productSearch;
  if (!ps?.canEdit) return false;
  // The server reads the mode only (not `canEditAll`).
  if (ps.editMode === 'FULL_EDIT') return true;
  return (ps.editableFields ?? []).includes(field);
}

export function editableCoreFields(access: ShopAccess | null | undefined): CoreField[] {
  return CORE_FIELDS.filter((field) => canEditField(access, field));
}

const EXTRA_TYPES = new Set(['string', 'date', 'enum', 'number']);

/**
 * The shop's own (vertical) fields this user may change: batch and expiry in a pharmacy, the
 * ingredient type in a cafe. Only fields kept in the vertical bag; the rest are core fields above
 * or stay on the computer.
 */
export function editableExtraFields(
  access: ShopAccess | null | undefined,
  schemaFields: readonly SchemaField[],
): SchemaField[] {
  return schemaFields.filter(
    (field) =>
      field.storage === 'extension' &&
      EXTRA_TYPES.has(field.type) &&
      canEditField(access, field.key),
  );
}

/** True when Edit details has anything to show for this user. */
export function canEditDetails(
  access: ShopAccess | null | undefined,
  schemaFields: readonly SchemaField[],
): boolean {
  return (
    editableCoreFields(access).length > 0 || editableExtraFields(access, schemaFields).length > 0
  );
}

/** A vertical field's value on the batch as the form's text (a date as `yyyy-MM-dd`). */
export function extraValue(item: InventoryItem, field: SchemaField): string {
  const fromBag = item.verticalFields?.[field.key];
  const direct = (item as unknown as Record<string, unknown>)[field.apiKey || field.key];
  const raw = fromBag != null && fromBag !== '' ? fromBag : direct;
  if (raw == null || raw === '') return '';
  if (field.key === 'sellDirect' && typeof raw === 'boolean') return raw ? 'yes' : 'no';
  const text = String(raw).trim();
  return field.type === 'date' ? text.slice(0, 10) : text;
}

/** Field key → the text in its box. */
export type ProductForm = Record<string, string>;

export function productFormOf(item: InventoryItem, extras: readonly SchemaField[]): ProductForm {
  const form: ProductForm = {};
  for (const field of CORE_FIELDS) form[field] = String(item[field] ?? '');
  for (const field of extras) form[field.key] = extraValue(item, field);
  return form;
}

/** What an HSN box keeps of what was typed: digits only, at most 8 (the web's `hsnInput`). */
export function hsnInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 8);
}

export type ProductProblem = 'missing' | 'hsnShape' | 'notNumber' | 'cannotEmpty';

function extraPayload(field: SchemaField, text: string): unknown {
  if (field.key === 'sellDirect') {
    if (text === 'yes' || text === 'true') return true;
    if (text === 'no' || text === 'false') return false;
  }
  if (field.type === 'number') return Number(text);
  if (field.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text}T00:00:00Z`;
  return text;
}

/**
 * What to send: the shown fields whose text changed. The name cannot be emptied, an HSN is 4, 6
 * or 8 digits, a vertical field that has a value keeps one, a number field takes a number.
 */
export function productChanges(
  item: InventoryItem,
  form: ProductForm,
  core: readonly CoreField[],
  extras: readonly SchemaField[],
): { update: ProductUpdate; problems: Record<string, ProductProblem>; changed: boolean } {
  const update: ProductUpdate = {};
  const problems: Record<string, ProductProblem> = {};
  const clearFields: string[] = [];

  for (const field of core) {
    const next = (form[field] ?? '').trim();
    const before = String(item[field] ?? '').trim();
    if (field === 'name' && next === '') {
      problems.name = 'missing';
      continue;
    }
    if (field === 'hsn' && next !== '' && ![4, 6, 8].includes(next.length)) {
      problems.hsn = 'hsnShape';
      continue;
    }
    if (next === before) continue;
    if (next === '') clearFields.push(field);
    else update[field] = next;
  }

  const bag: Record<string, unknown> = {};
  for (const field of extras) {
    const next = (form[field.key] ?? '').trim();
    const before = extraValue(item, field);
    if (next === '' && before !== '') {
      problems[field.key] = field.required ? 'missing' : 'cannotEmpty';
      continue;
    }
    if (field.type === 'number' && next !== '' && !Number.isFinite(Number(next))) {
      problems[field.key] = 'notNumber';
      continue;
    }
    if (next === before) continue;
    bag[field.key] = extraPayload(field, next);
  }
  if (Object.keys(bag).length > 0) update.verticalFields = bag;
  if (clearFields.length > 0) update.clearFields = clearFields;
  return { update, problems, changed: Object.keys(update).length > 0 };
}

/** A typed alert level: a whole number from 0, or null when it is not one. */
export function alertLevelValue(text: string): number | null {
  const cleaned = text.trim();
  if (!/^\d{1,7}$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** Whether the user may set the low-stock alert level (`thresholdCount`). */
export function canSetAlert(access: ShopAccess | null | undefined): boolean {
  return canEditField(access, 'thresholdCount');
}
