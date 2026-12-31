/**
 * Token-set completeness: both themes have exactly the same keys (colour, space, radius, shadow),
 * every colour is an opaque `#RRGGBB`, and spacing / radii are the same in both themes.
 */
import { describe, expect, it } from 'vitest';

import { dark, light, TOKENS, type ColorToken, type ThemeTokens } from './tokens';

/** The colour keys of the design table, in its order. */
const COLOR_KEYS: readonly ColorToken[] = [
  'brand',
  'brandSoft',
  'accent',
  'accentSoft',
  'accentText',
  'textOnAccent',
  'success',
  'successSoft',
  'warning',
  'warningSoft',
  'danger',
  'dangerSoft',
  'bgCanvas',
  'bgSurface',
  'bgElevated',
  'bgMuted',
  'textPrimary',
  'textSecondary',
  'textMuted',
  'textInverse',
  'borderDefault',
  'borderStrong',
  'scrim',
];

const SPACE_KEYS = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl'];
const RADIUS_KEYS = ['sm', 'md', 'lg', 'xl', 'full', 'field', 'card', 'pill'];
const SHADOW_KEYS = ['card'];

const HEX6 = /^#[0-9A-F]{6}$/;

const sorted = (keys: readonly string[]) => [...keys].sort();

describe.each([
  ['light', light],
  ['dark', dark],
] as const)('%s theme has the complete token set', (_name, theme) => {
  it('has exactly the design colour keys', () => {
    expect(sorted(Object.keys(theme.color))).toEqual(sorted(COLOR_KEYS));
    expect(COLOR_KEYS).toHaveLength(23);
  });

  it('every colour is an opaque #RRGGBB (the soft tints are no longer rgba)', () => {
    for (const key of COLOR_KEYS) {
      expect(theme.color[key], key).toMatch(HEX6);
    }
  });

  it('has the space, radius and shadow groups with exactly the design keys', () => {
    expect(sorted(Object.keys(theme.space))).toEqual(sorted(SPACE_KEYS));
    expect(sorted(Object.keys(theme.radius))).toEqual(sorted(RADIUS_KEYS));
    expect(sorted(Object.keys(theme.shadow))).toEqual(sorted(SHADOW_KEYS));
  });

  it('shadow.card has the React Native shadow shape with a hex shadowColor', () => {
    const card = theme.shadow.card;
    expect(card.shadowColor).toMatch(HEX6);
    expect(typeof card.shadowOpacity).toBe('number');
    expect(typeof card.shadowRadius).toBe('number');
    expect(typeof card.elevation).toBe('number');
    expect(card.shadowOffset).toEqual({
      width: expect.any(Number) as number,
      height: expect.any(Number) as number,
    });
  });
});

describe('values the design fixes', () => {
  it('spacing and radii do not change between themes', () => {
    expect(dark.space).toEqual(light.space);
    expect(dark.radius).toEqual(light.radius);
  });

  it('new radii: field 12, card 20, pill 999; the old keys are kept', () => {
    expect(light.radius).toMatchObject({ field: 12, card: 20, pill: 999 });
    expect(light.radius).toMatchObject({ sm: 4, md: 8, lg: 12, xl: 14, full: 9999 });
  });

  it('light cards have elevation 2 / 8 % 12 dp; dark cards no shadow', () => {
    expect(light.shadow.card).toMatchObject({
      elevation: 2,
      shadowOpacity: 0.08,
      shadowRadius: 12,
    });
    expect(dark.shadow.card).toMatchObject({ elevation: 0, shadowOpacity: 0, shadowRadius: 0 });
  });

  it('follows the web brand: navy in light, the neutral grey ladder in dark', () => {
    expect(light.color).toMatchObject({
      brand: '#1E3A5F',
      textPrimary: '#0F172A',
      bgElevated: '#FFFFFF',
    });
    expect(dark.color).toMatchObject({
      bgCanvas: '#111113',
      bgElevated: '#1E2024',
      textPrimary: '#EDEEF0',
      borderDefault: '#34373C',
    });
  });

  it('amber is the same fill in both themes', () => {
    expect(light.color.accent).toBe('#F59E0B');
    expect(dark.color.accent).toBe(light.color.accent);
  });

  it('TOKENS maps each scheme to its theme and nothing else', () => {
    const tokens: Record<string, ThemeTokens> = TOKENS;
    expect(Object.keys(tokens).sort()).toEqual(['dark', 'light']);
    expect(TOKENS.light).toBe(light);
    expect(TOKENS.dark).toBe(dark);
  });
});
