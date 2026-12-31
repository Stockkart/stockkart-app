/**
 * The server's totals for the stock entry (`POST /vendor-purchase-invoices/preview-totals`), asked
 * again 500 ms after the last change that matters. The previous answer stays on screen while a new
 * one loads, like the web. Nothing is saved by a preview.
 */
import { useEffect, useRef, useState } from 'react';

import type { PurchasePreview, PurchasePreviewRequest } from '../../api/contracts';
import { useServices } from '../../app/services';

export const PREVIEW_DELAY_MS = 500;

export interface PreviewState {
  preview: PurchasePreview | null;
  loading: boolean;
  error: unknown;
}

export function usePreview(request: PurchasePreviewRequest | null): PreviewState {
  const { client } = useServices();
  const [state, setState] = useState<PreviewState>({ preview: null, loading: false, error: null });
  const key = request ? JSON.stringify(request) : '';
  const run = useRef(0);

  useEffect(() => {
    const id = ++run.current;
    if (!request) {
      setState({ preview: null, loading: false, error: null });
      return;
    }
    setState((s) => ({ ...s, loading: true }));
    const timer = setTimeout(() => {
      client.previewPurchase(request).then(
        (preview) => {
          if (id === run.current) setState({ preview, loading: false, error: null });
        },
        (error: unknown) => {
          if (id === run.current) setState({ preview: null, loading: false, error });
        },
      );
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
    // `key` stands for the request's content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, client]);

  return state;
}
