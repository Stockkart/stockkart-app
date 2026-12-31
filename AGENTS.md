# StockKart shop app — Agent Rules

Rules for AI agents and new engineers changing this repository. Read `README.md` first. Behaviour
and decisions: `.kiro/specs/shop-app/` in the StockKart workspace.

## Boundaries

- Nothing from the web monorepo is imported (`@inventory-platform/*` is a lint error): its ui-kit,
  api-client and shell need the DOM. A type the app needs is copied into `src/api/contracts.ts`
  with the web file it mirrors named above it.
- Every HTTP call goes through `src/api/shopClient.ts` over `src/api/transport.ts`. No other
  `fetch`, no axios. Signed-in calls send `Authorization: Bearer` and `X-Shop-Id`.
- Pure modules (no Expo or React Native import) and their Expo adapters are separate files:
  `src/state/sessionStore.ts` / `src/state/expoStorage.ts`, `src/lib/invoiceFiles.ts` /
  `src/lib/expoInvoiceFiles.ts`. `src/app/deps.ts` is the one composition root.
- Totals, GST and stock are the server's. A screen shows the answer; it never computes a bill.
- Bill line quantities sent to `POST /cart/upsert` are changes (+1 / −1), so every bill step goes
  through `billController`'s queue in order.

## Text, colour, icons

- Every text is an id in `src/i18n/strings.en.ts`, read with `t()`. `react/jsx-no-literals` and a
  text-prop selector fail the lint on a literal; `pnpm check:strings` fails on an unused or unknown
  id. Server refusals are shown word for word and are not in the strings file.
- Every colour is a token in `src/theme/tokens.ts` (web brand: navy in light, neutral greys in
  dark). A hex or `rgb(` literal anywhere else fails the lint; `contrast.test.ts` checks every pair a
  screen draws against WCAG and fails when a screen draws a token no pair measures.
- Icons are `Icon` names (`src/components/Icon.tsx`, Lucide). Add a name there; screens do not
  import Lucide.
- Every screen other than a tab has a top bar with a back arrow (`Screen onBack`); loading shows a
  skeleton; no `numberOfLines` and no `adjustsFontSizeToFit` on text a user reads.

## Tests

- `pnpm test`: node project for pure logic, jsdom project for `src/components/**`,
  `src/features/**/*.test.tsx` and `src/navigation/**`, with `react-native` and
  `lucide-react-native` replaced by `test-support/*` and native modules mocked in
  `test-support/jsdom-setup.ts`.
- Screen tests render through `test-support/screen-harness.tsx` (fake client, fixed session,
  in-memory storage); query by test id or role.
- A change to a pure module comes with its test next to it (`<name>.test.ts`).

## Checks before a commit

`pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm check:strings`, `pnpm format:check`.
