/**
 * A table's colour on Dine In: the five accent names the server takes (`TABLE_COLORS`) and their
 * words.
 *
 * COLOUR SEAM. The app's theme has no tokens for these accents (teal, indigo and rose have no
 * honest match among today's tokens, and a colour literal outside `src/theme/tokens.ts` fails the
 * lint), so the phone names the colour and does not draw it yet. When the theme gets one token
 * per accent, map them here (`Record<TableColor, ColorToken>`) and draw a dot beside the name in
 * `EditTableSheet`, the Tables list and the Dine In board.
 */
import type { CafeTable, CafeTableInput } from '../../../api/cafeContracts';
import { TABLE_COLORS, type TableColor } from '../../../api/cafeTableContracts';
import { t, type StringId } from '../../../i18n';
import { cleanTableName } from './tableNames';

const LABEL: Record<TableColor, StringId> = {
  navy: 'cafeTbl.colorNavy',
  teal: 'cafeTbl.colorTeal',
  indigo: 'cafeTbl.colorIndigo',
  rose: 'cafeTbl.colorRose',
  amber: 'cafeTbl.colorAmber',
};

export function isTableColor(value: unknown): value is TableColor {
  return typeof value === 'string' && (TABLE_COLORS as readonly string[]).includes(value);
}

/** "Teal"; null for no colour or a colour this app does not know. */
export function colorName(color: string | null | undefined): string | null {
  return isTableColor(color) ? t(LABEL[color]) : null;
}

/** The choices of the colour picker, "No colour" first (its value is the empty string). */
export function colorChoices(): { value: TableColor | 'none'; label: string }[] {
  return [
    { value: 'none', label: t('cafeTbl.noColor') },
    ...TABLE_COLORS.map((c) => ({ value: c, label: t(LABEL[c]) })),
  ];
}

/** What a PATCH sends for the picked colour: the accent, or empty to go back to no colour. */
export function colorInput(picked: TableColor | 'none'): string {
  return picked === 'none' ? '' : picked;
}

/** The fields that differ from the table; null when nothing changed. */
export function tableChanges(
  table: CafeTable,
  name: string,
  color: TableColor | 'none',
): CafeTableInput | null {
  const input: CafeTableInput = {};
  const clean = cleanTableName(name);
  if (clean !== table.name) input.name = clean;
  const before = isTableColor(table.color) ? table.color : 'none';
  if (color !== before) input.color = colorInput(color);
  return Object.keys(input).length > 0 ? input : null;
}
