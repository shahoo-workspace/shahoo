# DECISIONS

Engineering decisions that later work must not silently reverse. Grouped by area and kept current: when a decision changes, edit it here (and note the change in CHANGELOG) instead of appending a contradicting item. Owner approvals live in [docs/MEMORY.md](docs/MEMORY.md); current state in [docs/STATUS.md](docs/STATUS.md). Rewritten 2026-12-06 from the batch-by-batch list (older wording is in git history); batch-process notes that no longer constrain anything were dropped.

## Data and database

- PostgreSQL is the store's database; PGlite only for local development and tests. A configured PostgreSQL that fails never falls back to PGlite.
- Root migrations under `migrations/` are additive and ordered; an applied migration is never edited. SQL wins if Drizzle drifts, but new tables/constraints are mirrored in `schema.ts`.
- Separate roles: a NOLOGIN schema owner/migrator and a runtime DML role. Admin database credentials never enter the web runtime environment.
- `audit_logs` is append-only: a trigger blocks UPDATE/DELETE/TRUNCATE for every role (migration `0025`) and the runtime role has only SELECT, INSERT. A retention purge must be a reviewed migration that drops the trigger.
- Order/payment/stock state columns and `on_hand >= reserved` are enforced by CHECK constraints (migration `0024`, with a preflight that aborts on invalid legacy data rather than repairing it).
- Demo customers, plaintext passwords, sample orders and sample reviews are never seeded. Demo seeding only inserts missing homepage section types and never overwrites CMS content.

## Money, cart and checkout

- Money is stored as integer IRR; Toman is display only. Percent discounts are rounded down to a whole Toman.
- Prices and sellable stock are always re-read on the server (`isLineSellable`: published product, active variant, active category). The server cart is authoritative; checkout compares the reviewed cart with locked server rows and blocks uncertain changes.
- Unpaid orders increase `reserved` and do not decrease `on_hand`; a verified capture moves `reserved` and `on_hand` once. A stock adjustment cannot go below `reserved`; reserved stock is never clamped to zero (a short release aborts and writes a diagnostic).
- Guest checkout stays on; a guest order holds stock 60 minutes by default (`SHAHOO_GUEST_HOLD_MINUTES`), signed-in customers 24 h (owner decision T11, 2026-12-07).
- Open unpaid held orders are capped per customer or mobile by `SHAHOO_MAX_OPEN_ORDERS` (default 3, range 1–20) under an advisory lock.
- Inventory rows are always locked in variant-id order (checkout, hold release, capture, restock). Checkout retries deadlock/serialization failures (40P01/40001) up to 3 times, then returns a Persian message instead of a 500.
- Expired holds are released by the maintenance worker (and lazily on reads); release is transactional with its audit.
- Coupon `usedCount` changes only at checkout, when an unpaid hold is released, and when a late payment recovers an expired order (it must claim the use again under the same limits, or the payment is left for staff review). An optional per-customer limit (`per_customer_limit`, migration `0026`) counts orders with that coupon by customer id OR delivery mobile, excluding unpaid orders whose hold was released. Orders keep `coupon_id` plus a code snapshot; restore decrements that id; renaming a code does not move the counter. Coupon days are Asia/Tehran calendar days, inclusive.
- `paid` is never a manual button. Cancelling is allowed only for `awaiting_payment`/unpaid orders with no active payment attempt. A verified order is closed by a ledger refund that restocks only while `stock_state` is `captured`; refund totals cannot exceed `total_irr`; `refunded` is not a manual status. Internal refund rows are not money returned by a bank.
- A payment verified late for an expired unpaid order is a fresh sale: every line is re-validated with `isLineSellable` and must have sellable stock; if not, nothing is changed and the verified payment is left for staff review instead of overselling.
- Confirmed revenue counts only payments in `paid`, `verified` or `captured`.

## Payments and SMS

