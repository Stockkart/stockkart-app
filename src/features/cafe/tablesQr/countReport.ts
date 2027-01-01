/**
 * The report between two counts, pure (the web's `CafeStockReportPanel.tsx`): which two counts it
 * starts on, each ingredient's line in plain words, and the text to share. Every number is the
 * server's; nothing is added up here (the web shows no totals either: the units differ).
 */
import type { CafeStockCount } from '../../../api/cafeContracts';
import type { CafeStockReport, CafeStockReportLine } from '../../../api/cafeTableContracts';
import { t } from '../../../i18n';
import { dateTimeText } from '../../../lib/dateText';
import { count as countText } from '../../../lib/money';
import { nb } from '../../../lib/text';
import { gapText, unitLabel } from '../cafeForms';

/** The two latest counts (the list is newest first): from the one before, to the latest. */
export function defaultPair(
  counts: readonly CafeStockCount[],
): { from: string; to: string } | null {
  const [latest, before] = counts;
  return latest && before ? { from: before.id, to: latest.id } : null;
}

/** "24 Dec 2026, 3:30 pm". */
export function countLabel(count: Pick<CafeStockCount, 'countedAt'>): string {
  return count.countedAt ? dateTimeText(count.countedAt, { year: true }) : t('cafeReport.noDate');
}

export interface ReportRow {
  id: string;
  name: string;
  received: string;
  used: string;
  thrownAway: string;
  /** "Loss 300 g", "Found extra 50 g" or "No gap". */
  gap: string;
  gapTone: 'danger' | 'success' | 'default';
  /** "Counted 4,200 ml, then 3,900 ml"; null when either count skipped the ingredient. */
  counted: string | null;
}

export function reportRow(line: CafeStockReportLine): ReportRow {
  const unit = unitLabel(line.baseUnit);
  const amount = (n: number) => nb(`${countText(n)} ${unit}`);
  return {
    id: line.productId,
    name: line.name?.trim() || t('common.unnamed'),
    received: amount(line.received),
    used: amount(line.recipeEstimate),
    thrownAway: amount(line.thrownAway),
    gap: gapText(line.loss, unit),
    gapTone: line.loss > 0 ? 'danger' : line.loss < 0 ? 'success' : 'default',
    counted:
      line.openingCounted != null && line.closingCounted != null
        ? t('cafeReport.counted', {
            from: amount(line.openingCounted),
            to: amount(line.closingCounted),
          })
        : null,
  };
}

/** The report as plain text for the share sheet. */
export function reportShareText(
  shopName: string,
  fromLabel: string,
  toLabel: string,
  report: CafeStockReport,
): string {
  const out = [
    t('cafeReport.shareTitle', { shop: shopName }),
    t('cafeReport.shareRange', { from: fromLabel, to: toLabel }),
  ];
  for (const line of report.lines) {
    const row = reportRow(line);
    out.push(
      '',
      row.name,
      t('cafeReport.shareLine', {
        received: row.received,
        used: row.used,
        thrownAway: row.thrownAway,
      }),
      row.gap,
    );
  }
  return out.join('\n').replace(/\u00a0/g, ' ');
}
