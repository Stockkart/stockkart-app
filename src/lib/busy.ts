/**
 * "Busy, try again" (wave 4): inventory-api limits heavy requests (analytics, report files) and
 * answers 503 with `Retry-After` when every slot is taken (`HeavyKind`, `GlobalExceptionHandler`).
 * That is the server asking for a short wait, not a fault, so a screen says so calmly and offers
 * Try again once the wait is over.
 *
 * Pure: no Expo or React Native import.
 */
import { isNotReachable } from '../api/transport';

/** The analytics wait (`HeavyKind.ANALYTICS`) when a busy answer names none. */
export const DEFAULT_BUSY_SECONDS = 10;

/** Seconds to wait when `error` is the server's busy answer (503); null for any other error. */
export function busyWait(error: unknown): number | null {
  if (!isNotReachable(error) || error.status !== 503) return null;
  return error.retryAfterSeconds ?? DEFAULT_BUSY_SECONDS;
}
