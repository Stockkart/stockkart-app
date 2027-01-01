/** Parity: cafe (tables). Fakes of `src/api/cafeTableCalls.ts`: reads answer empty, writes never settle. */
import type { CafeTableCalls } from '../src/api/cafeTableCalls';

const never = () => new Promise<never>(() => undefined);

export const CAFE_TABLE_FAKES: Record<keyof CafeTableCalls, unknown> = {
  deleteCafeTable: never,
  regenerateCafeTableQr: never,
  cafeQrSettings: async () => ({
    enabled: false,
    paymentTiming: 'PAY_LAST',
    showUpi: false,
    upiId: null,
    upiQrImageUrl: null,
    upiQrPhotoKey: null,
    multipleCustomersPerTable: true,
    updatedAt: null,
  }),
  saveCafeQrSettings: never,
  uploadScannerPicture: never,
  scannerPicture: (key: string) => ({
    url: `https://api.test/shops/me/menu/photos?key=${key}`,
    headers: {},
  }),
  stockCountReport: never,
};
