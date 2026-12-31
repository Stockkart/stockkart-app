/**
 * `t(id, params)`: the only way a text reaches a screen. Looks the id up in
 * `strings.en.ts`, fills `{placeholders}` from `params`, and, under the pseudo-locale build,
 * brackets and pads the result (`pseudo.ts`).
 *
 * Plurals: a text with two forms is written `one form || other form`
 * (`'{count} bill || {count} bills'`). `t()` picks the first form when the count is exactly 1 and
 * the second otherwise. The count is `params.count`; a text without `{count}` is counted by its
 * first placeholder that has a number (`'{days} day || {days} days'`). `tn(id, count, params)` is
 * the same with the count as an argument. `strings.test.ts` checks that both forms of every plural
 * text use the same placeholders.
 *
 * The id is typed, so a misspelt id fails `typecheck`; `strings.test.ts` also scans the source for
 * every `t('…')` call. A placeholder with no value in `params` is left as written (`{name}`) rather
 * than throwing: a missing word must never crash a screen.
 */
import { isPseudoLocale, pseudo } from './pseudo';
import { STRINGS_EN, type StringId } from './strings.en';

export type TParams = Readonly<Record<string, string | number>>;

/** `{name}` placeholders; the name is letters only, matching the ids in `strings.en.ts`. */
const PLACEHOLDER = /\{([A-Za-z]+)\}/g;

/** Fills `{name}` placeholders in `template` from `params`; unknown ones are left as they are. */
export function interpolate(template: string, params?: TParams): string {
  if (!params) {
    return template;
  }
  return template.replace(PLACEHOLDER, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole,
  );
}

/** What separates the two forms of a plural text: `one || other`. */
export const PLURAL_SEPARATOR = ' || ';

/** The two forms of a plural text, or null when the text has one form only. */
export function pluralForms(template: string): { one: string; other: string } | null {
  const at = template.indexOf(PLURAL_SEPARATOR);
  if (at < 0) return null;
  return { one: template.slice(0, at), other: template.slice(at + PLURAL_SEPARATOR.length) };
}

/** A count as a number: a number as it is, a text like "1" or "1,240" parsed; null otherwise. */
function asCount(value: string | number | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !/^-?[\d,]+(\.\d+)?$/.test(value.trim())) return null;
  const n = Number(value.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

/**
 * The form of `template` for its count: `one` when the count is exactly 1, `other` for anything
 * else (0, 2, 1.5, or no count at all). A text with one form is returned as it is.
 */
export function pickPlural(template: string, params?: TParams): string {
  const forms = pluralForms(template);
  if (!forms) return template;
  let n = asCount(params?.count);
  if (n === null && params) {
    for (const name of placeholdersOf(forms.one)) {
      n = asCount(params[name]);
      if (n !== null) break;
    }
  }
  return n === 1 ? forms.one : forms.other;
}

/** The English text for `id` with `params` filled in; pseudo-localised when the build asks for it. */
export function t(id: StringId, params?: TParams): string {
  const text = interpolate(pickPlural(STRINGS_EN[id], params), params);
  return isPseudoLocale() ? pseudo(text) : text;
}

/**
 * `t()` for a counted text: `tn('history.lines', 3)` → "3 products", `tn('history.lines', 1)` →
 * "1 product". The count fills `{count}`; pass `params` for the other placeholders, or to show the
 * count formatted (`{ count: count(n) }`).
 */
export function tn(id: StringId, count: number, params?: TParams): string {
  const template = pickPlural(STRINGS_EN[id], { count });
  const text = interpolate(template, { count, ...params });
  return isPseudoLocale() ? pseudo(text) : text;
}

/** The placeholder names a template declares, in order, without duplicates. */
export function placeholdersOf(template: string): string[] {
  const names: string[] = [];
  for (const match of template.matchAll(PLACEHOLDER)) {
    if (!names.includes(match[1])) {
      names.push(match[1]);
    }
  }
  return names;
}
