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
  /** The line keys the answered request carried (`previewLineKeys` when it was asked). */
  lineKeys: readonly string[];
}

const NO_KEYS: readonly string[] = [];
const IDLE: PreviewState = { preview: null, loading: false, error: null, lineKeys: NO_KEYS };

/**
 * `lineKeys` names the lines in `request.items`, in order; the answer carries the keys of the
 * request it belongs to, so a per-line amount is matched to the right line even while a newer
 * request is on its way.
 */
export function usePreview(
  request: PurchasePreviewRequest | null,
  lineKeys: readonly string[] = NO_KEYS,
): PreviewState {
  const { client } = useServices();
  const [state, setState] = useState<PreviewState>(IDLE);
  const keysRef = useRef(lineKeys);
  keysRef.current = lineKeys;
  const key = request ? `${JSON.stringify(request)}|${lineKeys.join(',')}` : '';
  const run = useRef(0);

  useEffect(() => {
    const id = ++run.current;
    if (!request) {
      setState(IDLE);
      return;
    }
    setState((s) => ({ ...s, loading: true }));
    const keys = keysRef.current;
    const timer = setTimeout(() => {
      client.previewPurchase(request).then(
        (preview) => {
          if (id === run.current)
            setState({ preview, loading: false, error: null, lineKeys: keys });
        },
        (error: unknown) => {
          if (id === run.current)
            setState({ preview: null, loading: false, error, lineKeys: NO_KEYS });
        },
      );
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
    // `key` stands for the request's content and the lines it carries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, client]);

  return state;
}
