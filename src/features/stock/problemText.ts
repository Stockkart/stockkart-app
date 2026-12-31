/** The sentence for each shop-rules problem code and stock-entry problem. */
import type { SchemaField, StockItemProblem, StockItemProblemCode } from '@stockkart/shop-rules';

import { t, type StringId } from '../../i18n';
import { sentenceCase } from './lineText';
import type { DraftProblem } from './stockDraft';

const ITEM: Record<StockItemProblemCode, StringId> = {
  'item.nameRequired': 'stockProblem.name',
  'item.countPositive': 'stockProblem.count',
  'item.countWhole': 'stockProblem.countWhole',
  'item.costPositive': 'stockProblem.cost',
  'item.sellingPositive': 'stockProblem.selling',
  'item.ptrPositive': 'stockProblem.ptr',
  'item.mrpPositive': 'stockProblem.mrp',
  'item.priceNegative': 'stockProblem.negative',
  'item.gstRequired': 'stockProblem.gst',
  'item.gstRange': 'stockProblem.gstRange',
  'item.basicNoGst': 'stockProblem.basicNoGst',
  'item.hsnRequired': 'stockProblem.hsn',
  'item.hsnShape': 'stockProblem.hsnShape',
  'item.fieldRequired': 'stockProblem.required',
  'item.fieldTooLong': 'stockProblem.tooLong',
  'item.fieldPattern': 'stockProblem.pattern',
  'item.fieldMin': 'stockProblem.min',
  'item.fieldMax': 'stockProblem.max',
  'item.datePast': 'stockProblem.datePast',
  'packaging.unitMissing': 'stockProblem.unit',
  'packaging.selfPack': 'stockProblem.selfPack',
  'packaging.needsPack': 'stockProblem.needsPack',
  'packaging.noPack': 'stockProblem.noPack',
};

/**
 * The sentence for one problem. A required shop field says what to enter ("Enter the company
 * name.", "Choose the expiry date.") when its schema field is given.
 */
export function itemProblemText(
  problem: StockItemProblem,
  fields: readonly SchemaField[] = [],
): string {
  if (problem.code === 'item.fieldRequired') {
    const field = fields.find((f) => (f.apiKey || f.key) === problem.field);
    if (field?.label) {
      const name = lowerFirst(sentenceCase(field.label));
      const picked = field.type === 'date' || field.type === 'enum' || field.type === 'boolean';
      return t(picked ? 'stockProblem.requiredPick' : 'stockProblem.requiredNamed', { name });
    }
  }
  return t(ITEM[problem.code]);
}

/** "Company name" → "company name"; an abbreviation first ("MRP per strip") stays. */
function lowerFirst(text: string): string {
  const first = text.split(' ')[0] ?? '';
  if (first.length > 1 && first === first.toUpperCase()) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** The first problem for each field, as text: `{ costPrice: 'Enter the cost price.' }`. */
export function fieldErrors(
  problems: readonly StockItemProblem[],
  fields: readonly SchemaField[] = [],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of problems) if (!(p.field in out)) out[p.field] = itemProblemText(p, fields);
  return out;
}

export function draftProblemText(problem: DraftProblem): string {
  switch (problem.code) {
    case 'draft.vendorRequired':
      return t('stockProblem.vendor');
    case 'draft.noLines':
      return t('stockProblem.noLines');
    case 'draft.dateWindow':
      return t('stockProblem.dateWindow');
    case 'draft.headerWithoutInvoice':
      return t('stockProblem.headerWithoutInvoice');
    case 'draft.chargeNegative':
      return t('stockProblem.chargeNegative');
    case 'draft.previewMissing':
      return t('stockProblem.preview');
    case 'draft.confirmConflict':
      return t('stockProblem.confirmConflict');
    case 'payment.partAmount':
      return t('stockProblem.partAmount');
    case 'payment.partTooMuch':
      return t('stockProblem.partTooMuch');
    case 'draft.lineProblems':
      return t('stockProblem.lines', { count: problem.lines.length });
  }
}
