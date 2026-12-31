/**
 * "Share invoice / credit note / debit note / estimate": downloads the PDF in the layout the phone
 * asks for (the shop's A4 or 3-inch default; never dot-matrix, `phonePrinterType`) and opens the
 * share sheet. The shop's invoice settings are read once, at the first share. One share at a time;
 * a download refused with 401 ends the session like any other call.
 */
import { useRef, useState } from 'react';

import type { PrinterType } from '../../api/contracts';
import type { PdfSource } from '../../api/shopClient';
import { useServices } from '../../app/services';
import { isUnauthorizedDownload, type PdfKind } from '../../lib/invoiceFiles';
import { phonePrinterType } from './salesView';

export function useSharePdf() {
  const { client, invoices, session } = useServices();
  const [sharing, setSharing] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const printer = useRef<PrinterType | null>(null);
  const busy = useRef(false);

  async function share(source: (printer: PrinterType) => PdfSource, number: string, kind: PdfKind) {
    if (busy.current) return;
    busy.current = true;
    setSharing(true);
    setFailure(null);
    try {
      if (!printer.current) {
        const settings = await client.invoiceSettings().catch(() => null);
        printer.current = phonePrinterType(settings);
      }
      await invoices.share(source(printer.current), number, kind);
    } catch (error) {
      if (isUnauthorizedDownload(error)) session.sessionEnded();
      else setFailure(error);
    } finally {
      busy.current = false;
      setSharing(false);
    }
  }

  return { share, sharing, failure };
}
