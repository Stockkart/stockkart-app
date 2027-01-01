# StockKart (shop app)

The phone app for shop owners and counter staff. It does the daily counter work on the phone and
leaves setup, bulk entry and reports to the web app.

| Tab                                | What it does                                                                                                                                                                                                                                                                         | API                                                                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Home                               | Sales, bills and average bill today, change from yesterday, last 7 days, low stock                                                                                                                                                                                                   | `GET /dashboard`                                                                                                |
| Sell                               | Camera scan or search, bill with − / +, a line's price / discount / free items / rate, delivery and other charges, hold and take up bills, customer (GSTIN, address), Cash / UPI / Credit or two of them split, cash given and change, share invoice PDF                             | `/inventory/search`, `/cart/*`, `/cart/quotations`, `/cart/charges`, `/cart/cash-change`, `/invoices/{id}/pdf`  |
| Products                           | Search by name, company or barcode; stock, prices, batch, expiry, HSN, GST                                                                                                                                                                                                           | `/inventory/search`, `GET /inventory/{id}`                                                                      |
| Credit                             | Customers who owe, their entries, record a payment                                                                                                                                                                                                                                   | `/credit/accounts`, `/credit/settlement`                                                                        |
| More                               | Switch shop, theme, sign out, every web page the phone does not do (opens the browser)                                                                                                                                                                                               | `/users/me/shops`, `/users/me/active-shop`                                                                      |
| Staff                              | (from More) Today, requests, leave, people, salaries, advances, notices, HR settings                                                                                                                                                                                                 | `/shops/me/access` (`hr`), `/hr/**`                                                                             |
| More → Reports (wave 4)            | Analytics (6 reports, one at a time), Vendor money, Customer money + Sales by day, Stock value; share as PDF or Excel                                                                                                                                                                | `/analytics/*`, `/mis/*`                                                                                        |
| More → Accounting & Taxes (wave 4) | Books (balances, latest entries), Entries + entry detail, Ledger, Trial balance, GST returns (GSTR-1/2/3B summaries, share Excel / portal JSON); read-only                                                                                                                           | `/accounting/*`, `/taxation/gstr*`, `/plans/shop/entitlements`                                                  |
| More → Customers                   | Search, detail with what they owe, Sell to this customer, new / edit                                                                                                                                                                                                                 | `/customers`, `/credit/accounts`                                                                                |
| More → Vendors                     | Search, All / You owe, detail with recent entries, Pay vendor, new / edit                                                                                                                                                                                                            | `/vendors`, `/credit/accounts`, `/credit/settlement`                                                            |
| More → Reminders                   | To do / Done / All, expiry summary, mark done, remind me again, new / edit                                                                                                                                                                                                           | `/reminders/*`                                                                                                  |
| More → Low stock                   | Products at or below their alert level, critical first, Set alert                                                                                                                                                                                                                    | `/inventory/low-stock`, `PUT /inventory/{id}`                                                                   |
| More → Team                        | People (role in this shop, workers apart); owner only: invite someone, invites sent, join requests with Approve / Reject                                                                                                                                                             | `/shops/{id}/users`, `/shops/{id}/invitations`, `/shops/join-requests`                                          |
| More → My Invitations              | Invitations sent to me, Accept (also on the shop picker)                                                                                                                                                                                                                             | `/users/invitations`, `/invitations/{id}/accept`                                                                |
| More → My Plan                     | Current plan, this month's usage, what the plan includes, plan cards; paying opens the web's payment page in the browser; a plan-expired refusal offers it                                                                                                                           | `/plans/shop/status`, `/plans`, `/plans/shop/entitlements`                                                      |
| More → Referrals & Wallet          | Referral code with Share invite link, rewards, wallet balance and activity                                                                                                                                                                                                           | `/referrals/me`, `/referrals/rewards`, `/plans/shop/wallet`                                                     |
| More → Profile                     | Shop details; the owner edits tagline and address                                                                                                                                                                                                                                    | `GET` / `PATCH /shops/active-shop`                                                                              |
| Products (a cafe: Ingredients)     | The desktop's Product Search: text or scanned barcode, Add filter (every field of the shop's catalog, with counts), filter chips, sort, sold-out switch; product page with stock, prices, details, supplier, other batches, Add to bill, Edit details, Change price, low-stock alert | `POST /inventory/search`, `/inventory/search/fields`, `/inventory/search/values`, `GET` / `PUT /inventory/{id}` |

More lists the whole web menu. These pages open phone screens; the rest still open the website.

