/**
 * The Tables screen's cards and filter chips, from `GET /cafe/tables/board` fields only (web
 * `TableBoard.tsx`, `TableCard.tsx`). No money is computed: "₹… to pay" is the board's `amountDue`.
 *
 * Also the plan rule the web uses for `CAFE_QR_ORDERING` (`platform/access/src/plan-entitlements.ts`):
 * a feature counts as on unless the server enforces plans and the plan lacks it.
 */
import type { CafeBoardSession, CafeBoardTable, ShopEntitlements } from '../../api/cafeContracts';

export const DINE_IN_FEATURE = 'CAFE_QR_ORDERING';

export function featureOn(entitlements: ShopEntitlements | null | undefined, feature: string) {
  if (!entitlements || entitlements.enforcement !== 'ENFORCE') return true;
  return (entitlements.features ?? []).some((f) => f === feature);
}

export type TableFilter = 'all' | 'needs' | 'pay' | 'free';

export function isFree(table: CafeBoardTable): boolean {
  return table.sessions.length === 0;
}

export function sessionNeedsYou(s: CafeBoardSession): boolean {
  return s.waitingCount > 0 || s.stalledCount > 0 || (s.amountToReturn ?? 0) > 0;
}

export function matchesFilter(table: CafeBoardTable, filter: TableFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'free':
      return isFree(table);
    case 'needs':
      return table.sessions.some(sessionNeedsYou);
    case 'pay':
      return table.sessions.some((s) => (s.amountDue ?? 0) > 0);
  }
}

export function filterCounts(tables: readonly CafeBoardTable[]): Record<TableFilter, number> {
  const count = (f: TableFilter) => tables.filter((t) => matchesFilter(t, f)).length;
  return { all: tables.length, needs: count('needs'), pay: count('pay'), free: count('free') };
}

export type CardLine =
  | { kind: 'new'; count: number }
  | { kind: 'notSent'; count: number }
  | { kind: 'toReturn'; amount: number }
  | { kind: 'toPay'; amount: number }
  | { kind: 'paidSeated' }
  | { kind: 'open' };

/** The lines a session shows on its card, most urgent first. */
export function sessionLines(s: CafeBoardSession): CardLine[] {
  const lines: CardLine[] = [];
  if (s.waitingCount > 0) lines.push({ kind: 'new', count: s.waitingCount });
  if (s.stalledCount > 0) lines.push({ kind: 'notSent', count: s.stalledCount });
  if ((s.amountToReturn ?? 0) > 0) lines.push({ kind: 'toReturn', amount: s.amountToReturn ?? 0 });
  if ((s.amountDue ?? 0) > 0) lines.push({ kind: 'toPay', amount: s.amountDue ?? 0 });
  if (s.paidOnly && lines.length === 0) lines.push({ kind: 'paidSeated' });
  if (lines.length === 0) lines.push({ kind: 'open' });
  return lines;
}

/** How often the Tables and Order screens read again while in front (the web's 5 s). */
export const POLL_MS = 5_000;
