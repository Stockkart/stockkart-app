# StockKart (shop app)

The phone app for shop owners and counter staff. It does the daily counter work on the phone and
leaves setup, bulk entry and reports to the web app.

| Tab                                | What it does                                                                                                                                                   | API                                                                    |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Home                               | Sales, bills and average bill today, change from yesterday, last 7 days, yesterday / this week / this month, low stock, the shop's product and customer counts | `GET /dashboard`                                                       |
| Sell                               | Camera scan or search, bill with − / +, customer, Cash / UPI / Credit, share invoice PDF                                                                       | `/inventory/search`, `/cart/*`, `/invoices/{id}/pdf`                   |
| Products                           | Search by name, company or barcode; stock, prices, batch, expiry, HSN, GST                                                                                     | `/inventory/search`, `GET /inventory/{id}`                             |
| Credit                             | Customers who owe, their entries, record a payment (with a date and a reference); owner, admin, manager: add a charge, write an amount off                     | `/credit/accounts`, `/credit/settlement`, `/credit/charge`             |
| More                               | Switch shop, theme, sign out, every web page the phone does not do (opens the browser)                                                                         | `/users/me/shops`, `/users/me/active-shop`                             |
| Staff                              | (from More) Today, requests, leave, people, salaries, advances, notices, HR settings                                                                           | `/shops/me/access` (`hr`), `/hr/**`                                    |
| More → Reports (wave 4)            | Analytics (6 reports, one at a time), Vendor money, Customer money + Sales by day, Stock value; share as PDF or Excel                                          | `/analytics/*`, `/mis/*`                                               |
| More → Accounting & Taxes (wave 4) | Books (balances, latest entries), Entries + entry detail, Ledger, Trial balance, GST returns (GSTR-1/2/3B summaries, share Excel / portal JSON); read-only     | `/accounting/*`, `/taxation/gstr*`, `/plans/shop/entitlements`         |
| More → Customers                   | Search, detail with what they owe, Sell to this customer, new / edit; with the Taxes module a GSTIN is checked online and fills the name and address           | `/customers`, `/credit/accounts`, `/taxation/gstin/{gstin}`            |
| More → Vendors                     | Search, All / You owe, detail with recent entries, Pay vendor, add a charge, write off, new / edit with GSTIN check and business type                          | `/vendors`, `/credit/accounts`, `/credit/settlement`, `/credit/charge` |
| More → Reminders                   | To do / Done / All, expiry summary, mark done, remind me again, new / edit                                                                                     | `/reminders/*`                                                         |
| More → Low stock                   | Products at or below their alert level, critical first, Set alert                                                                                              | `/inventory/low-stock`, `PUT /inventory/{id}`                          |
| More → Team                        | People (role in this shop, workers apart); owner only: invite someone, invites sent, join requests, and a person's page: change role, access switches          | `/shops/{id}/users`, `/shops/{id}/rbac`, `/shops/{id}/invitations`     |
| More → My Invitations              | Invitations sent to me, Accept (also on the shop picker)                                                                                                       | `/users/invitations`, `/invitations/{id}/accept`                       |
| More → My Plan                     | Current plan, usage, what the plan includes, plan cards; paying opens the web's payment page in the browser; past payments, receipts and add-ons list          | `/plans/shop/status`, `/plans`, `/plans/shop/transactions`             |
| More → Referrals & Wallet          | Referral code with Share invite link, rewards, wallet balance and activity                                                                                     | `/referrals/me`, `/referrals/rewards`, `/plans/shop/wallet`            |
| More → Profile                     | Shop details (owner edits tagline and address); Printed bills (paper, foot note, what a bill shows); My account (name, phone, password)                        | `/shops/active-shop`, `…/invoice-settings`, `/auth/change-password`    |

More lists the whole web menu. These pages open phone screens; the rest still open the website.