- Payment gateways share one generic layer (`src/server/payments/gateways/`, `gateway-lifecycle.ts`) beside the PayPing path. Real money only with `PAYMENT_LIVE=1`, `NODE_ENV=production` and an https `APP_URL`; the `sandbox` gateway is staff-only and never takes money. `PAYMENT_PROVIDER=mock` is for tests only.
- One active payment attempt per order (partial unique index). Provider verification is persisted before local settlement; local settlement failure is `reconciliation required`, never a claim of atomicity.
- Network/timeout/5xx/ambiguous provider answers are `provider_outcome_unknown`: reconciled against the same attempt, never replaced by a new attempt automatically and never treated as failure. Only documented "not paid" codes mark an attempt failed.
- PayPing specifics: "Already Verified" accepted only for HTTP 409 with `metaData.code=110` and exact reference/amount match; the amount unit must be confirmed with the merchant contract before activation; unknown initiation attempts stay blocked for audited admin review.
- SMS is disabled by default; sandbox uses a mock only; live requires production plus explicit live flags. Timeout/network/5xx send outcomes are unknown and never automatically resent (OTP or order SMS).
- Order SMS uses a transactional outbox (`sms_outbox`): written in the order transaction, delivered by the worker with dedupe and bounded retries. OTP text is never written to `notifications`.

## Authentication and security

- The shared OTP send budget has two lanes: mobiles without an active account may use 60% of it; existing customers may use all of it. Under a flood this can reveal that a number belongs to a customer (it still gets a code while new numbers are refused); that is accepted to keep customer login available.
- Customers sign in only with OTP; the mobile number is the identity and cannot be edited by profile update. Latest-issued OTP wins: a new challenge consumes older unconsumed ones.
- Every customer/admin mutation calls `requireCustomer`/`requireAdmin(permission)` and writes its audit in the same transaction. Guest cart edits use the cart cookie as the credential.
- Admin bootstrap runs only when `SHAHOO_ADMIN_EMAIL` and `SHAHOO_ADMIN_PASSWORD_HASH` are set outside the repo. New permissions are additive; the last active super admin cannot be removed or disabled.
- Admin login throttling is durable in `auth_throttle` (row-locked, lazily expired): account failures (keyed account+IP when the client IP is known) 5 tries → 15-minute lock; IP failures 20 tries → 30-minute lock; busy floods are charged to the IP. Unknown accounts and wrong passwords share one message. A success clears only the account bucket.
- `SHAHOO_TRUST_PROXY=1` only when the reverse proxy overwrites `X-Forwarded-For`; otherwise forwarding headers are ignored.
- The SHAHOO cookie/RBAC path (`src/server/auth/*`) is the only shop authentication. The platform Better Auth scaffold was removed (T06); `VITE_AUTH_ENABLED` survives only as the legacy flag `npm run check:auth` compares, and nothing in the app reads it.
- HSTS is `max-age=31536000` without `includeSubDomains`/`preload` until the owner confirms all subdomains serve HTTPS. CSP uses `frame-ancestors` and a per-request script nonce (no script `unsafe-inline`); external images need `SHAHOO_CSP_IMG_HOSTS`. The app's own HSTS matches the proxies. The IIS template redirects HTTP to HTTPS except the ACME path.

## Content, catalog and SEO

- Product facts are owner-supplied; blank fields stay blank and no claims are synthesized.
- Product galleries link `product_images` to shared `media_assets`; reorder is a full permutation under locks; detaching keeps the shared media.
- Fixed page slugs stay tied to their routes; CMS pages use `/pages/{slug}`, published only, plain-text bodies. CMS never deletes records to hide legacy sections; editor-owned copy wins over seed updates.
- Sitemap/robots/JSON-LD: canonical host from `APP_URL` or the request; no `aggregateRating`; offer prices in IRR.
- Customer account views are customer-scoped, show Persian labels, never raw internal states or staff-only notes. Demographic answers are optional and reported only in aggregate.
- The oil encyclopedia feeds only the oil recommendation engine (GitHub #37); no public encyclopedia pages or generated content in this phase.
- Brand assets, Persian copy and RTL are preserved; no invented trust marks or shipment states.

## Reviewed bootstrap compatibility (2026-12-11)

Ownership bootstrap rejects custom functions and unsupported ownership. The only application-owned function admitted automatically is the exact public, zero-argument, invoker-only PL/pgSQL audit trigger from migration 0025, with matching body and no function configuration. It is transferred to the NOLOGIN migration owner. A known name alone never authorizes transfer; altered-body and privilege-escalation regressions must remain rejected.
