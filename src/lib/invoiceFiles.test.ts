import { describe, expect, it, vi } from 'vitest';

import { NotAuthenticated, NotReachable, ServerRefusal } from '../api/transport';
import {
  invoiceFileName,
  invoiceFilesOver,
  isMissingDownload,
  isUnauthorizedDownload,
  postDownloadBytes,
} from './invoiceFiles';

describe('invoiceFiles', () => {
  it('names the file after the invoice number, safely', () => {
    expect(invoiceFileName('INV-00040')).toBe('Invoice-INV-00040.pdf');
    expect(invoiceFileName(' A/B 12 ')).toBe('Invoice-A-B-12.pdf');
    expect(invoiceFileName('')).toBe('Invoice-bill.pdf');
    expect(invoiceFileName('CN-12', 'CreditNote')).toBe('CreditNote-CN-12.pdf');
  });

  it('downloads with the given headers, then shares that file', async () => {
    const fs = {
      download: vi.fn(async () => 'file:///cache/invoices/Invoice-INV-1.pdf'),
      share: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    };
    await invoiceFilesOver(fs).share(
      { url: 'https://x/pdf', headers: { Authorization: 'Bearer t' } },
      'INV-1',
    );
    expect(fs.download).toHaveBeenCalledWith(
      'https://x/pdf',
      { Authorization: 'Bearer t' },
      'Invoice-INV-1.pdf',
    );
    expect(fs.share).toHaveBeenCalledWith(
      'file:///cache/invoices/Invoice-INV-1.pdf',
      'Invoice-INV-1.pdf',
    );
  });

  it('does not share when the download fails', async () => {
    const fs = {
      download: vi.fn(async () => {
        throw new Error('Unable to download file: response has status 401');
      }),
      share: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    };
    const error = await invoiceFilesOver(fs)
      .share({ url: 'u', headers: {} }, 'x')
      .catch((e) => e);
    expect(isUnauthorizedDownload(error)).toBe(true);
    expect(fs.share).not.toHaveBeenCalled();
    expect(isUnauthorizedDownload(new Error('status 500'))).toBe(false);
  });

  // --- wave 4: report files ---
  it('shares a report file with its own type', async () => {
    const fs = {
      download: vi.fn(async () => 'file:///cache/invoices/stock-2026-12-31.xlsx'),
      share: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    };
    await invoiceFilesOver(fs).shareFile(
      { url: 'https://x/mis/stock/excel', headers: {} },
      'stock-2026-12-31.xlsx',
      'xlsx',
    );
    expect(fs.download).toHaveBeenCalledWith(
      'https://x/mis/stock/excel',
      {},
      'stock-2026-12-31.xlsx',
    );
    expect(fs.share).toHaveBeenCalledWith(
      'file:///cache/invoices/stock-2026-12-31.xlsx',
      'stock-2026-12-31.xlsx',
      expect.objectContaining({ uti: 'org.openxmlformats.spreadsheetml.sheet' }),
    );
  });

  // wave 5: payslips
  it('shares any PDF under the name it is given (a payslip)', async () => {
    const fs = {
      download: vi.fn(async () => 'file:///cache/invoices/payslip-EMP-1-2026-11.pdf'),
      share: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    };
    await invoiceFilesOver(fs).sharePdf({ url: 'u', headers: {} }, 'payslip-EMP-1-2026-11.pdf');
    expect(fs.download).toHaveBeenCalledWith('u', {}, 'payslip-EMP-1-2026-11.pdf');
    expect(fs.share).toHaveBeenCalledWith(
      'file:///cache/invoices/payslip-EMP-1-2026-11.pdf',
      'payslip-EMP-1-2026-11.pdf',
    );
  });
  // --- parity: cafe: a file the server answers to a POST ---
  it('a POST source is downloaded with POST; a GET keeps its three arguments', async () => {
    const fs = {
      download: vi.fn(async () => 'file:///cache/invoices/Order-12.pdf'),
      share: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    };
    const files = invoiceFilesOver(fs);
    await files.sharePdf(
      { url: 'https://x/print', headers: { 'Idempotency-Key': 'k' }, method: 'POST' },
      'Order-12.pdf',
    );
    expect(fs.download).toHaveBeenLastCalledWith(
      'https://x/print',
      { 'Idempotency-Key': 'k' },
      'Order-12.pdf',
      'POST',
    );
    await files.share({ url: 'https://x/reprint', headers: {}, method: 'POST' }, '14', 'KOT');
    expect(fs.download).toHaveBeenLastCalledWith('https://x/reprint', {}, 'KOT-14.pdf', 'POST');
    await files.sharePdf({ url: 'https://x/pdf', headers: {} }, 'a.pdf');
    expect(fs.download).toHaveBeenLastCalledWith('https://x/pdf', {}, 'a.pdf');
  });

  it('postDownloadBytes posts with the headers and answers the bytes', async () => {
    const fetchImpl = vi.fn(
      async (_url: string, _init: RequestInit) => new Response(new Uint8Array([37, 80, 68, 70])),
    );
    const bytes = await postDownloadBytes(fetchImpl, 'https://x/print', {
      Authorization: 'Bearer t',
    });
    expect(Array.from(bytes)).toEqual([37, 80, 68, 70]);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('https://x/print');
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      headers: { Authorization: 'Bearer t' },
    });
  });

  it('postDownloadBytes turns a failure into the client’s errors', async () => {
    const answer = (status: number, body: unknown) => async () =>
      new Response(JSON.stringify(body), { status });
    const refused = await postDownloadBytes(
      answer(400, { success: false, message: 'There is no kitchen ticket for this order' }),
      'u',
      {},
    ).catch((e) => e);
    expect(refused).toBeInstanceOf(ServerRefusal);
    expect(refused.message).toBe('There is no kitchen ticket for this order');
    expect(isMissingDownload(refused)).toBe(false);

    const missing = await postDownloadBytes(
      answer(404, { status: 404, error: 'Not Found', path: '/x' }),
      'u',
      {},
    ).catch((e) => e);
    expect(isMissingDownload(missing)).toBe(true);
    expect(isUnauthorizedDownload(missing)).toBe(false);

    const signedOut = await postDownloadBytes(
      answer(401, { success: false, message: 'Session expired' }),
      'u',
      {},
    ).catch((e) => e);
    expect(signedOut).toBeInstanceOf(NotAuthenticated);
    expect(isUnauthorizedDownload(signedOut)).toBe(true);

    const down = await postDownloadBytes(answer(503, {}), 'u', {}).catch((e) => e);
    expect(down).toBeInstanceOf(NotReachable);
    const offline = await postDownloadBytes(
      async () => {
        throw new TypeError('Network request failed');
      },
      'u',
      {},
    ).catch((e) => e);
    expect(offline).toBeInstanceOf(NotReachable);
    expect(offline.reason).toBe('CONNECTION');
  });

  it('the native GET’s "status 404" is a missing download too', () => {
    expect(isMissingDownload(new Error('Unable to download file: response has status 404'))).toBe(
      true,
    );
    expect(isMissingDownload(new Error('response has status 500'))).toBe(false);
  });
  // --- end parity: cafe ---
});