| From More                                                                 | What it does                                                                                                                                                                                                  | API                                                                                          |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Add stock, Entry estimates, Stock corrections, Barcodes, Restock (wave 1) | Product entry with vendor bills (offers, other rates and reminders on a product; barcode list to share after a save), estimates with one-screen **Turn into a bill**, shelf counts, barcode pool, what to buy | `/inventory/bulk`, `/stock-entry-estimates`, `/inventory-corrections`, `/barcodes/labels`, … |
| History (wave 2)                                                          | Sales by day and invoice/customer, purchase bills, customer and supplier returns; a sale shares its invoice PDF                                                                                               | `/purchases/search`, `/vendor-purchase-invoices`, `/refund`, `/vendor-purchase-returns`      |
| Return to customer (wave 2)                                               | Pick a paid bill, choose items (whole units, minus earlier returns), Cash / UPI / Credit; share the credit note                                                                                               | `POST /refund`, `/refund/{id}/pdf`                                                           |
| Return to vendor (wave 2)                                                 | Pick a purchase bill, choose items (capped at what is on hand), Cash / UPI / Credit; share the debit note                                                                                                     | `POST /vendor-purchase-returns`, `/inventory/by-ids`                                         |
| Count this bill (wave 2)                                                  | From a purchase bill: its batches go onto Stock corrections, and the count names the bill                                                                                                                     | `POST /inventory-corrections`                                                                |
| Sell Estimate (wave 2)                                                    | Open / Locked / Converted list, new estimate, add items like Sell, lock, share PDF, turn into a bill paid on Sell, throw away                                                                                 | `/estimates`, `/cart/upsert`, `/invoices/{id}/pdf`                                           |
| Pricing (wave 2)                                                          | Every batch's selling price and MRP; change PTR, MRP or cost where the user's product-edit access allows                                                                                                      | `/inventory/search`, `PUT /inventory/{id}`                                                   |

Invoices, credit notes, debit notes and estimates are shared in the shop's A4 or 3-inch layout
(`printerType` is always sent, so a dot-matrix default never reaches the phone).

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

Push notifications (reminders ring in the web app's bell, not on the phone), offline billing, split
payments, price or discount changes on a bill line, cafe billing. From wave 2: split (mixed) refunds,
a return amount before Confirm (the API has no preview), rate tiers / default rate / GST / sale
discount edits in Pricing, bulk price update, dot-matrix printing, amending a vendor bill, camera
scan inside the sell-estimate editor. In stock entry: printing barcode labels in the shop's
layout (the phone shares the barcode list as text; the server has no label file), the label,
card and grid layout editors, the count sheet print, Restock's 13-week chart, and locking an
estimate that has GST (not needed: an estimate turns into a bill without it). In Contacts:
re-verifying a GSTIN, statements as a file (the server has none). In Team and plan: paying inside
the app (the web's payment page opens in the browser), removing a member (the server's only call
switches the person's whole account off, in every shop), an approve-with-another-role for join
requests (no API), per-field product editing rights and HR permissions per person, WhatsApp
Marketing (the web page is still a preview with no send). In Profile: logo, signature and
watermark, the invoice preview, bill numbering set-up, rate rules, voucher settings and printer
set-up. These stay on the computer; see the spec's decisions for why.

Reports and accounting stay read-only on the phone (wave 4). These open the website instead:
manual journal entries and templates, Reverse, Opening balances, chart-of-accounts changes,
Rebuild books, Profit & loss, Balance sheet, GST line-by-line tables, analytics charts and
drill-downs, and MIS full tables. Analytics and accounting have no file export on the server, so
they have no Share.

Staff (wave 5) leaves these on the computer: shifts and own hours, pay changes, bank and PF/ESI
details, the payslip layout, the HR role grid, pay rules, attendance-app pairing (QR), the month
register, times and several sessions per day, reopening a salary month, bonuses and deductions, the
salary register and exports, payslip email, cancelling an advance, withdrawing a notice, holiday
import. There is no "Pay everyone": the server sends no total still to pay.

Cafe (wave 7) jobs that stay on the computer: menu prices and the menu editor (portions, extras,
stations, photos, sections; the whole-menu save), Recipes, QR codes and their printing, guest
ordering settings, deleting a table, moving or merging guests, editing a phone order, split
payments, the count report, Bluetooth printing to a kitchen printer (tickets are shared as PDFs),
a sound for new phone orders, and a second guest's bill on a table that already has one.
