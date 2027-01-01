/**
 * What the Staff parity call files (`staff*Calls.ts`) need from the client they are spread into:
 * the client's own `call()` (Bearer + `X-Shop-Id`, a 401 ends the session) and a signed download.
 */
import type { HttpMethod } from './transport';

export interface StaffIo {
  call<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<T>;
  /** `{url, headers}` of a binary GET (a PDF, an Excel file), signed like every other call. */
  download(path: string, accept: string): { url: string; headers: Record<string, string> };
}

/** A file to download: its address and the headers the download must send. */
export interface StaffFile {
  url: string;
  headers: Record<string, string>;
}
