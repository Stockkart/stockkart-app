# StockKart (shop app)

The phone app for shop owners and counter staff. It does the daily counter work on the phone and
leaves setup, bulk entry and reports to the web app.

| Tab                       | What it does                                                                                                                                               | API                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Home                      | Sales, bills and average bill today, change from yesterday, last 7 days, low stock                                                                         | `GET /dashboard`                                                       |
| Sell                      | Camera scan or search, bill with − / +, customer, Cash / UPI / Credit, share invoice PDF                                                                   | `/inventory/search`, `/cart/*`, `/invoices/{id}/pdf`                   |
| Products                  | Search by name, company or barcode; stock, prices, batch, expiry, HSN, GST                                                                                 | `/inventory/search`, `GET /inventory/{id}`                             |
| Credit                    | Customers who owe, their entries, record a payment                                                                                                         | `/credit/accounts`, `/credit/settlement`                               |
| More                      | Switch shop, theme, sign out, every web page the phone does not do (opens the browser)                                                                     | `/users/me/shops`, `/users/me/active-shop`                             |
| More → Customers          | Search, detail with what they owe, Sell to this customer, new / edit                                                                                       | `/customers`, `/credit/accounts`                                       |
| More → Vendors            | Search, All / You owe, detail with recent entries, Pay vendor, new / edit                                                                                  | `/vendors`, `/credit/accounts`, `/credit/settlement`                   |
| More → Reminders          | To do / Done / All, expiry summary, mark done, remind me again, new / edit                                                                                 | `/reminders/*`                                                         |
| More → Low stock          | Products at or below their alert level, critical first, Set alert                                                                                          | `/inventory/low-stock`, `PUT /inventory/{id}`                          |
| More → Team               | People (role in this shop, workers apart); owner only: invite someone, invites sent, join requests with Approve / Reject                                   | `/shops/{id}/users`, `/shops/{id}/invitations`, `/shops/join-requests` |
| More → My Invitations     | Invitations sent to me, Accept (also on the shop picker)                                                                                                   | `/users/invitations`, `/invitations/{id}/accept`                       |
| More → My Plan            | Current plan, this month's usage, what the plan includes, plan cards; paying opens the web's payment page in the browser; a plan-expired refusal offers it | `/plans/shop/status`, `/plans`, `/plans/shop/entitlements`             |
| More → Referrals & Wallet | Referral code with Share invite link, rewards, wallet balance and activity                                                                                 | `/referrals/me`, `/referrals/rewards`, `/plans/shop/wallet`            |
| More → Profile            | Shop details; the owner edits tagline and address                                                                                                          | `GET` / `PATCH /shops/active-shop`                                     |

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

Push notifications (reminders ring in the web app's bell, not on the phone), offline billing, split
payments, price or discount changes on a bill line, cafe billing, returns, history. In Contacts: the
online GSTIN lookup, a vendor's business type, and hand-entered vendor charges or write-offs stay on
the computer. In Team and plan: paying inside the app (the web's payment page opens in
the browser), changing a member's role or removing a member, Access control, WhatsApp Marketing
(the web page is a preview with no send), and the Profile tabs other than Shop stay on the
computer. See the spec's decisions for why.
