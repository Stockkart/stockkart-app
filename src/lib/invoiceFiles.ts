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
import {
  isNotAuthenticated,
  isServerRefusal,
  NotReachable,
  refusalOf,
  type FetchLike,
} from '../api/transport';
import { FILE_TYPES, type FileType } from './reportFiles';

// --- parity: cafe: a file the server answers to a POST ---
/** How a file is asked for: GET (every file before the cafe's printed copies) or POST. */
export type DownloadMethod = 'GET' | 'POST';

/** A file to download: its address, the headers to send and, for a POST, the method. */
export interface FileSource {
  url: string;
  headers: Record<string, string>;
  /** Left out means GET. */
  method?: DownloadMethod;
}
// --- end parity: cafe ---

export interface InvoiceFileSystem {
  /**
   * Downloads `url` (sending `headers`) to a cache file named `fileName`; returns its URI.
   * `method` is only passed for a POST (parity: cafe); without it the download is a GET.
   */
  download(
    url: string,
    headers: Record<string, string>,
    fileName: string,
    method?: DownloadMethod,
  ): Promise<string>;
  /** Opens the share sheet for a downloaded file (a PDF unless `type` says otherwise). */
  share(fileUri: string, title: string, type?: { mimeType: string; uti: string }): Promise<void>;
  /** Deletes every downloaded invoice (sign out). */
  clear(): Promise<void>;
}

/** What the PDF is: the file name starts with it (`CreditNote-CN-12.pdf`). */
export type PdfKind = 'Invoice' | 'CreditNote' | 'DebitNote' | 'Estimate' | 'KOT';

export interface InvoiceFiles {
  share(source: FileSource, invoiceNo: string, kind?: PdfKind): Promise<void>;
  // --- wave 4: report files ---
  /** Downloads a report file and opens the share sheet for it, named `fileName`. */
  shareFile(source: FileSource, fileName: string, type: FileType): Promise<void>;
  /** wave 5: any PDF under a file name of the caller's (a payslip: `payslip-EMP-004-2026-11.pdf`). */
  sharePdf(source: FileSource, fileName: string): Promise<void>;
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
  if (isNotAuthenticated(error)) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /status:?\s*401\b/.test(message);
}

// --- parity: cafe ---
/**
 * The server said "no such thing" to a download: a POST's refusal with 404, or the native GET's
 * "status: 404". A server without a newer endpoint answers this way.
 */
export function isMissingDownload(error: unknown): boolean {
  if (isServerRefusal(error)) return error.status === 404;
  if (error instanceof NotReachable) return error.status === 404;
  const message = error instanceof Error ? error.message : String(error);
  return /status:?\s*404\b/.test(message);
}

/** A binary POST may take a moment longer than a JSON call: the server renders a PDF. */
export const POST_DOWNLOAD_TIMEOUT_MS = 30_000;

/**
 * The bytes a POST answers with (`fetch` injected: the phone's on the phone). Failures are the
 * client's three errors, so a screen shows them like any other call: a refusal carries the
 * server's text word for word, a 401 is "not authenticated", the rest is "not reachable".
 */
export async function postDownloadBytes(
  fetchImpl: FetchLike,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number = POST_DOWNLOAD_TIMEOUT_MS,
): Promise<Uint8Array> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response: Response;
    try {
      response = await fetchImpl(url, { method: 'POST', headers, signal: controller.signal });
    } catch (error) {
      const aborted = error instanceof Error && error.name === 'AbortError';
      throw new NotReachable(aborted ? 'TIMEOUT' : 'CONNECTION', undefined, error);
    }
    if (response.status >= 500) throw new NotReachable('SERVER_ERROR', response.status);
    if (!response.ok) {
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        // Not the API's error body: `refusalOf` answers "not reachable" with the status.
      }
      throw refusalOf(response.status, payload);
    }
    try {
      return new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      throw new NotReachable('BAD_ANSWER', response.status, error);
    }
  } finally {
    clearTimeout(timer);
  }
}
// --- end parity: cafe ---

export function invoiceFilesOver(fs: InvoiceFileSystem): InvoiceFiles {
  /** A GET keeps the three-argument call it always made; only a POST names its method. */
  const download = (source: FileSource, fileName: string) =>
    source.method === 'POST'
      ? fs.download(source.url, source.headers, fileName, 'POST')
      : fs.download(source.url, source.headers, fileName);
  return {
    async share(source, invoiceNo, kind) {
      const name = invoiceFileName(invoiceNo, kind);
      const uri = await download(source, name);
      await fs.share(uri, name);
    },
    async shareFile(source, fileName, type) {
      const uri = await download(source, fileName);
      await fs.share(uri, fileName, FILE_TYPES[type]);
    },
    async sharePdf(source, fileName) {
      const uri = await download(source, fileName);
      await fs.share(uri, fileName);
    },
    clear: () => fs.clear(),
  };
}
