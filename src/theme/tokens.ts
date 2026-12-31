/**
 * Design tokens of the StockKart shop app. The colours follow the web app's brand (navy `#1E3A5F`
 * in light, a neutral grey ladder in dark; `ui-kit/src/theme/tokens.css` in inventory-platform),
 * with one change for Android: in dark the brand is a light blue (`#60A5FA`) with dark text on it,
 * so a filled button and a blue icon on the dark canvas both pass the contrast gate.
 *
 * This is the **only** file in the app that may contain a colour literal (the `no-restricted-syntax`
 * rule in `eslint.config.mjs` fails the build on a hex or `rgba(` literal anywhere else). Screens
 * and components read colours through `useTheme()`. Every (foreground, surface) pair the kit draws
 * is listed with its WCAG threshold in `contrast.test.ts`; `tokens.test.ts` checks both themes have
 * the same keys.
 *
 * Rules the pairs imply: `accent` (amber) is a fill only and text on it is `textOnAccent`; text on
 * `brand` / `success` / `danger` is `textInverse`; `textMuted` sits on `bgCanvas`, `bgSurface` or
 * `bgElevated` only, never on a tint.
 */

export const light = {
  color: {
    brand: '#1E3A5F',
    brandSoft: '#E6EDF6',
    accent: '#F59E0B',
    accentSoft: '#FEF3C7',
    accentText: '#92400E',
    textOnAccent: '#1F2937',
    success: '#047857',
    successSoft: '#D1FAE5',
    warning: '#B45309',
    warningSoft: '#FEF3C7',
    danger: '#B91C1C',
    dangerSoft: '#FEE2E2',
    bgCanvas: '#F8FAFC',
    bgSurface: '#F1F5F9',
    bgElevated: '#FFFFFF',
    /** Same value as `brandSoft`: banners and disabled fills. */
    bgMuted: '#E6EDF6',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#5F6E82',
    textInverse: '#FFFFFF',
    /** Decorative: card edge in dark, dividers. Not a control outline; exempt from the gate. */
    borderDefault: '#E2E8F0',
    borderStrong: '#8391A7',
    /**
     * The dim behind a bottom sheet: the same black in both themes (drawn at an opacity), so the
     * page behind always gets darker, never lighter. Never a text colour or a text surface.
     */
    scrim: '#000000',
  },
  space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 },
  /** `sm`–`full` are kept for existing imports; new drawing uses `field`, `card` and `pill`. */
  radius: { sm: 4, md: 8, lg: 12, xl: 14, full: 9999, field: 12, card: 20, pill: 999 },
  shadow: {
    /** Cards in light: Android elevation 2; iOS 8 % opacity, 12 dp blur. */
    card: {
      shadowColor: '#0F172A',
      shadowOpacity: 0.08,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 2,
    },
  },
} as const;

/**
 * Dark theme: every colour changes except `accent`; cards draw no shadow and a 1 px
 * `borderDefault` edge instead. Spacing and radii are the same in both themes.
 */
export const dark = {
  ...light,
  color: {
    brand: '#60A5FA',
    brandSoft: '#1A2A44',
    accent: '#F59E0B',
    accentSoft: '#3A2A0E',
    accentText: '#FCD34D',
    textOnAccent: '#111113',
    success: '#34D399',
    successSoft: '#0F3B2E',
    warning: '#FCD34D',
    warningSoft: '#3F2E0A',
    danger: '#F87171',
    dangerSoft: '#4A1A1F',
    bgCanvas: '#111113',
    bgSurface: '#18191B',
    /** A clear step lighter than `bgCanvas`, so a card reads as a card without its edge. */
    bgElevated: '#1E2024',
    /** Lighter than a card, so a disabled button still reads as a button on either surface. */
    bgMuted: '#2E3237',
    textPrimary: '#EDEEF0',
    textSecondary: '#B0B4BA',
    textMuted: '#8B8D98',
    textInverse: '#111113',
    borderDefault: '#34373C',
    borderStrong: '#6B6F76',
    scrim: '#000000',
  },
  shadow: {
    card: {
      shadowColor: '#000000',
      shadowOpacity: 0,
      shadowRadius: 0,
      shadowOffset: { width: 0, height: 0 },
      elevation: 0,
    },
  },
} as const;

/** The style a card spreads for its shadow (`shadow.card`); zero in the dark theme. */
export type CardShadow = {
  readonly shadowColor: string;
  readonly shadowOpacity: number;
  readonly shadowRadius: number;
  readonly shadowOffset: { readonly width: number; readonly height: number };
  readonly elevation: number;
};

/** One theme's tokens: what `useTheme().tokens` returns. */
export type ThemeTokens = {
  readonly color: { readonly [K in keyof typeof light.color]: string };
  readonly space: { readonly [K in keyof typeof light.space]: number };
  readonly radius: { readonly [K in keyof typeof light.radius]: number };
  readonly shadow: { readonly [K in keyof typeof light.shadow]: CardShadow };
};

export type ColorToken = keyof typeof light.color;
export type SpaceToken = keyof ThemeTokens['space'];
export type RadiusToken = keyof ThemeTokens['radius'];
export type ShadowToken = keyof ThemeTokens['shadow'];

/** The two colour schemes the app can draw in. */
export type ColorScheme = 'light' | 'dark';

export const TOKENS: Readonly<Record<ColorScheme, ThemeTokens>> = { light, dark };
