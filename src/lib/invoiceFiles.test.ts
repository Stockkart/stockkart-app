import { describe, expect, it, vi } from 'vitest';

import { invoiceFileName, invoiceFilesOver, isUnauthorizedDownload } from './invoiceFiles';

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
});