| From More                                                                 | What it does                                                                                                                                                                                                                                                                              | API                                                                                                |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Add stock, Entry estimates, Stock corrections, Barcodes, Restock (wave 1) | Product entry with vendor bills, drafts, shelf counts, barcode pool, what to buy                                                                                                                                                                                                          | `/inventory/bulk`, `/stock-entry-estimates`, `/inventory-corrections`, …                           |
| History (wave 2)                                                          | Sales by day and invoice/customer, purchase bills, customer and supplier returns; a sale shares its invoice PDF                                                                                                                                                                           | `/purchases/search`, `/vendor-purchase-invoices`, `/refund`, `/vendor-purchase-returns`            |
| Return to customer (wave 2)                                               | Pick a paid bill, choose items (whole units, minus earlier returns), Cash / UPI / Credit or two of them split; share the credit note                                                                                                                                                      | `POST /refund`, `/refund/{id}/pdf`                                                                 |
| Return to vendor (wave 2)                                                 | Pick a purchase bill, choose items (capped at what is on hand), Cash / UPI / Credit or two of them split; share the debit note                                                                                                                                                            | `POST /vendor-purchase-returns`, `/inventory/by-ids`                                               |
| Purchase bill (parity)                                                    | Correct a bill's delivery charge, other charges, discount or round off with a reason (the server shows what changes first); Pay this vendor                                                                                                                                               | `/vendor-purchase-invoices/{id}/amend-preview`, `PATCH /vendor-purchase-invoices/{id}`             |
| Count this bill (wave 2)                                                  | From a purchase bill: its batches go onto Stock corrections, and the count names the bill                                                                                                                                                                                                 | `POST /inventory-corrections`                                                                      |
| Sell Estimate (wave 2, parity)                                            | Open / Locked / Converted list, new estimate, add items like Sell (camera, line price, charges), share PDF, throw away. "Turn into a GST bill": one tap checks the estimate, makes the bill and opens Payment; estimate-only stock gets a checklist with billed stock of the same product | `/estimates`, `/estimates/{id}/convert`, `/cart/upsert`, `/inventory/by-ids`, `/invoices/{id}/pdf` |
| Pricing (wave 2, parity)                                                  | Every batch's selling price and MRP; change PTR, MRP, cost, GST rate, sale discount, the batch's rates and which one a bill uses, each where the user's product-edit access allows                                                                                                        | `/inventory/search`, `PUT /inventory/{id}`, `GET` / `PATCH /pricing/{id}`                          |

Invoices, credit notes, debit notes and estimates are shared in the shop's A4 or 3-inch layout
(`printerType` is always sent, so a dot-matrix default never reaches the phone).

Cafe shops (wave 7):

| Where             | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | API                                                                                                                                                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Orders (Sell)     | Cafe, as the desktop's Dine In and Counter. Board: filters All / Needs you / In kitchen / To pay / Paid / Free, Phone only, money to collect, a card per table with each guest's Food and Bill lines, captain and one main button (KOT, Accept & KOT, Check payment, Pay, Served, Return, Free table, Close bill); Guest sheet, captain picker, move to another table, merge guests, close session; sound for new phone orders. Order: guest tabs and + New guest, kitchen note per line, Take away, tickets with stamped Print again, guest phone orders (check a claimed payment, cash + one other mode, edit, reject with reason, move, hand back, ticket and bill as one PDF). Counter: Eat here / Take away, Print KOT, token, open bills, paid bills waiting for food. Quick pay sheet: Cash with change, Online, Send & pay, Share bill, Split / Credit | `/cafe/tables/board`, `/cafe/table-orders*`, `/cafe/table-groups*`, `/cafe/captain-choices`, `/shops/me/sell-catalog`, `/cart/*`, `/cafe/purchases/{id}/kots`, `…/line-note`, `…/print`, `/cafe/kots/{id}/document`, `…/reprint`, `/cafe/counter/*` |
| Menu (Sell)       | Two-column dishes, section and veg chips, a sheet for portions and extras                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `/shops/me/sell-catalog`, `POST /cart/upsert` (`sellableRef`)                                                                                                                                                                                       |
| Menu → Menu       | Owner and managers: sections, dishes, portions, extras, kitchen station, photos, stock items on the menu, prices include GST; a save that clashes with someone else's is put on the latest menu or kept open with the edit. Everyone: Sold out / On sale per dish                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `/shops/me/menu`, `…/availability`, `…/photos`                                                                                                                                                                                                      |
| Menu → Recipes    | Owner and managers: ingredients per dish, portion and extra, "No ingredients to track", Missing recipe filter, suggestions (accept / ignore)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `/cafe/recipes`, `/cafe/recipes/suggestions*`, `/products/suggest`                                                                                                                                                                                  |
| More → Tables     | Tables & QR: add one or many, rename, colour, take or stop phone orders, share a table's order link, new QR code and delete (owner), QR ordering settings (owner; others read)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `/cafe/tables*`, `/cafe/qr-settings`                                                                                                                                                                                                                |
| More → Count      | Owner and managers: count sheet, loss per line, past counts, the report between two counts (shareable as text)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `/cafe/counts/sheet`, `/cafe/counts`, `/cafe/counts/report`                                                                                                                                                                                         |
| More → Throw away | Ingredient, whole amount, reason, note                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `/products/suggest`, `POST /cafe/waste`                                                                                                                                                                                                             |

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

