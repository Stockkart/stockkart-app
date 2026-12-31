/**
 * Report files (wave 4): the file types a report can be shared as, the names the phone gives them
 * and what a failed download means. The server's own names carry no shop and, for MIS, no dates
 * (`vendor-money-mis.xlsx`), so the phone names MIS files itself. GST files keep the server's rule
 * (`GSTR1_RETURN_Dec_2026.xlsx`, `GSTR1_122026.json`, `Gstr1Controller.java`), which a CA knows.
 *
 * A native download only reports the status (`File.downloadFileAsync`), not the server's text, so
 * a screen loads the JSON report first (that call shows refusals word for word) and maps a failed
 * download by status: 503 = another report is being prepared (one export runs at a time,
 * `HeavyKind.EXPORT`), 400 on MIS = more than 10,000 rows.
 *
 * Pure: no Expo or React Native import.
 */

export type FileType = 'pdf' | 'xlsx' | 'json';

export const FILE_TYPES: Record<FileType, { mimeType: string; uti: string; ext: string }> = {
  pdf: { mimeType: 'application/pdf', uti: 'com.adobe.pdf', ext: 'pdf' },
  xlsx: {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    uti: 'org.openxmlformats.spreadsheetml.sheet',
    ext: 'xlsx',
  },
  json: { mimeType: 'application/json', uti: 'public.json', ext: 'json' },
};

/** Letters, digits, `-` and `_` only (the `invoiceFileName` rule). */
function safePart(text: string): string {
  return text
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * `vendor-money-2026-12-01-to-2026-12-31.xlsx`; one day reads `stock-2026-12-31.pdf`.
 */
export function reportFileName(report: string, from: string, to: string, type: FileType): string {
  const days = from === to ? safePart(from) : `${safePart(from)}-to-${safePart(to)}`;
  const name = [safePart(report) || 'report', days].filter(Boolean).join('-');
  return `${name}.${FILE_TYPES[type].ext}`;
}

export type GstFileKind = 'gstr1' | 'gstr1-json' | 'gstr2' | 'gstr3b';

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** The server's GST file names for `period` (`YYYY-MM`). */
export function gstFileName(kind: GstFileKind, period: string): string {
  const year = period.slice(0, 4);
  const month = period.slice(5, 7);
  if (kind === 'gstr1-json') return `GSTR1_${month}${year}.json`;
  const short = MONTH_SHORT[Number(month) - 1] ?? month;
  const name = kind === 'gstr1' ? 'GSTR1' : kind === 'gstr2' ? 'GSTR2' : 'GSTR3B';
  return `${name}_RETURN_${short}_${year}.xlsx`;
}

/** The HTTP status in a native download's error (`… status: 503`), or null. */
export function downloadStatus(error: unknown): number | null {
  const message = error instanceof Error ? error.message : String(error);
  const match = /status:?\s*(\d{3})\b/.exec(message);
  return match ? Number(match[1]) : null;
}

export type DownloadProblem = 'signedOut' | 'busy' | 'tooManyRows' | 'failed';

/** What a failed report download means for the person waiting on it. */
export function downloadProblem(error: unknown): DownloadProblem {
  switch (downloadStatus(error)) {
    case 401:
      return 'signedOut';
    case 503:
      return 'busy';
    case 400:
      return 'tooManyRows';
    default:
      return 'failed';
  }
}
