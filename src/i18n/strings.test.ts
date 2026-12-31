import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  isPseudoLocale,
  pseudo,
  PSEUDO_CLOSE,
  PSEUDO_OPEN,
  PSEUDO_PAD_CHAR,
  PSEUDO_PAD_RATIO,
} from './pseudo';
import { STRING_IDS, STRINGS_EN } from './strings.en';
import { interpolate, pickPlural, placeholdersOf, pluralForms, t, tn } from './t';

const SRC = fileURLToPath(new URL('..', import.meta.url));

/** Every `.ts` / `.tsx` under `src/` except tests, this folder and `.d.ts` files. */
function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      sourceFiles(path, out);
    } else if (
      /\.tsx?$/.test(name) &&
      !/\.(test|spec)\.tsx?$/.test(name) &&
      !name.endsWith('.d.ts') &&
      !relative(SRC, path).startsWith('i18n')
    ) {
      out.push(path);
    }
  }
  return out;
}

/** `t('some.id'` and `t("some.id"` calls, with the file they are in. */
function usedIds(): Array<{ file: string; id: string }> {
  const found: Array<{ file: string; id: string }> = [];
  for (const file of sourceFiles(SRC)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\btn?\(\s*(['"])([^'"\n]+)\1/g)) {
      found.push({ file: relative(SRC, file), id: match[2] });
    }
  }
  return found;
}

describe('strings.en', () => {
  it('has at least one id and every value is a non-empty, trimmed string', () => {
    expect(STRING_IDS.length).toBeGreaterThan(0);
    for (const id of STRING_IDS) {
      const value = STRINGS_EN[id];
      expect(typeof value, id).toBe('string');
      expect(value.length, id).toBeGreaterThan(0);
      expect(value, id).toBe(value.trim());
    }
  });

  it('ids are `group.element` in camelCase', () => {
    for (const id of STRING_IDS) {
      expect(id).toMatch(/^[a-z][A-Za-z]*\.[a-z][A-Za-z0-9]*$/);
    }
  });

  it('placeholders are `{letters}` and no brace is left unmatched', () => {
    for (const id of STRING_IDS) {
      const value = STRINGS_EN[id];
      const stripped = value.replace(/\{[A-Za-z]+\}/g, '');
      expect(stripped, id).not.toMatch(/[{}]/);
    }
  });

  it('every id used by t() in the source exists', () => {
    const used = usedIds();
    const missing = used.filter(({ id }) => !(id in STRINGS_EN));
    expect(missing).toEqual([]);
  });

  it('carries the texts screens and tests rely on word for word', () => {
    expect(t('common.notReachable')).toBe(
      "Can't reach StockKart. Check the internet and try again.",
    );
    expect(t('signIn.expired')).toBe('Please sign in again.');
  });
});

describe('t()', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fills placeholders from params', () => {
    expect(t('sell.pay', { amount: '₹\u00a0120.00' })).toBe('Pay ₹\u00a0120.00');
    expect(t('home.lowStockLine', { left: 3, threshold: 10 })).toBe('3 left · alert at 10');
    expect(t('pay.confirmCredit', { amount: '₹\u00a050.00', name: 'Ramesh' })).toBe(
      "Put ₹\u00a050.00 on Ramesh's credit",
    );
  });

  it('leaves a placeholder without a value as written and never throws', () => {
    expect(t('payment.owes')).toBe('{name} owes you {amount}.');
    expect(interpolate('{a} and {b}', { a: 1 })).toBe('1 and {b}');
    expect(interpolate('plain')).toBe('plain');
  });

  it('lists the placeholders of a template once each, in order', () => {
    expect(placeholdersOf('Checked in {in} · out {out} · {in}')).toEqual(['in', 'out']);
    expect(placeholdersOf('none')).toEqual([]);
  });

  it('is plain English when the pseudo-locale flag is not set', () => {
    vi.stubEnv('EXPO_PUBLIC_PSEUDO_LOCALE', '');
    expect(isPseudoLocale()).toBe(false);
    expect(t('done.newBill')).toBe('New bill');
  });

  it('brackets and pads every string when EXPO_PUBLIC_PSEUDO_LOCALE=1', () => {
    vi.stubEnv('EXPO_PUBLIC_PSEUDO_LOCALE', '1');
    expect(isPseudoLocale()).toBe(true);
    const out = t('payment.owes', { name: 'Ramesh', amount: '₹\u00a050.00' });
    expect(out.startsWith(PSEUDO_OPEN)).toBe(true);
    expect(out.endsWith(PSEUDO_CLOSE)).toBe(true);
    expect(out).toContain('Ramesh owes you ₹\u00a050.00.');
    expect(out.length).toBeGreaterThanOrEqual(
      Math.ceil('Ramesh owes you ₹\u00a050.00.'.length * (1 + PSEUDO_PAD_RATIO)) + 2,
    );
  });
});

