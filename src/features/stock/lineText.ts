/**
 * Plain words for what the server sends in codes or capitals on the stock screens: a unit's
 * everyday name ("Pieces" for `PCS`), a field label in sentence case ("Batch number" for "Batch
 * Number"), a short HSN description. Pure apart from `t()`.
 */
import type { PackagingUnit } from '@stockkart/shop-rules';

import { t, type StringId } from '../../i18n';

/** The units a shop uses every day, in the order the unit picker shows them first. */
export const COMMON_UNITS = ['PCS', 'KGS', 'GMS', 'LTR', 'MLT', 'BOX', 'PAC', 'DOZ'] as const;

const UNIT_NAMES: Record<string, StringId> = {
  PCS: 'stockUnit.pcs',
  KGS: 'stockUnit.kgs',
  GMS: 'stockUnit.gms',
  LTR: 'stockUnit.ltr',
  MLT: 'stockUnit.mlt',
  BOX: 'stockUnit.box',
  PAC: 'stockUnit.pac',
  DOZ: 'stockUnit.doz',
  UNT: 'stockUnit.unt',
  NOS: 'stockUnit.nos',
  BTL: 'stockUnit.btl',
  BAG: 'stockUnit.bag',
  CAN: 'stockUnit.can',
  CTN: 'stockUnit.ctn',
  TBS: 'stockUnit.tbs',
  TUB: 'stockUnit.tub',
  MTR: 'stockUnit.mtr',
  PRS: 'stockUnit.prs',
};

/** Words that stay as they are in a sentence-case label. */
const KEEP = /^(?:[A-Z0-9]{2,5}|[A-Z])$/;

/**
 * "Batch Number" → "Batch number", "COMPANY NAME" → "Company name"; a short all-capitals word in
 * a mixed-case label is an abbreviation and stays ("MRP per Strip" → "MRP per strip").
 */
export function sentenceCase(text: string): string {
  const trimmed = text.trim();
  if (trimmed === '') return '';
  const shouting = trimmed === trimmed.toUpperCase();
  const words = trimmed.split(/(\s+)/).map((word) => {
    if (/^\s+$/.test(word)) return word;
    if (!shouting && KEEP.test(word)) return word;
    return word.toLowerCase();
  });
  const joined = words.join('');
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

/** `text` cut at a word end so it is at most `max` characters, with "…" when something was cut. */
export function shortText(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  const cut = trimmed.slice(0, max + 1);
  const end = cut.lastIndexOf(' ');
  return `${cut.slice(0, end > max / 2 ? end : max).replace(/[\s,;:.]+$/, '')}…`;
}

/** The HSN's long government description as one or two lines of normal text. */
export function hsnDescription(description: string | null | undefined): string | undefined {
  if (!description) return undefined;
  return shortText(sentenceCase(description), 90);
}

/** A unit's everyday name: "Pieces" for `PCS`; the server's label in sentence case otherwise. */
export function unitName(uqc: string, units: readonly PackagingUnit[] = []): string {
  const code = uqc.trim().toUpperCase();
  if (code === '') return '';
  const id = UNIT_NAMES[code];
  if (id) return t(id);
  const unit = units.find((u) => u.uqc.toUpperCase() === code);
  return unit?.label ? sentenceCase(unit.label) : code;
}

/** The unit inside a sentence: "24 pieces", "2 kg". */
export function unitWord(uqc: string, units: readonly PackagingUnit[] = []): string {
  return unitName(uqc, units).toLowerCase();
}

/**
 * The unit picker's rows: the everyday units first, then the rest by name. Only the plain name is
 * shown; the server's hints for the web form ("1 × 1 KGS") are not phone words.
 */
export function unitOptions(
  units: readonly PackagingUnit[],
): Array<{ value: string; label: string }> {
  const rank = (uqc: string) => {
    const i = (COMMON_UNITS as readonly string[]).indexOf(uqc.toUpperCase());
    return i < 0 ? COMMON_UNITS.length : i;
  };
  return units
    .map((u) => ({ value: u.uqc, label: unitName(u.uqc, units) }))
    .sort((a, b) => rank(a.value) - rank(b.value) || a.label.localeCompare(b.label));
}
