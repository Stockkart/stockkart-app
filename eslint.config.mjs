import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * ESLint config of the StockKart shop app, taken from the Stockkart Team app with every rule kept
 * that applies here. The base rule set is `@eslint/js` recommended, `typescript-eslint`
 * recommended, `react`, `react-hooks`, `jsx-a11y`, Prettier last. App rules:
 *
 * - `react/jsx-no-literals` and the `TEXT_PROP_LITERAL` selector: no text literal reaches a screen
 *   except through `t()` from `src/i18n` (children, and text-bearing props such as `label`).
 * - `no-restricted-syntax`: no hex or `rgb(`/`rgba(` colour literal outside `src/theme/tokens.ts`;
 *   no `adjustsFontSizeToFit` anywhere (labels wrap or grow).
 * - `no-restricted-imports`: `expo-haptics` only from `src/theme/haptics.ts`;
 *   `@react-native-async-storage/*` nowhere (the session lives in `expo-secure-store`); no
 *   `@inventory-platform/*` package (the web's code does not run on React Native).
 *
 * Tests (`*.test.ts(x)`) and `test-support/**` are exempt from the literal rules: they assert on
 * texts and colours by value. The import bans apply to them too.
 */

const ALL_FILES = [
  '**/*.ts',
  '**/*.tsx',
  '**/*.cts',
  '**/*.mts',
  '**/*.js',
  '**/*.jsx',
  '**/*.cjs',
  '**/*.mjs',
];

/** What `nx.configs['flat/typescript']` and `['flat/javascript']` added on top of the recommended sets. */
const NX_ERA_TS_RULES = {
  '@typescript-eslint/explicit-member-accessibility': 'off',
  '@typescript-eslint/explicit-module-boundary-types': 'off',
  '@typescript-eslint/explicit-function-return-type': 'off',
  '@typescript-eslint/no-non-null-assertion': 'warn',
  '@typescript-eslint/adjacent-overload-signatures': 'error',
  '@typescript-eslint/prefer-namespace-keyword': 'error',
  'no-empty-function': 'off',
  '@typescript-eslint/no-empty-function': 'error',
  '@typescript-eslint/no-inferrable-types': 'error',
  '@typescript-eslint/no-empty-interface': 'error',
  '@typescript-eslint/no-explicit-any': 'warn',
  '@typescript-eslint/no-require-imports': 'off',
  '@typescript-eslint/no-namespace': 'error',
  'no-unused-vars': 'off',
  '@typescript-eslint/no-unused-vars': ['warn', { args: 'none', ignoreRestSiblings: true }],
  '@typescript-eslint/no-unused-expressions': [
    'error',
    { allowShortCircuit: true, allowTernary: true, allowTaggedTemplates: true },
  ],
  // tsc handles these.
  'no-undef': 'off',
  'no-dupe-class-members': 'off',
};

/** What `nx.configs['flat/react']` added (react, react-hooks, jsx-a11y). */
const REACT_RULES = {
  ...reactHooks.configs.recommended.rules,
  'react/forbid-foreign-prop-types': ['warn', { allowInPropTypes: true }],
  'react/jsx-no-comment-textnodes': 'warn',
  'react/jsx-no-duplicate-props': 'warn',
  'react/jsx-no-target-blank': 'warn',
  'react/jsx-no-undef': 'error',
  'react/jsx-pascal-case': ['warn', { allowAllCaps: true, ignore: [] }],
  'react/jsx-uses-vars': 'warn',
  'react/no-danger-with-children': 'warn',
  'react/no-direct-mutation-state': 'warn',
  'react/no-is-mounted': 'warn',
  'react/no-typos': 'error',
  'react/jsx-uses-react': 'off',
  'react/react-in-jsx-scope': 'off',
  'react/require-render-return': 'error',
  'react/style-prop-object': 'warn',
  'react/jsx-no-useless-fragment': 'warn',
  'jsx-a11y/alt-text': 'warn',
  'jsx-a11y/anchor-has-content': 'warn',
  'jsx-a11y/anchor-is-valid': ['warn', { aspects: ['noHref', 'invalidHref'] }],
  'jsx-a11y/aria-activedescendant-has-tabindex': 'warn',
  'jsx-a11y/aria-props': 'warn',
  'jsx-a11y/aria-proptypes': 'warn',
  'jsx-a11y/aria-role': 'warn',
  'jsx-a11y/aria-unsupported-elements': 'warn',
  'jsx-a11y/heading-has-content': 'warn',
  'jsx-a11y/iframe-has-title': 'warn',
  'jsx-a11y/img-redundant-alt': 'warn',
  'jsx-a11y/no-access-key': 'warn',
  'jsx-a11y/no-distracting-elements': 'warn',
  'jsx-a11y/no-redundant-roles': 'warn',
  'jsx-a11y/role-has-required-aria-props': 'warn',
  'jsx-a11y/role-supports-aria-props': 'warn',
  'jsx-a11y/scope': 'warn',
};

/** The monorepo root config's language-agnostic base, minus Nx. */
const baseConfig = [
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ALL_FILES,
    languageOptions: {
      parser: tseslint.parser,
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node, ...globals.es2021 },
    },
    plugins: { react, 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y },
    settings: { react: { version: 'detect' } },
    rules: { ...NX_ERA_TS_RULES, ...REACT_RULES },
  },
];

