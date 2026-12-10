# Bravion Resources · Commerce Manager demo

An **unofficial**, sample-only fragrance storefront and merchant workspace. Built to demonstrate a simpler version of Bravion’s existing WhatsApp and bank-transfer workflow, not to replace or connect to its website. No affiliation or real sales.

- **Storefront:** search, sort and filter the catalogue, choose a size/condition, build a bag, reserve available stock, and preview a formatted WhatsApp draft with a reference.
- **Merchant workspace:** review sample sales, create or edit pending orders, set an agreed delivery charge, simulate verifying a bank transfer, fulfil or cancel orders, and manage products, variants, restocks and history.
- **Stack:** Next.js App Router (React and TypeScript), Tailwind CSS, and PostgreSQL. No payment processor, bank information, external image fetches, or WhatsApp API.

The shop’s cream, forest green, brass and Playfair Display/DM Sans were taken as design cues from the [existing catalogue](https://bravionresources.com/shop). Seeded listings use representative products and some observed prices, with rewritten descriptions, original illustrative bottle art, and invented counts/decant variants. They are **not current offers, stock or prices**. Only approved artwork should be used in a live project.

## Run locally

1. Install Node.js 22.12+ and use a **dedicated demo PostgreSQL database** (PostgreSQL 15+). PostgreSQL 17 was used to verify the demo. The database need not contain any data or real customer records.
2. Run npm ci. Copy .env.example to .env.local and set DATABASE_URL. Example value: postgresql://postgres:postgres@localhost:5432/commerce_demo. With hosted Postgres, use the provider’s TLS connection string. Set DATABASE_DIRECT_URL separately if you use a pooled URL for the app but want a direct connection for migration.
3. Run npm run db:migrate. Run this on the demo database only. It creates the cm_ tables and indexes, without seeding any shared workspace.
4. Set DEMO_WHATSAPP_NUMBER to the approved test recipient when you want the draft link enabled. Nigerian local or +234 format works. **Never use the business’s real number.** It is server configuration and is not uploaded with this repository. Viewers can see the destination of the generated draft. Blank or malformed values disable the link, not order creation.
5. Run npm run dev and open http://localhost:3000.

## Try the two sides

1. In the collection, add two fragrances. Reserve the demo order and note the order reference. Availability drops immediately when units are held; the physical count has not changed.
2. Open **Merchant workspace** (/merchant) in the **same browser/profile** and click **Enter merchant sandbox**. No password is needed to role-play a merchant in your own isolated sample workspace. This does not grant access to any other browser’s or business’s data.
3. Find the reference in **Orders**, optionally edit the agreed delivery charge, then **Mark as paid** and confirm. The simulated transfer confirmation deducts the reserved items from stock exactly once. Mark **Fulfilled** to complete the order. No transfer or WhatsApp message is sent by the app.
4. In **Inventory**, restock an existing size or create a sample listing. Go back to the collection to see the updated availability. Open a private window or clear the site’s cookies to get a fresh workspace.

## Deploy on Vercel

- Create a separate hosted PostgreSQL database for the demo. [Neon’s pooled connection string](https://neon.com/docs/connect/connection-pooling) is one option for serverless use; a standard hosted PostgreSQL pool is also supported. Do not use a live business database.
- Run npm run db:migrate locally against that hosted demo database with DATABASE_DIRECT_URL or DATABASE_URL. Use the direct connection for migration if your provider recommends it. No migration runs during the Vercel build.
- Import this GitHub repository as a [Next.js project](https://vercel.com/docs/frameworks/full-stack/nextjs). Keep the default output and use npm run build if overriding the Build Command. Use Node 22 or another supported Node version meeting the minimum.
- In Vercel Project Settings add DATABASE_URL and, optionally, DEMO_WHATSAPP_NUMBER to the deployment environments you intend to use. Set APP_ORIGIN only if an external proxy results in a mismatched origin; its value must be the exact origin for that deployment, with no trailing slash. Redeploy after updating env variables.
- Share a test deployment only with the intended audience. The test number can be seen in the WhatsApp link when configured. For anything more than a small client walkthrough, add deployment access protection or service-side rate limiting before publishing. Noindex is not access control.

## Business rules and security

- Quantities, statuses, stock, shipping fees and prices are validated server side. Integer naira is used throughout. A single transaction locks the workspace row before changing orders or inventory. A held unit is unavailable to other pending orders in that workspace, and the database prevents negative on-hand stock. Existing lines retain their quoted product details and prices; newly added lines use current prices.
- Pending orders reserve stock for **30 minutes** by default. Cancellation or timeout releases holds without deducting stock. Expiration is evaluated and logged on the next API access, without a cron dependency. Being marked paid deducts on-hand stock in the same transaction as the status change; repeat confirmation returns the existing result. Paid orders cannot be cancelled by the demo. Fulfilment creates no second deduction.
- Each workspace uses an opaque browser cookie; merchant actions require a separate scoped grant cookie. Both credentials are hashed in the database; cookies are HttpOnly, SameSite Strict, and Secure on deployed HTTPS. Mutations require a same-origin browser request. ID lookups and foreign keys are scoped to the workspace. Browser roles are intentionally simulated; this is **not** production staff authentication.
- Workspaces last **24 hours** by default. A new workspace removes expired workspaces when provisioning; optionally run npm run db:prune periodically against the demo database. Workspace creation has a cap of 200 active sessions by default, but a public deployment still requires traffic and cost protections. Caps and reservation durations are configurable in .env.example.
- Use sample labels only. No production customer details, addresses, proof of transfer, or bank details are needed. Do not use this system for real stock or real bank transfers.

## Reuse

- lib/config.ts: visible brand name, currency, locale, palette, and low-stock threshold.
- lib/seed.ts and public/bottles: change sample products, quantities and assets.
- lib/contracts.ts, lib/commerce.ts, db/schema.sql: shared data shapes and inventory/ordering rules.
- app/page.tsx and app/merchant: customer and merchant interfaces with separately scoped styling. The frontend is intentionally modelled on Bravion’s storefront; review display copy, fonts and CSS when rebranding.

## Verify

Run npm run lint, npm run typecheck and npm run build. For the Postgres integration suite export DATABASE_URL for a disposable migrated database before running npm test; it creates sandbox records and forces one test order to expire. Do not run it against a live database.

For browser tests set the same DATABASE_URL, build first, run npx playwright install chromium and npm run test:e2e. The suite starts the production server, exercises the storefront/dashboard, and intercepts WhatsApp so no message is sent. Set TEST_DEMO_WHATSAPP_NUMBER privately (local Nigerian format) to check the authorised destination instead of the synthetic default. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE when using an existing Chromium binary. CAPTURE_SCREENSHOTS=1 saves captures under docs/.

The demo has no payment integrations, automatic transfer reconciliation, real shipping calculation, true multi-user business accounts, image uploads, webhooks, or real-delivery tracking. WhatsApp delivery itself was not exercised; preview and routing were tested without contacting a recipient.
