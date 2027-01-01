/**
 * Parity: cafe (tables and QR). Types of `cafeTableCalls.ts`, mirroring the web's
 * `plugins/cafe/src/types/tables.ts` (`CafeQrSettings`) and `types/stock.ts` (`CafeStockReport`),
 * checked against `CafeTableService` / `CafeStockCountService` in the API.
 */

/** The accents a table's card can take (`CafeTableService.COLORS`, the web's theme accents). */
export const TABLE_COLORS = ['navy', 'teal', 'indigo', 'rose', 'amber'] as const;
export type TableColor = (typeof TABLE_COLORS)[number];

export type CafePaymentTiming = 'PAY_FIRST' | 'PAY_LAST';

/** `GET /cafe/qr-settings` (any staff member). A shop that never saved gets the defaults. */
export interface CafeQrSettings {
  enabled: boolean;
  paymentTiming: CafePaymentTiming;
  showUpi: boolean;
  upiId: string | null;
  upiQrImageUrl: string | null;
  /** The scanner picture uploaded like a menu photo; shown to guests instead of the link. */
  upiQrPhotoKey?: string | null;
  /** Missing from an older API, which means allowed. */
  multipleCustomersPerTable?: boolean;
  updatedAt: string | null;
}

/** `PUT /cafe/qr-settings` (owner only). The whole document is replaced. */
export interface CafeQrSettingsInput {
  enabled: boolean;
  paymentTiming: CafePaymentTiming;
  showUpi: boolean;
  upiId: string | null;
  upiQrImageUrl: string | null;
  upiQrPhotoKey: string | null;
  multipleCustomersPerTable: boolean;
}

/** A picture on the phone, as React Native's `FormData` takes a file. */
export interface PictureFile {
  uri: string;
  name: string;
  type: 'image/jpeg' | 'image/png';
}

/**
 * One ingredient between two counts, whole base units. `openingCounted` / `closingCounted` are
 * null when it was not counted then; `loss` sums every count in the window (below 0 = found extra).
 */
export interface CafeStockReportLine {
  productId: string;
  name: string | null;
  baseUnit: string | null;
  openingCounted: number | null;
  closingCounted: number | null;
  received: number;
  recipeEstimate: number;
  thrownAway: number;
  loss: number;
}

/** `GET /cafe/counts/report?from=<count id>&to=<count id>` (owner or manager). */
export interface CafeStockReport {
  fromCountId: string;
  toCountId: string;
  from: string;
  to: string;
  lines: CafeStockReportLine[];
}