Push notifications (reminders ring in the web app's bell, not on the phone), offline billing. In
selling: changing a line's selling unit (strip / pack), a percent-extra scheme on a line, the choice
of how GST is charged on a delivery charge (the shop's last choice on the computer is used), a
customer's drug licence and PAN, the customer's last prices under a line, and the print layout
choice (the phone shares the shop's A4 or 3-inch layout; dot-matrix printing needs the computer's
print bridge). In returns: an exact return amount before Confirm (the API has no preview; the phone
shows "about" and the server keeps the split's shares) and a return without a bill (the server
needs the bill). In Pricing: rate rules and a rule rate's terms, and SGST and CGST that differ from
each other (the phone sets one GST rate, split in half). On a purchase bill: changing whether line
amounts include GST and how GST was charged on its charges. In Contacts: the online GSTIN lookup, a vendor's business
type, and hand-entered vendor charges or write-offs. In Team and plan: paying inside the app (the
web's payment page opens in the browser), changing a member's role or removing a member, Access
control, WhatsApp Marketing (the web page is a preview with no send), and the Profile tabs other
than Shop. These stay on the computer; see the spec's decisions for why.

Search and products (parity pass) leave these on the computer: the product card layout editor
(the phone's row has fixed fields), regular-expression search, the page-size picker (the list
loads more as it scrolls), a link that reopens a search, printing a barcode sticker, deals
(schemes), item type, pack size, discount-applicable and the purchase discount in Edit details,
emptying one of the shop's own fields such as batch or expiry (the API keeps the old value), and
adding a product to a sell estimate from its page (the estimate editor adds items). Correct stock
opens Stock corrections without the batch filled in. A cafe's ingredient page has no "Add to
order".

Reports and accounting stay read-only on the phone (wave 4). These open the website instead:
manual journal entries and templates, Reverse, Opening balances, chart-of-accounts changes,
Rebuild books, Profit & loss, Balance sheet, GST line-by-line tables, analytics charts and
drill-downs, and MIS full tables. Analytics and accounting have no file export on the server, so
they have no Share.

Staff does on the phone what the website's HR pages do (parity pass): the month register as a list
and a calendar per person, a day's check-in and check-out times with several sessions, approving an
attendance request with corrected times, leave history and the leave each person has left, a
person's shift or own hours, pay changes from a month, bank and PF/ESI details, pairing the
Attendance app by QR, login links, bonuses and deductions on a draft salary, reopening a month, the
salary register with its Excel / PDF file, payslips by email, cancelling an advance, withdrawing a
notice and who has read it, and HR settings (shop hours, shifts, attendance app, holidays from a
pasted list, leave types, pay rules, salary month, salary split, PF / ESI / professional tax,
payslip options, who can do what). Still on the computer: setting the shop's location for the
location check (the phone app has no location module), the payslip sample preview, holiday import
from an Excel file, the full Attendance app privacy note, the live rupee preview of a salary split,
and buying extra staff seats (My Plan). Not anywhere, because the server has no call for it: "Pay
everyone" (no total to pay), changing an advance's monthly cut, sending a notice again, undoing
"Mark as left", deleting a leave type.

Cafe jobs that stay on the computer: printing table QR codes and showing a table's QR picture
(the server draws none; the phone shares the table's order link, and `TableQrCard` has a slot for
the app's QR component), Bluetooth printing to a kitchen printer (tickets and bills are shared as
PDFs), table colour swatches (colours are named), a known customer's balance on a guest phone
order, and the desktop's items dialog (the order opens instead).
