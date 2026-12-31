/**
 * "Share invoice": download the bill's PDF (`GET /invoices/{id}/pdf`, the same PDF the web prints)
 * into the app's cache and open Android's share sheet for it, so it can go to WhatsApp, e-mail or a
 * printer app. The file is downloaded fresh each time: a bill's PDF is small, and a fresh copy
 * shows any change made on the computer.
 *
 * The file operations are injected (`expoInvoiceFiles.ts` on the phone); this module only holds
 * the order of the steps and the file name rule, so it runs in node tests.
 *
 * Wave 4 adds `shareFile`: the same steps for a report file of any type (PDF, Excel, JSON).
 */
import { FILE_TYPES, type FileType } from './reportFiles';

export interface InvoiceFileSystem {
  /** Downloads `url` (sending `headers`) to a cache file named `fileName`; returns its URI. */
  download(url: string, headers: Record<string, string>, fileName: string): Promise<string>;
  /** Opens the share sheet for a downloaded file (a PDF unless `type` says otherwise). */
  share(fileUri: string, title: string, type?: { mimeType: string; uti: string }): Promise<void>;
  /** Deletes every downloaded invoice (sign out). */
  clear(): Promise<void>;
}

/** What the PDF is: the file name starts with it (`CreditNote-CN-12.pdf`). */
export type PdfKind = 'Invoice' | 'CreditNote' | 'DebitNote' | 'Estimate' | 'KOT';

export interface InvoiceFiles {
  share(
    source: { url: string; headers: Record<string, string> },
    invoiceNo: string,
    kind?: PdfKind,
  ): Promise<void>;
  // --- wave 4: report files ---
  /** Downloads a report file and opens the share sheet for it, named `fileName`. */
  shareFile(
    source: { url: string; headers: Record<string, string> },
    fileName: string,
    type: FileType,
  ): Promise<void>;
  /** wave 5: any PDF under a file name of the caller's (a payslip: `payslip-EMP-004-2026-11.pdf`). */
  sharePdf(
    source: { url: string; headers: Record<string, string> },
    fileName: string,
  ): Promise<void>;
  clear(): Promise<void>;
}

/** `Invoice-INV-0042.pdf`: letters, digits, `-` and `_` only. */
export function invoiceFileName(invoiceNo: string, kind: PdfKind = 'Invoice'): string {
  const safe = invoiceNo
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${kind}-${safe || 'bill'}.pdf`;
}

/** The native download's "not signed in" answer. */
export function isUnauthorizedDownload(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /status:?\s*401\b/.test(message);
}

export function invoiceFilesOver(fs: InvoiceFileSystem): InvoiceFiles {
  return {
    async share(source, invoiceNo, kind) {
      const name = invoiceFileName(invoiceNo, kind);
      const uri = await fs.download(source.url, source.headers, name);
      await fs.share(uri, name);
    },
    async shareFile(source, fileName, type) {
      const uri = await fs.download(source.url, source.headers, fileName);
      await fs.share(uri, fileName, FILE_TYPES[type]);
    },
    async sharePdf(source, fileName) {
      const uri = await fs.download(source.url, source.headers, fileName);
      await fs.share(uri, fileName);
    },
    clear: () => fs.clear(),
  };
}
