# StockKart (shop app)

The phone app for shop owners and counter staff. It does the daily counter work on the phone and
leaves setup, bulk entry and reports to the web app.

| Tab      | What it does                                                                             | API                                                  |
| -------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Home     | Sales, bills and average bill today, change from yesterday, last 7 days, low stock       | `GET /dashboard`                                     |
| Sell     | Camera scan or search, bill with − / +, customer, Cash / UPI / Credit, share invoice PDF | `/inventory/search`, `/cart/*`, `/invoices/{id}/pdf` |
| Products | Search by name, company or barcode; stock, prices, batch, expiry, HSN, GST               | `/inventory/search`, `GET /inventory/{id}`           |
| Credit   | Customers who owe, their entries, record a payment                                       | `/credit/accounts`, `/credit/settlement`             |
| More     | Switch shop, theme, sign out, every web page the phone does not do (opens the browser)   | `/users/me/shops`, `/users/me/active-shop`           |

More lists the whole web menu. These pages open phone screens; the rest still open the website.

| From More                                                                 | What it does                                                                                                                  | API                                                                                     |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Add stock, Entry estimates, Stock corrections, Barcodes, Restock (wave 1) | Product entry with vendor bills, drafts, shelf counts, barcode pool, what to buy                                              | `/inventory/bulk`, `/stock-entry-estimates`, `/inventory-corrections`, …                |
| History (wave 2)                                                          | Sales by day and invoice/customer, purchase bills, customer and supplier returns; a sale shares its invoice PDF               | `/purchases/search`, `/vendor-purchase-invoices`, `/refund`, `/vendor-purchase-returns` |
| Return to customer (wave 2)                                               | Pick a paid bill, choose items (whole units, minus earlier returns), Cash / UPI / Credit; share the credit note               | `POST /refund`, `/refund/{id}/pdf`                                                      |
| Return to vendor (wave 2)                                                 | Pick a purchase bill, choose items (capped at what is on hand), Cash / UPI / Credit; share the debit note                     | `POST /vendor-purchase-returns`, `/inventory/by-ids`                                    |
| Count this bill (wave 2)                                                  | From a purchase bill: its batches go onto Stock corrections, and the count names the bill                                     | `POST /inventory-corrections`                                                           |
| Sell Estimate (wave 2)                                                    | Open / Locked / Converted list, new estimate, add items like Sell, lock, share PDF, turn into a bill paid on Sell, throw away | `/estimates`, `/cart/upsert`, `/invoices/{id}/pdf`                                      |
| Pricing (wave 2)                                                          | Every batch's selling price and MRP; change PTR, MRP or cost where the user's product-edit access allows                      | `/inventory/search`, `PUT /inventory/{id}`                                              |

Invoices, credit notes, debit notes and estimates are shared in the shop's A4 or 3-inch layout
(`printerType` is always sent, so a dot-matrix default never reaches the phone).

Product decisions and the full requirements: `.kiro/specs/shop-app/` in the StockKart workspace
(outside this repository).

## Stack

Expo SDK 55 / React Native 0.83 / TypeScript (strict), React Navigation 7 (native stack + bottom
tabs), Lucide icons on `react-native-svg`, `expo-camera` (barcodes), `expo-secure-store`
(session), `expo-file-system` + `expo-sharing` (invoice PDF), Vitest + Testing Library. Same
versions and tooling as the Stockkart Team app. Android first (`minSdkVersion 28`).

## Layout

```text
App.tsx                      fonts, services, theme, navigation container
src/config.ts                EXPO_PUBLIC_* values, checked at load
src/api/                     transport (fetch → value or one of three errors), shopClient (every call), contracts (types copied from the web)
src/state/                   sessionStore (secure store), sessionController (sign in → shop → ready)
src/app/                     services context (deps.ts builds the real ones), the shop's bill
src/features/                one folder per tab: auth, home, sell, products, credit, more; stock (wave 1), sales (wave 2); featureMap.ts
src/navigation/              routes and the navigator
src/components/              the component kit (most of it from the Team app)
src/theme/                   tokens (web brand colours), type scale, theme provider, haptics
src/i18n/strings.en.ts       every text
test-support/                React Native DOM shim, Lucide stand-in, screen harness
```

## How a feature lives on web and phone

- The rules live in `inventory-api`. Both apps call the same endpoints and show the server's
  totals, stock and refusals. The phone never computes a bill total.
- Screens are written twice (React DOM on the web, React Native here). The request and response
  types the app uses are copied into `src/api/contracts.ts`; each block names the web file it
  mirrors. Change order for a feature on both: API, then web, then this app.
- `src/features/featureMap.ts` lists every web menu page and whether the phone does it. More →
  "On the computer" is built from it. Add a new web page there in the same change.

## Commands

```sh
corepack enable && corepack prepare pnpm@9.8.0 --activate
pnpm install
cp .env-example .env          # set EXPO_PUBLIC_API_URL (https only)
pnpm typecheck && pnpm lint && pnpm test && pnpm check:strings && pnpm format:check
pnpm prebuild:android && pnpm android   # a device build (Expo Go cannot run the app)
```

## Configuration

| Variable                           | Needed | Meaning                                                                                   |
| ---------------------------------- | ------ | ----------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_API_URL`              | yes    | inventory-api base, `https://…/api/v1`. The build refuses `http://`.                      |
| `EXPO_PUBLIC_WEB_URL`              | no     | The web app, for "Open on computer" links. Default: the API origin without `api.`.        |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | no     | Shows "Continue with Google". Also needs an Android OAuth client for `in.stockkart.shop`. |

`EXPO_PUBLIC_*` values are public in the bundle: never put a secret in one.

## Not in this version

Push notifications, offline billing, split payments, price or discount changes on a bill line, cafe
billing. From wave 2: split (mixed) refunds, a return amount before Confirm (the API has no
preview), rate tiers / default rate / GST / sale discount edits in Pricing, bulk price update,
dot-matrix printing, amending a vendor bill, camera scan inside the sell-estimate editor. See the
spec's decisions for why.