/** Props whose value is text the user reads or TalkBack announces. */
const TEXT_PROPS = [
  'accessibilityLabel',
  'accessibilityHint',
  'cancelLabel',
  'confirmLabel',
  'explanation',
  'helper',
  'label',
  'line',
  'placeholder',
  'question',
  'sentence',
  'statusLine',
  'text',
  'title',
];

const TEXT_PROP_LITERAL = {
  selector: `JSXAttribute[name.name=/^(${TEXT_PROPS.join('|')})$/] > Literal[value=/[A-Za-z]/]`,
  message:
    'Text reaches a screen only through t() from src/i18n (strings.en.ts); no string literal in a text prop.',
};

/** Hex colours (`'#fff'`, `'#1e3a5f'`, `'#1e3a5fcc'`) and `rgb(` / `rgba(` strings. */
const COLOUR_LITERALS = [
  {
    selector: 'Literal[value=/^#[0-9a-fA-F]{3,8}$/]',
    message: 'No colour literal outside src/theme/tokens.ts: read colours through useTheme().',
  },
  {
    selector: 'Literal[value=/rgba?\\(/]',
    message: 'No colour literal outside src/theme/tokens.ts: read colours through useTheme().',
  },
  {
    selector: 'TemplateElement[value.raw=/rgba?\\(/]',
    message: 'No colour literal outside src/theme/tokens.ts: read colours through useTheme().',
  },
];

const TESTS = ['src/**/*.test.ts', 'src/**/*.test.tsx', 'test-support/**'];

/** The `adjustsFontSizeToFit` attribute shrinks a label instead of letting it grow. */
const ADJUSTS_FONT_SIZE_TO_FIT = {
  selector: 'JSXAttribute[name.name="adjustsFontSizeToFit"]',
  message: 'No adjustsFontSizeToFit: every label wraps or grows.',
};

/** The one file that may import expo-haptics. */
const HAPTICS_IMPORT = {
  name: 'expo-haptics',
  message:
    'expo-haptics is imported by src/theme/haptics.ts only; call itemAdded() or actionRefused().',
};

const ASYNC_STORAGE_PATTERN = {
  group: ['@react-native-async-storage/*'],
  message:
    'AsyncStorage is plain-text storage. The session lives in src/state (expo-secure-store).',
};

/** The web monorepo's packages: none of them loads on React Native. */
const WORKSPACE_PATTERNS = [
  {
    group: ['@inventory-platform/*', '@inventory-platform/*/*'],
    message:
      'No @inventory-platform/* import: the web code needs the DOM. Copy the type into src/api/contracts.ts instead.',
  },
];

/** `no-restricted-imports` with every ban except the ones in `allow` (the per-file exemptions). */
function restrictedImports(allow = []) {
  return [
    'error',
    {
      paths: [HAPTICS_IMPORT].filter((p) => !allow.includes(p.name)),
      patterns: [...WORKSPACE_PATTERNS, ASYNC_STORAGE_PATTERN],
    },
  ];
}

export default [
  // Native projects are generated by `expo prebuild` and never linted; build outputs neither.
  {
    ignores: [
      'android/**',
      'ios/**',
      '.expo/**',
      '**/dist/**',
      '**/out-tsc/**',
      '**/node_modules/**',
      '**/vite.config.*.timestamp*',
    ],
  },
  ...baseConfig,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      // expo-status-bar's `style` prop is a string ('light' | 'dark' | 'auto'), not a style object.
      'react/style-prop-object': ['warn', { allow: ['StatusBar'] }],
      'no-restricted-imports': restrictedImports(),
    },
  },
  {
    // The one file that may import expo-haptics.
    files: ['src/theme/haptics.ts'],
    rules: {
      'no-restricted-imports': restrictedImports(['expo-haptics']),
    },
  },
  {
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    ignores: TESTS,
    rules: {
      'no-restricted-syntax': [
        'error',
        ...COLOUR_LITERALS,
        TEXT_PROP_LITERAL,
        ADJUSTS_FONT_SIZE_TO_FIT,
      ],
    },
  },
  {
    files: ['src/**/*.tsx'],
    ignores: TESTS,
    rules: {
      'react/jsx-no-literals': ['error', { noStrings: true, ignoreProps: true }],
    },
  },
  {
    // The token file is where the colour literals live.
    files: ['src/theme/tokens.ts'],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },
  eslintConfigPrettier,
];