describe('plurals', () => {
  it('every plural text has two non-empty forms with the same placeholders', () => {
    for (const id of STRING_IDS) {
      const forms = pluralForms(STRINGS_EN[id]);
      if (!forms) {
        expect(STRINGS_EN[id], id).not.toContain('||');
        continue;
      }
      expect(forms.one.trim().length, id).toBeGreaterThan(0);
      expect(forms.other.trim().length, id).toBeGreaterThan(0);
      expect(forms.other, id).not.toContain('||');
      expect(placeholdersOf(forms.one).sort(), id).toEqual(placeholdersOf(forms.other).sort());
    }
  });

  it('t() picks the form by `count`: one for exactly 1, other for the rest', () => {
    expect(t('sellEstimates.items', { count: 1 })).toBe('1 item');
    expect(t('sellEstimates.items', { count: 0 })).toBe('0 items');
    expect(t('sellEstimates.items', { count: 4 })).toBe('4 items');
    expect(t('analytics.inBills', { count: 1 })).toBe('in 1 bill');
    expect(t('analytics.billsAllTime', { count: 1 })).toBe('1 bill in all');
    expect(t('cafe.pastCountLine', { count: 1 })).toBe('1 ingredient');
    expect(t('stockProblem.lines', { count: 1 })).toBe('1 product needs details.');
    expect(t('stockProblem.lines', { count: 2 })).toBe('2 products need details.');
  });

  it('a count given as text ("1", "1,240") counts too', () => {
    expect(t('history.lines', { count: '1' })).toBe('1 product');
    expect(t('history.lines', { count: '1,240' })).toBe('1,240 products');
  });

  it('a text without {count} is counted by its first placeholder that holds a number', () => {
    expect(t('restock.days', { days: 1 })).toBe('1 day');
    expect(t('restock.days', { days: 1.5 })).toBe('1.5 days');
    expect(t('staffRequests.leaveLine', { type: 'Sick', dates: '3 Dec', days: 1 })).toBe(
      'Sick · 3 Dec · 1 day',
    );
  });

  it('with no count the other form is used, and a one-form text is left alone', () => {
    expect(t('history.lines')).toBe('{count} products');
    expect(pickPlural('plain {count}', { count: 1 })).toBe('plain {count}');
  });

  it('tn() takes the count as an argument and fills {count}', () => {
    expect(tn('history.lines', 1)).toBe('1 product');
    expect(tn('history.lines', 12)).toBe('12 products');
    expect(tn('history.lines', 1240, { count: '1,240' })).toBe('1,240 products');
    expect(tn('mis.refundsOf', 1, { amount: 'x' })).toBe('1 refund (x)');
  });
});

describe('pseudo()', () => {
  it.each(['', 'a', 'New bill', '12 in stock', STRINGS_EN['noShop.line']])(
    'pads %j by at least 40 % and brackets it',
    (text) => {
      const out = pseudo(text);
      const inner = out.slice(PSEUDO_OPEN.length, out.length - PSEUDO_CLOSE.length);
      expect(out.startsWith(PSEUDO_OPEN)).toBe(true);
      expect(out.endsWith(PSEUDO_CLOSE)).toBe(true);
      expect(inner.startsWith(text)).toBe(true);
      const padding = inner.slice(text.length);
      expect(padding).toMatch(new RegExp(`^\\${PSEUDO_PAD_CHAR}*$`));
      expect(padding.length).toBeGreaterThanOrEqual(Math.ceil(text.length * PSEUDO_PAD_RATIO));
    },
  );

  it('reads the flag as exactly "1"', () => {
    expect(isPseudoLocale('1')).toBe(true);
    expect(isPseudoLocale(' 1 ')).toBe(true);
    expect(isPseudoLocale('true')).toBe(false);
    expect(isPseudoLocale('0')).toBe(false);
    expect(isPseudoLocale(undefined)).toBe(false);
  });
});
