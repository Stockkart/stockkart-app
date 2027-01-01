/**
 * Paper for a round: the kitchen tickets just made and, with `bill`, the paid bill, shared as one
 * PDF (web `lib/printOrder.ts` `printRound`, `POST /cafe/purchases/{id}/print?kotIds=…&bill=…`).
 * The tickets come unstamped: this is their first copy. On a server without the one-PDF call
 * (404) the documents are shared one after another instead: each ticket's PDF, then the bill's.
 *
 * Rejects with the download's error (the caller shows it; `isUnauthorizedDownload` means the
 * session is over).
 */
import type { Services } from '../../../app/services';
import { invoiceFileName, isMissingDownload } from '../../../lib/invoiceFiles';
import { phonePrinterType } from '../../sales/salesView';
import { ticketFileNo } from './ticketsView';

export interface ShareRoundOptions {
  /** What the files are named after: the bill's invoice number, else a table or token name. */
  name?: string;
}

/** `Invoice-INV-12.pdf` with the bill, `KOT-T5.pdf` for tickets only; the bill id's tail without a name. */
export function roundFileName(purchaseId: string, bill: boolean, name?: string): string {
  return invoiceFileName(name?.trim() || purchaseId.slice(-6), bill ? 'Invoice' : 'KOT');
}

export async function shareRound(
  services: Pick<Services, 'client' | 'invoices'>,
  purchaseId: string,
  kotIds: readonly string[],
  bill: boolean,
  options: ShareRoundOptions = {},
): Promise<void> {
  const { client, invoices } = services;
  const ids = kotIds.filter((id) => id.trim() !== '');
  if (!ids.length && !bill) return;
  try {
    await invoices.sharePdf(
      client.roundPrintPdf(purchaseId, ids, bill),
      roundFileName(purchaseId, bill, options.name),
    );
    return;
  } catch (error) {
    if (!isMissingDownload(error)) throw error;
  }
  // An older server: one file per document, in print order.
  if (ids.length) {
    const known = await client.billKots(purchaseId).catch(() => []);
    for (const kotId of ids) {
      const ticket = known.find((k) => k.kotId === kotId);
      await invoices.share(
        client.kotPdf(kotId),
        ticket ? ticketFileNo(ticket) : kotId.slice(-6),
        'KOT',
      );
    }
  }
  if (bill) {
    const settings = await client.invoiceSettings().catch(() => null);
    await invoices.share(
      client.invoicePdf(purchaseId, phonePrinterType(settings)),
      options.name?.trim() || purchaseId.slice(-6),
      'Invoice',
    );
  }
}
