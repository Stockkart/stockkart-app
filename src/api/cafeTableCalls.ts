/**
 * Parity: cafe (tables and QR). Guest ordering settings, a table's QR, deleting a table, the count report. Spread into `cafeClient.ts`.
 *
 * Roles on the server: a new QR code, deleting a table and saving the settings are the owner's
 * (`CafeTableController.requireOwner`, 403 for anyone else); reading the settings is any staff
 * member's; the report is the owner's or a manager's (`CafeStockCountService.requireCafeManager`);
 * a picture upload is the owner's, an admin's or a manager's. Screens hide what would be refused.
 */
import type { CafeTable } from './cafeContracts';
import type { CafeClientIo } from './cafeClient';
import type {
  CafeQrSettings,
  CafeQrSettingsInput,
  CafeStockReport,
  PictureFile,
} from './cafeTableContracts';

export interface CafeTableCalls {
  /** Owner only. Refused while guests hold the table: "Table T1 has guests ordering. Disable it instead." */
  deleteCafeTable(tableId: string): Promise<void>;
  /** Owner only. The table with a new `qrToken` / `orderUrl`; the printed code stops working at once. */
  regenerateCafeTableQr(tableId: string): Promise<CafeTable>;
  cafeQrSettings(): Promise<CafeQrSettings>;
  /** Owner only. */
  saveCafeQrSettings(input: CafeQrSettingsInput): Promise<CafeQrSettings>;
  /**
   * Stores the UPI scanner picture the way a dish photo is stored (`PUT /shops/me/menu/photos`,
   * multipart part `file`, PNG or JPEG, at most 2 MB) and answers with its key, which the next
   * settings save carries as `upiQrPhotoKey`.
   */
  uploadScannerPicture(file: PictureFile): Promise<{ photoKey: string }>;
  /** `{url, headers}` of a stored picture (it needs the session, so an `Image` gets the headers). */
  scannerPicture(photoKey: string): { url: string; headers: Record<string, string> };
  /** `from` and `to` are count ids, the earlier count first. */
  stockCountReport(fromCountId: string, toCountId: string): Promise<CafeStockReport>;
}

export function cafeTableMethods(io: CafeClientIo): CafeTableCalls {
  const { call } = io;
  const enc = encodeURIComponent;
  return {
    async deleteCafeTable(tableId) {
      await call<null>('DELETE', `/cafe/tables/${enc(tableId)}`);
    },
    regenerateCafeTableQr: (tableId) =>
      call<CafeTable>('POST', `/cafe/tables/${enc(tableId)}/qr/regenerate`),
    cafeQrSettings: () => call<CafeQrSettings>('GET', '/cafe/qr-settings'),
    saveCafeQrSettings: (input) => call<CafeQrSettings>('PUT', '/cafe/qr-settings', input),
    uploadScannerPicture(file) {
      const form = new FormData();
      // React Native's FormData takes a file as { uri, name, type }.
      form.append('file', file as unknown as Blob);
      return call<{ photoKey: string }>('PUT', '/shops/me/menu/photos', form);
    },
    scannerPicture: (photoKey) =>
      io.download(`/shops/me/menu/photos?key=${enc(photoKey)}`, 'image/*'),
    stockCountReport: (from, to) =>
      call<CafeStockReport>('GET', `/cafe/counts/report?from=${enc(from)}&to=${enc(to)}`),
  };
}
