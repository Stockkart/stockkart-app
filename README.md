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

Cafe shops (wave 7):

| Where             | What it does                                                                                                                                                                                                                                                                                         | API                                                                                                                                       |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Orders (Sell)     | Tables two to a row with filter chips, read every 5 s (no tables or no Dine In: straight to the menu); an order with one main button: Send to kitchen (N) → Pay → Served → Free table; guest phone orders (payment, send, served, turn down, hand back); kitchen ticket PDFs through the share sheet | `/cafe/tables/board`, `/cafe/table-orders*`, `/shops/me/sell-catalog`, `/cart/*`, `/cafe/purchases/{id}/kots`, `/cafe/kots/{id}/document` |
| Menu (Sell)       | Two-column dishes, section and veg chips, a sheet for portions and extras                                                                                                                                                                                                                            | `/shops/me/sell-catalog`, `POST /cart/upsert` (`sellableRef`)                                                                             |
| More → Menu       | Sold out / On sale switch per dish, any staff                                                                                                                                                                                                                                                        | `GET /shops/me/menu`, `PATCH /shops/me/menu/availability`                                                                                 |
| More → Tables     | List, Taking orders on/off, rename, add                                                                                                                                                                                                                                                              | `/cafe/tables`                                                                                                                            |
| More → Count      | Owner and managers: count sheet, loss per line, past counts                                                                                                                                                                                                                                          | `/cafe/counts/sheet`, `/cafe/counts`                                                                                                      |
| More → Throw away | Ingredient, whole amount, reason, note                                                                                                                                                                                                                                                               | `/products/suggest`, `POST /cafe/waste`                                                                                                   |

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
src/features/                one folder per tab: auth, home, sell, products, credit, more; featureMap.ts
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

Push notifications, offline billing, split payments, price or discount changes on a bill line,
returns, history. See the spec's decisions for why.

Cafe (wave 7) jobs that stay on the computer: menu prices and the menu editor (portions, extras,
stations, photos, sections; the whole-menu save), Recipes, QR codes and their printing, guest
ordering settings, deleting a table, moving or merging guests, editing a phone order, split
payments, the count report, Bluetooth printing to a kitchen printer (tickets are shared as PDFs),
a sound for new phone orders, and a second guest's bill on a table that already has one.
