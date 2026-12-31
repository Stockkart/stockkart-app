/**
 * HSN codes. The web's input keeps digits only, at most 8 (`core/product/src/lib/hsnInput.ts`);
 * inventory-api takes 4, 6 or 8 digits and only codes in its GST list (`InventoryValidator`).
 */

/** Digits only, at most 8. */
export function sanitizeHsn(text: string): string {
  return text.replace(/\D/g, '').slice(0, 8);
}

/** 4, 6 or 8 digits: the shapes inventory-api accepts. */
export function hsnShapeOk(hsn: string): boolean {
  return /^(\d{4}|\d{6}|\d{8})$/.test(hsn);
}
