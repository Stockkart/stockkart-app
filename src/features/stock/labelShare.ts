/**
 * The barcode list shared after a stock save or from Barcodes: one line per label with the
 * product, its price and the code, as the server's label data gives them (`POST /barcodes/labels`).
 * The server has no label file (the web draws labels in the browser from the shop's layout), so
 * the phone shares the list as text; printing labels in the shop's layout stays on the computer.
 * Pure.
 */
import type { BarcodeLabel } from '../../api/setupContracts';
import { t } from '../../i18n';
import { rupees } from '../../lib/money';

/** The codes worth a label: non-empty, each once, in the order given. */
export function labelCodes(codes: ReadonlyArray<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const code of codes) {
    const clean = (code ?? '').trim();
    if (clean === '' || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

/** The text put on the share sheet; a code the server knows no product for is listed alone. */
export function labelListText(
  shopName: string,
  codes: readonly string[],
  labels: readonly BarcodeLabel[],
): string {
  const byCode = new Map(labels.map((l) => [l.code, l]));
  const rows = codes.map((code) => {
    const label = byCode.get(code);
    const name = label?.name?.trim();
    if (!name) return code;
    const price =
      typeof label?.price === 'number' && label.price > 0 ? ` · ${rupees(label.price)}` : '';
    return `${name}${price}\n${code}`;
  });
  return [t('labels.shareTitle', { shop: shopName }), ...rows].join('\n\n');
}
