# SHAHOO security reference

Controls, operator steps and gaps for the self-hosted store (Windows VPS + NSSM + Caddy; Docker/IIS templates too). It describes the source, not a certification, pentest or verified host: check on the target. App rate limits are not a WAF or DDoS protection. Run load/abuse tests only on Staging with synthetic data, never on Production without explicit approval. Evidence: [STATUS.md](STATUS.md) and Issues; history: git history (before the 2026-12-06 consolidation).

## 1. Host and network

- **Windows:** `setup-server.ps1 -ConfigureFirewall` only adds *allow* rules for 80/443; confirm everything else (5432, RDP) is blocked or restricted. The app listens on `127.0.0.1:3000`; keep PostgreSQL on loopback.
- **Docker:** the DB is only on the `internal: true` network `shahoo_internal`, and the app runs as non-root `shahoouser` (UID 1001).
- **Windows identities (#23):** the app and Caddy run as NSSM virtual accounts (`NT SERVICE\<name>`). Tasks run as local S4U batch users `ShahooWorker`, `ShahooDbBackup`, `ShahooMediaBackup` and `ShahooMonitor`, never SYSTEM. `prepare-identities.ps1 -Apply` creates them (random passwords, DPAPI-protected in `.env.tasks`) and sets ACLs: code is read/execute only, each role writes only its own `logs\<role>`, the monitor lists but cannot read backups, and NSSM registry parameters exclude other accounts. The operator must still protect parent folders and the Node, PowerShell, NSSM, PostgreSQL and Caddy binaries from non-admin replacement.

## 2. Secrets and environment files

| File | Contents | Readers (plus SYSTEM, Administrators) |
| --- | --- | --- |
| `.env` | runtime settings, runtime `DATABASE_URL`, provider keys, `SHAHOO_ADMIN_*` | app service |
| `.env.admin` | `RESTORE_DATABASE_URL` (DB admin), `APP_DB_USER/PASSWORD`, `MIGRATION_DB_USER`, matching runtime URL | none |
| `.env.worker` | generated: runtime URL, `APP_URL`, payment, SMS and ops-alert keys | `ShahooWorker` |
| `.env.backup` | generated: runtime `DATABASE_URL` only | `ShahooDbBackup` |
| `.env.media` | generated: storage provider and path (no secrets) | `ShahooMediaBackup` |
| `.env.monitor` | host-alert settings, no DB credentials | `ShahooMonitor` |
| `.env.tasks` | DPAPI-protected task passwords | none |

- Run `protect-admin-env.ps1 -EnvFile .env.admin` (and `.env.monitor`) before bootstrap/restore: Administrators owner, no inheritance, SYSTEM + Administrators only, no reparse points.
- Readers fail closed on bad ACLs, duplicate keys, placeholders, admin and runtime URLs that differ in database or share a role, or an admin file given to the runtime or monitor reader.
- Task files do not self-refresh: after changing values, stop services, disable `SHAHOO_*` tasks and re-run `prepare-identities.ps1` (unrelated `.env*` files make it fail).
- Never print or commit these files, hashes or connection strings. On Windows copy `.env.windows.example`, not the Docker template.

## 3. Database roles and grants

`scripts/init-db.sql` (run by `bootstrap-db.ps1 -EnvFile .env.admin`) enforces three distinct identities:

- **Administrator:** used only via `.env.admin`. `create-database.ps1` accepts only a local host.
- **Migration owner** (`shahoo_migrator`): `NOLOGIN`, no superuser/createdb/createrole/replication/bypassrls. Owns the database, `public`, all tables and `_migrations`. `migrate-db.ps1` uses `SET ROLE` and clears credentials afterwards.
- **Runtime login:** not a superuser, with no CREATE/TEMP rights. It has DML on app tables (including future ones, via default privileges), `SELECT` only on `_migrations` and materialized views, and `SELECT, INSERT` only on `audit_logs`.
- `PUBLIC` loses table, sequence and schema-CREATE rights. Bootstrap refuses inherited memberships and unexpected runtime-owned objects.
- **Append-only audit (#14, `0025`):** triggers reject `UPDATE`/`DELETE`/`TRUNCATE` on `audit_logs` for every role (42501), and non-owner privileges are revoked. A retention purge needs a reviewed migration dropping the trigger. The owner or a superuser can still drop it: this guards against the app, not a DBA.
- Production needs `DATABASE_URL` (no PGlite fallback). The build never migrates; production migration needs `SHAHOO_ALLOW_PRODUCTION_MIGRATE=1`, set only inside the helper process.

## 4. Authentication and sessions

### 4.1 Customer OTP
<a id="otp-threat-model-and-bounded-send-budget--2026-12-01"></a>

- Codes are 6 random digits (Persian and Arabic digits are normalized), stored as scrypt `s2` hashes. Each expires after 2 min, allows 5 attempts and is single-use.
- **Send limits:** per mobile 5 per 15 min with a 60 s cooldown; per IP 20 per 30 min; per network (IPv4 /24, IPv6 /64) 60 per 30 min; shared across all identities (including no-IP requests) 50 per 15 min and 500 per 24 h (`SHAHOO_OTP_BURST_MAX`, `SHAHOO_OTP_DAY_MAX`). Mobiles without an active account may use only 60% of each shared budget, so a flood of random numbers cannot lock existing customers out.
- Buckets lock in fixed order in one transaction; refusals consume nothing; failed or unknown deliveries keep their reservation.
- **Verify limits:** 12 per mobile and 60 per IP per 30 min (guess bound about 12/10^6 per mobile). Windows are fixed, not rolling.
- New, active and suspended accounts get the same reply (body parity, not constant time). Blocked accounts get no SMS.
- Plaintext echo only outside production, with `ECHO_OTP=1` and no SMS provider.
- `otp.send_budget_alert` audit rows at 80%/100% of each shared window are **not** delivered alerts.

<a id="estimated-sms-reservation-budget-and-adapter-alignment--issues-3018-2026-12-03"></a>
**Optional SMS spend guard (#30/#18):** `SHAHOO_SMS_ESTIMATED_SEND_IRR` (per send) and `SHAHOO_SMS_RESERVATION_BUDGET_IRR` (per 24 h window from the first reservation), integers 1–2³¹−1, estimate ≤ allowance. Blank disables it; partial or invalid values block sends. Reservations are estimates, never re-priced; warning and cap crossings write redacted audit rows. Before enabling, verify worst-case pricing, set provider billing caps, and deploy the same policy with budget-capable code to **all** writers.

### 4.2 Admin passwords
<a id="versioned-admin-passwords--issue-78"></a>

- New hashes are `s3`: scrypt N=32768, r=8, p=3 (`admin-password.mjs`); legacy `s2` (N=16384, r=8, p=1) still verifies. Only bounded formats parse; comparison is timing-safe; unknown accounts hit a padding hash.
- Passwords are 10–200 characters. At most 2 KDF operations run per process (no queue); a busy rejection is retryable, not a failure.
- Hash with `node scripts/hash-admin-password.mjs --stdin`, never with the password in argv; the hash is secret too. `SHAHOO_ADMIN_ROTATE=1` and `SHAHOO_ADMIN_RECOVER=1` are explicit opt-ins.
- Hashes are never rewritten automatically; legacy ones keep their weaker cost until rotated. **Rollback:** pre-`s3` binaries cannot verify `s3`, so keep an `s3`-capable rollback build and never restore an older credential snapshot.

### 4.3 Admin login throttling (`src/lib/login-throttle.ts`)

- **Account bucket** keyed by **account + client IP** (#12): 5 failures in 15 min lock that pair for 15 min, so another network cannot lock the owner out. With no usable IP it falls back to account-only, which is a global lock, so proxy trust (5.3) is part of this control.
- **IP bucket:** 20 failures in 30 min lock the IP for 30 min. KDF-busy rejections are charged to the IP bucket only.
- From the 3rd failure, responses are delayed up to 4 s. Each window writes at most 3 failure audit rows plus 1 lock row. Success clears only the account bucket. All failures return one message. These are DB limits, not edge rate limiting.

### 4.4 Sessions and cookies

- Tokens are 32 random bytes; only their SHA-256 is stored. Each request checks revocation, expiry and account status.
- Cookies `shahoo_admin` (60 min idle via `SHAHOO_ADMIN_IDLE_MINUTES`, 12 h absolute), `shahoo_customer` (30 d), `shahoo_cart` and `shahoo_receipts` are `HttpOnly`, `SameSite=Lax`, and `Secure` in production. SameSite=Lax is the CSRF defence; there is no CSRF token.
- Logout revokes the session; `admins.write` can revoke another admin's sessions. Password rotation or recovery (`SHAHOO_ADMIN_ROTATE`/`SHAHOO_ADMIN_RECOVER`) revokes all of that admin's sessions. There is **no MFA** (T10). Authorization is server-side `requireAdmin(permission)`.

## 5. HTTP edge

### 5.1 Caddy (supported edge)
<a id="proxy-trust-and-ip-identity--2026-12-03"></a>

- Automatic HTTPS with redirect, and `admin off`.
- Headers (overwriting the app's): HSTS `max-age=31536000`, `nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`; `Server` removed.
- **HSTS deliberately omits `includeSubDomains` and `preload`** (owner decision). Add them only once every subdomain serves HTTPS, because preload is effectively irreversible.
- `X-Forwarded-For` and `X-Real-IP` are overwritten with the peer address, `X-Forwarded-Proto` with the scheme, and client `Forwarded` headers are removed. This is a direct-edge contract: a CDN in front needs a separately verified design.
- JSON access logs (50 MB × 5) contain client IPs, which are personal data.

### 5.2 IIS template (`web.config`, optional, not executed on real IIS)

- HTTPS goes to `127.0.0.1:3000` with IP headers from `REMOTE_ADDR`, `X-Forwarded-Proto: https`, `Forwarded` cleared. HTTP gets a 301 to HTTPS except `/.well-known/acme-challenge/`.
- HSTS `max-age=31536000` on TLS responses only. Other headers come from the app (no `X-Frame-Options`; CSP `frame-ancestors` applies).
- **Operator steps:** allow only the server variables `HTTP_X_FORWARDED_FOR`, `HTTP_X_REAL_IP`, `HTTP_X_FORWARDED_PROTO` and `HTTP_FORWARDED` (`web.config` cannot grant itself this). Install URL Rewrite 2.1 and ARR, set the TLS bindings, keep Node on loopback, and test forged headers before enabling proxy trust. If TLS terminates in front of IIS, design that topology separately.

### 5.3 Proxy trust (`SHAHOO_TRUST_PROXY`)

- Set `SHAHOO_TRUST_PROXY=1` only behind the edges above with the app port unreachable; the first `X-Forwarded-For` value is then used (no chains). Otherwise only the socket address counts.
- IPs are strictly validated and canonicalized (IPv4-mapped IPv6 becomes IPv4); invalid, scoped, port or CIDR input means "no IP". No DNS lookups.

### 5.4 App headers and CSP (`src/lib/security-headers.ts`)

Unless already set, the app (`server/middleware/security-headers.ts`) adds `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (also disabling `payment` and `usb`, same as Caddy), HSTS `max-age=31536000` on HTTPS URLs, and always sets:

`default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; img-src 'self' data: blob: [SHAHOO_CSP_IMG_HOSTS]; font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'nonce-<per request>'; connect-src 'self'`

The middleware creates a fresh nonce per request and passes it to SSR on the request header `x-shahoo-csp-nonce` (any client value is overwritten); every inline bootstrap script carries it, for 200 and error pages alike. There is no `script-src 'unsafe-inline'`. Images load only from this origin (uploads and S3 objects are served through `/media`) unless `SHAHOO_CSP_IMG_HOSTS` lists extra https hosts — set it before using external https banner/media URLs in the CMS, or those images are blocked. `style-src 'unsafe-inline'` remains for React style attributes. The relaxed dev CSP (Vite HMR `ws:`/`wss:`, `unsafe-eval`) needs `ALLOW_DEV_CSP=1` and never applies in production; no third-party preview host is allowed to frame the site.

### 5.5 Vercel Preview (legacy)
<a id="preview-waf-canary--issue-35-2026-12-05"></a><a id="bounded-hosted-health-profile--issue-35-2026-12-04"></a>

Firewall REST writes go live immediately, so read the active config before and after every change. The log-only rule `rule_shahoo_preview_health_observation_qVRIfl` (preview, one host, `GET /api/health`) remains; when that Preview is retired, remove only that rule. The offline validators `scripts/preview-firewall-canary.mjs` and `scripts/staging-health-probe.mjs` refuse Production. Send at most 20 GETs with no retries or bypass tokens, and leave no deny rule. None of this protects the VPS (#35).

## 6. Application controls
<a id="opt-in-guest-reservation-policy--issue-31-2026-12-03"></a>

- **Server pricing:** integer IRR totals computed on the server; the client's `cartExpectation` is only compared (mismatch rejects). Coupons round to whole toman.
- **Idempotency:** UUID `idempotencyKey`, unique on `orders`; a replay returns the original order after an ownership check.
- **Stock:** conditional updates in variant-id order, up to 3 retries on 40P01/40001; inventory changes log before/after.
- **Open-order cap (#7):** `SHAHOO_MAX_OPEN_ORDERS` (1–20, default 3) caps unpaid stock-holding orders per customer/mobile (advisory lock). Not an anti-bot control against rotating mobiles.
- **Guest checkout:** 20 per IP and 3 per cart per 15 min (cart-derived fallback without an IP). `SHAHOO_GUEST_CHECKOUT_MODE` is `guest` or `login-required`; `SHAHOO_GUEST_HOLD_MINUTES` is 1–1440 (default 60, owner decision T11) and applies to new guest orders; signed-in customers keep 24 h. Invalid values block new guest orders. Deploy to every writer before setting these; blank restores defaults. Rotating IP and cart still defeats the counters, but a guest hold now lasts only an hour (T11).
- **Uploads:** `requireAdmin("content.write")`; body capped at 4 MiB + 64 KiB while streaming. Type comes from magic bytes. JPEG and PNG are re-encoded without metadata, GIF is parsed and LZW-checked, and WebP is rejected. Limits: 4096 px edge, 24 MiB decoded. Names are UUIDs, media is served with `nosniff`, and backing reads are capped at 28 MiB + 64 KiB. Local storage in production needs `ALLOW_LOCAL_STORAGE=true`. Cross-site requests are refused: `Sec-Fetch-Site` must be `same-origin`, or, without it, the `Origin` host must equal the request host (`X-Forwarded-Host` only with `SHAHOO_TRUST_PROXY=1`); a request with neither header is refused.
- **`/api/health`:** one DB probe per process, 2 s deadline (slot held until the query settles), 250 ms failure backoff, fixed-text logs. A cold DB may give 503; never infer payment state from health. Per-process only, not an edge budget.

## 7. Payments and SMS gating

Resolution fails closed (bad config means no payment/SMS, never a fallback provider). Going live needs explicit owner approval.

- **Zarinpal/Zibal real money** needs `NODE_ENV=production`, `PAYMENT_LIVE=1` and a valid merchant ID. Sandboxes use `ZARINPAL_SANDBOX=1` or `ZIBAL_MERCHANT=zibal`.
- **PayPing** needs production, `PAYMENT_PROVIDER=payping`, `PAYPING_LIVE=1`, an API key, and `PAYPING_RETURN_URL` equal to `<APP_URL>/api/payment/payping/callback`.
- **Callback URLs** come only from `APP_URL` and must be HTTPS, except for sandboxes and localhost.
- **Sandbox gateway:** HMAC callbacks with a 32+ character `PAYMENT_SANDBOX_SECRET`; only `orders.write` admins decide. Production needs `PAYMENT_SANDBOX_ALLOW_PRODUCTION=1`: **never** set it on the live store. Mock payment/SMS are refused in production.
- **Payment safety:** only the gateway's `verify` with the same amount marks an order paid. One active attempt per order (unique index). Timeouts, 5xx and unreadable responses become `provider_outcome_unknown`, never failed; the worker reconciles every 5 min. In-flight attempts survive a `PAYMENT_PROVIDER` change while their keys remain.
- **SMS live sending** needs production, `SMS_MODE=live`, `SMS_LIVE=1`, `SMS_PROVIDER` and that provider's credentials. `sms_delivery_unknown` is never auto-retried. Order SMS goes through the transactional `sms_outbox`.

## 8. Logging, audit and privacy
<a id="fixed-error-diagnostics--issue-35-2026-12-03"></a><a id="readiness-resource-and-log-boundary--issue-35-2026-12-03"></a>

- Never log passwords, OTPs, hashes, connection strings, customer data or provider payloads; never return raw exceptions.
- Catalog mutation, Torob feed and readiness log a fixed event plus correlation reference only (driver errors can hold SQL parameters). Debug with synthetic fixtures. Not a global logger or old-log scrub.
- `audit_logs` covers logins, logouts and lockouts (masked identifiers), roles and sessions, catalog/CMS/media/coupons/shipping/settings, inventory, orders, payments and OTP outcomes.
- Host log retention, access and alert delivery are unverified.

## 9. Backups and restore

See [BACKUP_RESTORE_RUNBOOK.md](BACKUP_RESTORE_RUNBOOK.md).

- `pg_dump` validated by `pg_restore --list`, plus media archives, with age rotation; on Windows under task accounts, DB backup with the runtime credential only.
- **Not implemented:** encryption, off-site copies, WAL/PITR and roles/globals backup. RPO 15 min and RTO 4 h are targets only.
- Restore never deletes `audit_logs` rows (it uses a new or scratch database). Never add `TRUNCATE`, `DELETE` or `--data-only` into a populated `audit_logs`.
- After any restore check `has_table_privilege('<runtime>','public.audit_logs','UPDATE')` is false (both restore paths revoke it), and verify the `audit_logs_*` triggers and `0024` CHECKs.

## 10. Open security gaps

IDs are [STATUS.md](STATUS.md) work-queue items; GH = GitHub Issue.

| Ref | Gap |
| --- | --- |
| — | Admin login has no MFA (owner decision 2026-12-07: not needed for now). |
| T14 | Backups stay on the same disk, unencrypted. |
| GH #18 | OTP: no CAPTCHA by owner decision (2026-12-07); a random-number flood can still block new sign-ups for a day. Billing caps, live activation and alert delivery unverified. |
| T16 (GH #35) | App side done: per-IP and per-network request budget for search, pages, server functions and media (`SHAHOO_RATE_LIMIT*`, 429 + `Retry-After`). Still open (owner): an upstream WAF/CDN or host network filter for volumetric DDoS and bots, a shared limit if more than one app process ever runs, and a Staging load test to measure capacity and tune `SHAHOO_RATE_LIMIT_SCALE`. |
| T13, T15 (GH #23, #16, #28) | Host ACL acceptance, VPS reboot and restore drill, and IIS/ARR execution are pending. |
| T11 (GH #31) | Guest-hold policy is not activated; rotating IP and cart defeats the counters. |
| T36 (GH #36) | License, notices and asset rights undecided (`private: true` is not a license). |
