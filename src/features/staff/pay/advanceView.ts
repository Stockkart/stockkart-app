/**
 * Advances: which ones a chip shows, which may be cancelled, and how a statement row reads.
 * An advance can be cancelled only while it is active and nothing of it was taken back in a
 * finalised salary month; the server refuses otherwise (`AdvanceService.cancel`,
 * `HR_ADVANCE_HAS_RECOVERIES`), so the phone does not offer it. Amounts and the balance after
 * each row are the server's. Pure.
 */
import type { Advance } from '../../../api/contracts';
import type { AdvanceStatementRow } from '../../../api/staffPayCalls';
import { t } from '../../../i18n';
import { periodLabel } from '../payroll';

export type AdvanceFilter = 'ALL' | 'OWED' | 'REPAID' | 'CANCELLED';

export function advanceState(a: Advance): Exclude<AdvanceFilter, 'ALL'> {
  if (a.status === 'CANCELLED') return 'CANCELLED';
  return a.outstanding > 0 ? 'OWED' : 'REPAID';
}

export function advanceMatches(a: Advance, filter: AdvanceFilter): boolean {
  return filter === 'ALL' || advanceState(a) === filter;
}

/** Advances per chip (how many, not how much). */
export function advanceCounts(items: readonly Advance[]): Record<AdvanceFilter, number> {
  const counts: Record<AdvanceFilter, number> = {
    ALL: items.length,
    OWED: 0,
    REPAID: 0,
    CANCELLED: 0,
  };
  for (const a of items) counts[advanceState(a)] += 1;
  return counts;
}

export function canCancelAdvance(a: Advance): boolean {
  return a.status === 'ACTIVE' && a.recovered <= 0;
}

/** "Advance given" / "Advance given, then cancelled" / "Taken from Nov 2026 salary". */
export function statementLabel(row: AdvanceStatementRow): string {
  if (row.kind === 'RECOVERED')
    return row.period
      ? t('staffStatement.takenFrom', { month: periodLabel(row.period) })
      : t('staffStatement.taken');
  return row.cancelled ? t('staffStatement.givenCancelled') : t('staffStatement.given');
}

/** A statement row's key: the server's rows have no id. */
export function statementKey(row: AdvanceStatementRow, index: number): string {
  return `${row.advanceId ?? ''}-${row.kind}-${row.period ?? ''}-${index}`;
}
