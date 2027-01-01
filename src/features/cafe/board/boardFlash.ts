/**
 * The short message the board shows after something was done on another screen ("T2 paid ₹ 360 ·
 * Cash", "T5 sent to kitchen"): the web shows a toast over the board; the phone has no toast, so
 * the screen that did it leaves the message here and the board shows it when it comes to front.
 */
export interface Flash {
  tone: 'success' | 'info' | 'warning' | 'danger';
  text: string;
  line?: string;
  /** The paid bill, when its paper can still be shared from the message. */
  share?: { purchaseId: string; kotIds: string[]; bill: boolean };
}

let pending: Flash | null = null;

export function leaveFlash(flash: Flash): void {
  pending = flash;
}

export function takeFlash(): Flash | null {
  const flash = pending;
  pending = null;
  return flash;
}
