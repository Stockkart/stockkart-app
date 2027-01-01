/**
 * Guest ordering (QR) settings, pure: the form's draft, the server's checks done before the call
 * (`CafeTableService.saveSettings`), the one-line summary and the words of each choice (the web's
 * `QrSettingsPanel.tsx`). The server stays the judge: its refusal is shown word for word.
 */
import type {
  CafePaymentTiming,
  CafeQrSettings,
  CafeQrSettingsInput,
} from '../../../api/cafeTableContracts';
import { t } from '../../../i18n';
import { dotJoin } from '../../../lib/text';

/** `CafeTableService.UPI_ID`. */
export const UPI_ID = /^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,63}$/;

/** What the form holds: the settings with the UPI id as typed text. */
export interface QrDraft {
  enabled: boolean;
  paymentTiming: CafePaymentTiming;
  multipleCustomersPerTable: boolean;
  showUpi: boolean;
  upiId: string;
  upiQrImageUrl: string | null;
  upiQrPhotoKey: string | null;
}

export function draftOf(saved: CafeQrSettings): QrDraft {
  return {
    enabled: saved.enabled,
    paymentTiming: saved.paymentTiming === 'PAY_FIRST' ? 'PAY_FIRST' : 'PAY_LAST',
    // Missing means allowed, the server's default.
    multipleCustomersPerTable: saved.multipleCustomersPerTable ?? true,
    showUpi: saved.showUpi,
    upiId: saved.upiId ?? '',
    upiQrImageUrl: saved.upiQrImageUrl ?? null,
    upiQrPhotoKey: saved.upiQrPhotoKey ?? null,
  };
}

/** The whole document the PUT replaces. */
export function inputOf(draft: QrDraft): CafeQrSettingsInput {
  return {
    enabled: draft.enabled,
    paymentTiming: draft.paymentTiming,
    showUpi: draft.showUpi,
    upiId: draft.upiId.trim() || null,
    upiQrImageUrl: draft.upiQrImageUrl,
    upiQrPhotoKey: draft.upiQrPhotoKey,
    multipleCustomersPerTable: draft.multipleCustomersPerTable,
  };
}

export function hasScanner(draft: QrDraft): boolean {
  return Boolean(draft.upiQrPhotoKey || draft.upiQrImageUrl);
}

/** There is something to show a guest: a UPI id or a scanner picture. */
export function hasUpi(draft: QrDraft): boolean {
  return draft.upiId.trim() !== '' || hasScanner(draft);
}

export interface QrProblems {
  /** Under the UPI id box. */
  upiId?: string;
  /** Under the "Show my UPI" block: nothing to show. */
  upi?: string;
}

/** The server's two checks a phone can make before the call; empty when the draft can be sent. */
export function settingsProblems(draft: QrDraft): QrProblems {
  const problems: QrProblems = {};
  const id = draft.upiId.trim();
  if (id !== '' && !UPI_ID.test(id)) problems.upiId = t('cafeQr.upiIdWrong');
  else if (draft.showUpi && !hasUpi(draft)) problems.upi = t('cafeQr.upiNeeded');
  return problems;
}

export function sameSettings(a: QrDraft, b: QrDraft): boolean {
  const x = inputOf(a);
  const y = inputOf(b);
  return (Object.keys(x) as (keyof CafeQrSettingsInput)[]).every((k) => x[k] === y[k]);
}

/** "On · Pay last · Many guests a table · UPI shown", or "Off: guests cannot order from their phone". */
export function qrSummary(s: {
  enabled: boolean;
  paymentTiming: CafePaymentTiming;
  multipleCustomersPerTable?: boolean;
  showUpi: boolean;
}): string {
  if (!s.enabled) return t('cafeQr.summaryOff');
  return dotJoin(
    t('cafeQr.on'),
    s.paymentTiming === 'PAY_FIRST' ? t('cafeQr.payFirst') : t('cafeQr.payLast'),
    s.multipleCustomersPerTable ?? true ? t('cafeQr.manyGuests') : t('cafeQr.oneGuest'),
    s.showUpi ? t('cafeQr.upiShown') : t('cafeQr.upiHidden'),
  );
}

/** The one plain line under "When do guests pay?". */
export function timingLine(timing: CafePaymentTiming): string {
  return timing === 'PAY_FIRST' ? t('cafeQr.payFirstLine') : t('cafeQr.payLastLine');
}

/** The one plain line under "More than one guest can order at a table". */
export function guestsLine(many: boolean): string {
  return many ? t('cafeQr.manyGuestsLine') : t('cafeQr.oneGuestLine');
}
