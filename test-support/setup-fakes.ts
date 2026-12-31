/**
 * Parity (stock entry, contacts, team and shop set-up): the fake client's calls for
 * `setupCalls.ts`, kept apart so the block in `screen-harness.tsx` stays one line. Reads answer
 * empty; writes never settle unless a test scripts them.
 */
import type { SetupCalls } from '../src/api/setupCalls';

const never = () => new Promise<never>(() => undefined);

export const SETUP_FAKES: Record<keyof SetupCalls, unknown> = {
  gstinLookup: async (gstin: string) => ({
    gstin,
    valid: true,
    verified: false,
    verificationAvailable: false,
  }),
  recordCharge: never,
  recordDetailedSettlement: never,
  accessAdmin: async () => ({ productSearchEditMode: 'FULL_EDIT', members: [] }),
  saveMemberModules: never,
  changeMemberRole: never,
  invoicePrintSettings: async () => ({ defaultPrinterType: 'NORMAL' }),
  saveInvoicePrintSettings: never,
  invoiceSeries: async () => ({}),
  myAccount: async () => ({ userId: 'u1', name: 'Rakesh Sharma', email: 'r@shop.in' }),
  saveMyAccount: never,
  changePassword: never,
  planPayments: async () => [],
  shopAddOns: async () => [],
  planReceiptPdf: (orderId: string) => ({
    url: `https://api.test/plans/orders/${orderId}/receipt`,
    headers: {},
  }),
  barcodeLabels: async () => [],
};
