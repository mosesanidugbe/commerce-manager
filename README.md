# Orderfen

**From chat to confirmed.** Orderfen gives WhatsApp sellers a live view of what’s available and a single workspace for orders, stock and manual bank-transfer confirmations.

This branch is a local, sample-only product showcase. **Koru & Spool** is a fictional craft-supply merchant. Its prices, customer labels, orders and stock counts are invented. The product illustrations and the Orderfen mark were created for this project and are served locally.

## What it does

- **Shop:** Browse, search, sort and filter the catalogue. Choose variants, build a multi-item bag, reserve available stock and open a formatted WhatsApp draft with an order reference.
- **Orders:** Find a reservation or create an order manually, edit the agreed details, simulate verifying a transfer, then fulfil or cancel it.
- **Inventory:** Add, edit and archive products and variants, restock, see low or out-of-stock items, and review sales and stock history.
- **Stack:** Next.js App Router, React, TypeScript, Tailwind and PostgreSQL. No paid integrations, payment processor, WhatsApp API, or externally fetched images.

## Run locally

1. Install Node.js 22.12+ and PostgreSQL 15+. Use a **new, dedicated database** for Orderfen sample workspaces. Do not point this branch at an existing demo or a real merchant database.
2. Run `npm ci`. Copy `.env.example` to `.env.local` and set `DATABASE_URL`, e.g. `postgresql://postgres:postgres@localhost:5432/orderfen_demo`. For a pooled URL, `DATABASE_DIRECT_URL` can optionally point migration and prune scripts at a direct connection.
3. Run `npm run db:migrate`. It creates the existing `cm_` tables and indexes; a private sample workspace is seeded when a browser enters for the first time.
4. Leave `DEMO_WHATSAPP_NUMBER` blank to disable the draft link. To try the link, use only an authorised test recipient in Nigerian local or +234 format. The recipient is visible in the generated URL. Never put a live merchant number or real customer information in sample data.
5. Run `npm run dev` and open `http://localhost:3000`.

## Try the customer-to-merchant flow

1. Add a **Weft Starter Kit** and **Field Shears** to the bag. Reserve the demo order. Available stock drops when a unit is held; on-hand stock has not changed.
2. Open **Merchant workspace** (`/merchant`) in the **same browser/profile** and select **Enter merchant sandbox**. A private window opens a separate sample workspace.
3. Find the reference in **Orders** and optionally edit the agreed delivery charge. Choose **Mark as paid** and confirm the simulation. Stock is deducted once. Mark the order fulfilled to finish without a second deduction.
4. In **Inventory**, restock the sold-out **Moss Ribbon** and return to the shop to see availability update. This changes sample stock, not real inventory.

## Adapt it for another merchant

- `lib/config.ts`: product name and mark separate from the merchant name, display copy, palette, currency, locale, timezone, low-stock threshold, variant condition labels, and local image picker. The sample defaults to NGN, Lagos time and Nigerian WhatsApp recipients.
- `lib/seed.ts` and `public/products/`: change sample items and original product illustrations. Ship any new illustrated assets locally; merchant image URLs are restricted to local SVG paths in that directory.
- The existing API/database keys `family` and `size` display as collection and variant. Stable stored condition values `new`, `pre-loved`, and `decant` display as New, Reclaimed and Sample pack via configuration. No schema rewrite is needed.
- `lib/commerce.ts`, `lib/session.ts` and `db/schema.sql`: reservation, payment, scoping and inventory safeguards. Leave those rules in place when reskinning.

## Demo safety and production boundary

- Pending orders reserve stock for 30 minutes by default. Cancelling or expiring one releases it. Expiry is recorded on the next workspace access; it does not need a scheduled worker.
- The server locks the workspace row for order and inventory writes. Stock cannot go negative; past order lines keep their quoted price; repeat payment confirmation does not double-deduct.
- Each browser has a separate sandbox with opaque HttpOnly cookies and an explicit merchant grant. Tokens are hashed; mutations are same-origin, and database rows and relations are scoped by workspace. HTTPS cookies are Secure. Sandbox entry is role simulation, **not** production staff authentication.
- A workspace lasts 24 hours by default. The sample workspace cap, retention and hold times are configurable. Run `npm run db:prune` only against a dedicated demo database.
- No real money moves and no message is sent by the application. It opens a draft only. No automatic transfer reconciliation, customer database, image uploads or shipping integration.
- Automated Vercel Git deployments are disabled in `vercel.json` for this review branch. Nothing needs to be hosted to run, test or record it. Before a real merchant rollout, plan production authentication, shared merchant inventory (rather than per-browser sandbox stock), data migration/backups, traffic protection, and separately agreed hosting. Noindex is not access control.

## Verify

```sh
npm run lint
npm run typecheck
npm run build
# Export DATABASE_URL for a disposable, migrated PostgreSQL database.
npm test
npx playwright install chromium
npm run test:e2e
```

Browser tests run the production server at localhost and cover desktop and emulated Android. WhatsApp navigation is intercepted; the tests never send a message. Set `CAPTURE_SCREENSHOTS=1` to save images under `docs/`. `PLAYWRIGHT_CHROMIUM_EXECUTABLE` can point at an existing Chromium binary.
