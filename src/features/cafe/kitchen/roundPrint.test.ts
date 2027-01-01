import { describe, expect, it, vi } from 'vitest';

import { ServerRefusal } from '../../../api/transport';
import type { Services } from '../../../app/services';
import { roundFileName, shareRound } from './roundPrint';

function services(over: { sharePdf?: () => Promise<void> } = {}) {
  const client = {
    roundPrintPdf: vi.fn((id: string, kotIds: readonly string[], bill: boolean) => ({
      url: `https://api.test/cafe/purchases/${id}/print?${kotIds.join(',')}&bill=${bill}`,
      headers: {},
      method: 'POST' as const,
    })),
    billKots: vi.fn(async () => [
      { kotId: 'k1', purchaseId: 'p1', kotNo: 14, department: 'KITCHEN', kind: 'ISSUE', lines: [] },
    ]),
    kotPdf: vi.fn((id: string) => ({
      url: `https://api.test/cafe/kots/${id}/document`,
      headers: {},
    })),
    invoiceSettings: vi.fn(async () => ({ defaultPrinterType: 'NORMAL' })),
    invoicePdf: vi.fn((id: string, printer?: string) => ({
      url: `https://api.test/invoices/${id}/pdf?printerType=${printer}`,
      headers: {},
    })),
  };
  const invoices = {
    share: vi.fn(async () => undefined),
    shareFile: vi.fn(async () => undefined),
    sharePdf: vi.fn(over.sharePdf ?? (async () => undefined)),
    clear: vi.fn(async () => undefined),
  };
  return {
    client,
    invoices,
    services: { client, invoices } as unknown as Pick<Services, 'client' | 'invoices'>,
  };
}

describe('paper for a round', () => {
  it('is ONE PDF from the round print call', async () => {
    const s = services();
    await shareRound(s.services, 'purchase123456', ['k1', 'k2'], true, { name: 'INV-12' });
    expect(s.client.roundPrintPdf).toHaveBeenCalledWith('purchase123456', ['k1', 'k2'], true);
    expect(s.invoices.sharePdf).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'POST' }),
      'Invoice-INV-12.pdf',
    );
    expect(s.invoices.share).not.toHaveBeenCalled();
  });

  it('names the file after the bill id when it has no better name', () => {
    expect(roundFileName('purchase123456', true)).toBe('Invoice-123456.pdf');
    expect(roundFileName('purchase123456', false, 'T5')).toBe('KOT-T5.pdf');
  });

  it('does nothing with no ticket and no bill', async () => {
    const s = services();
    await shareRound(s.services, 'p1', [], false);
    expect(s.invoices.sharePdf).not.toHaveBeenCalled();
  });

  it('a server without the call (404): each ticket, then the bill, as their own files', async () => {
    const s = services({
      sharePdf: async () => {
        throw new ServerRefusal(404, 'Not Found');
      },
    });
    await shareRound(s.services, 'p1', ['k1', 'k9'], true, { name: 'INV-12' });
    expect(s.invoices.share.mock.calls).toEqual([
      [{ url: 'https://api.test/cafe/kots/k1/document', headers: {} }, '14-KITCHEN', 'KOT'],
      [{ url: 'https://api.test/cafe/kots/k9/document', headers: {} }, 'k9', 'KOT'],
      [
        { url: 'https://api.test/invoices/p1/pdf?printerType=NORMAL', headers: {} },
        'INV-12',
        'Invoice',
      ],
    ]);
  });

  it('any other failure is the caller’s to show: nothing is shared twice', async () => {
    const refusal = new ServerRefusal(400, 'A kitchen ticket is not on this bill');
    const s = services({
      sharePdf: async () => {
        throw refusal;
      },
    });
    await expect(shareRound(s.services, 'p1', ['k1'], false)).rejects.toBe(refusal);
    expect(s.invoices.share).not.toHaveBeenCalled();
  });
});
