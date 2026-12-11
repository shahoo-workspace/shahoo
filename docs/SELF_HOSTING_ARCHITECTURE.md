# SHAHOO — Self-Hosting Architecture and Configuration Reference

How the self-hosted store is put together and every setting it reads. Step-by-step installation: [Windows VPS (supported)](WINDOWS_SERVER_DEPLOYMENT.md) or [Docker/Linux](VPS_DEPLOYMENT.md). Recovery: [BACKUP_RESTORE_RUNBOOK.md](BACKUP_RESTORE_RUNBOOK.md). Go-live gates: [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md).

> The store was earlier hosted on Vercel with Neon PostgreSQL. Self-hosting uses the Nitro `node-server` build and a local PostgreSQL 16; nothing in this document depends on Vercel or Neon.

**Verification boundary:** this describes the intended topology. The Dockerfile/Compose stack and the native Windows scripts are exercised only on disposable CI/local infrastructure. A real host still needs an image build or native build, a migration run, app/worker health checks, HTTPS issuance and a restore drill before cutover (see [section 9](#9-not-verified-on-a-real-host)).

## 1. Components and topology

```mermaid
flowchart TD
    User["Browser (HTTPS)"] -->|443 / 80 redirect| Proxy["Caddy 2: TLS, headers, reverse proxy"]
    Proxy -->|:3000| App["App: Node 22 + Nitro node-server"]
    App -->|SQL :5432| DB[("PostgreSQL 16 — never published")]
    Worker["Worker: every 5 min"] -->|SQL :5432| DB
    App --> Media[("Media: local volume/directory or S3")]
    DB -.->|logical dumps| Backups[("Backups — copy off-host")]
    Media -.->|archives| Backups
```

| Component | Docker/Linux (`docker-compose.yml`) | Windows native |
| --- | --- | --- |
| Proxy | `proxy` (caddy:2-alpine, `Caddyfile`), ports 80/443/443-udp | Caddy service under NSSM (`Caddyfile.windows`), `NT SERVICE\Caddy` |
| App | `app` (`shahoo-app` image, user `shahoouser` UID 1001), networks internal + public | `ShahooStore` NSSM service, `NT SERVICE\ShahooStore`, bound to `127.0.0.1:3000` |
| Worker | `worker` running `scripts/worker-loop.sh` | Task `SHAHOO_Release_Expired_Holds` as `ShahooWorker` |
| Database | `db` (postgres:16-alpine) on internal-only network `shahoo_internal` | PostgreSQL 16 listening on 127.0.0.1 |
| Migrations | profile-only `migrate` service | `scripts/windows/migrate-db.ps1` |
| Media | volume `shahoo_media_data` → `/app/storage/media` | absolute directory, e.g. `C:\shahoo-data\media` |
| Backups | `scripts/linux/backup-*.sh` → `/opt/shahoo/backups` | tasks → `C:\shahoo-backups` |
| Monitoring | `scripts/linux/monitor-health.sh` (cron) | Task `SHAHOO_Health_Monitor_5min` |

The **worker** (`scripts/release-expired-holds.mjs`) on each run: releases expired inventory holds, marks expired PayPing payment deadlines for reconciliation, reconciles unknown Zarinpal/Zibal/sandbox gateway attempts, records reconciliation diagnostics, delivers optional ops-alert webhooks and delivers queued `sms_outbox` order SMS. Holds are released even if no customer visits the store. Docker writes a heartbeat to `WORKER_HEARTBEAT_FILE` and its health check fails when it is stale; Windows writes `logs\worker\worker-heartbeat` and the monitor alerts after 14 minutes.

## 2. Security boundaries

1. PostgreSQL port 5432 is never published: Docker keeps it on the internal network; Windows binds it to 127.0.0.1 and the firewall keeps it closed.
2. The app and worker run as non-root/non-SYSTEM identities with only the database DML role (section 5). Administrative and migration credentials never reach them.
3. No secret lives in the repository or the image; values come from protected environment files at run time. Templates (`.env*.example`) contain placeholders only.
4. Only the reverse proxy may set client IP/scheme. `SHAHOO_TRUST_PROXY=1` is safe only when the proxy overwrites `X-Forwarded-For` (both supplied Caddyfiles and `web.config` do).
5. Logs avoid card data, passwords and OTP values; host monitor and alert credentials are kept separate from database credentials.

## 3. Build and run

| Command | Effect |
| --- | --- |
| `npm ci` | install exactly from `package-lock.json` |
| `npm run build:windows` / `npm run build:self-hosted` | build with `NITRO_PRESET=node-server` (both run `scripts/build-windows.mjs`; the Dockerfile uses `build:self-hosted`) |
| `npm run build` | builds with `NITRO_PRESET` if set, **otherwise the legacy `vercel` preset** — do not use it for self-hosting |
| `node .output/server/index.mjs` (`npm run start:windows`) | start the built server; `PORT`/`HOST` select the bind address |
| `npm run db:migrate` | run `scripts/migrate.mjs` (section 6); never run by build |
| `npm run maintenance:release-expired-holds` | one worker cycle |
| `npm run dev` | local preview only: sets `ALLOW_DEV_CSP=1 SEED_DEMO=1 ECHO_OTP=1`; never on a server |

Readiness: `GET /api/health?type=ready` (checks the database). Without `DATABASE_URL`, non-production runs use embedded PGlite; production refuses to start and a failed PostgreSQL connection never falls back to PGlite.

## 4. Provider abstraction

- **Database:** Drizzle ORM over the standard `pg` driver; any PostgreSQL 16 works.
- **Media:** `src/server/media/` selects local disk or an S3-compatible bucket (AWS Signature V4; e.g. MinIO, R2, ArvanCloud, Neon object storage) by configuration only. Uploads go through the authenticated admin path, are sanitized, then stored with a provider-qualified database record. Back up the bucket and the database together; the local media scripts refuse `STORAGE_PROVIDER=s3`.
- **Payments:** exactly one gateway is active (`PAYMENT_PROVIDER`). PayPing has its own durable `payment_attempts` flow; Zarinpal, Zibal and the staff-only `sandbox` gateway share the gateway layer. Blank provider means "unpaid order" checkout only. All are fail-closed and disabled until verified ([PAYMENT_AND_SMS_INTEGRATION.md](PAYMENT_AND_SMS_INTEGRATION.md), [PAYPING_CONFIGURATION_CHECKLIST.md](PAYMENT_AND_SMS_INTEGRATION.md)).
- **SMS:** adapters for SMS.ir, Kavenegar, Melipayamak and IPPanel/Faraz. Order SMS are written to `sms_outbox` in the same transaction and sent by the worker.
- Prices are stored as integer IRR and shown in Toman. Shipping and tracking are manual. A recorded refund/return is a ledger entry, not a bank transfer.

## 5. Database role separation

| Role | Variable (default) | Privileges | Used by |
| --- | --- | --- | --- |
| Bootstrap administrator | `POSTGRES_USER` (`shahoo_admin`) in Docker; user of `RESTORE_DATABASE_URL` on Windows | superuser on its cluster | bootstrap, migration (then `SET ROLE`), backup in Docker, restore |
| Schema owner | `MIGRATION_DB_USER` (`shahoo_migrator`) | **NOLOGIN**, unprivileged; owns database, `public` schema and all objects | assumed via `MIGRATION_DB_ROLE` only during migration/restore |
| Runtime | `APP_DB_USER` (`shahoo_app`) | `CONNECT`; SELECT/INSERT/UPDATE/DELETE on tables and USAGE/SELECT on sequences, except `audit_logs` (SELECT, INSERT) and `_migrations` (SELECT) | app, worker, Windows DB backup |

The runtime role cannot create objects or temp tables, change schema, truncate, switch to the owner or write the migration ledger. `scripts/init-db.sql` (Docker: first start of an empty volume; Windows: `bootstrap-db.ps1`) creates both roles and converts ownership atomically under an advisory lock. It rejects a superuser runtime role, a privileged/LOGIN owner, inherited memberships and runtime-owned custom schemas/functions/extensions/types for explicit DBA review. It does not use cluster-wide `REASSIGN OWNED`; PUBLIC grants in `public` are revoked deliberately. Roles are cluster-wide: use distinct names per installation. Migration `0025` adds triggers that block UPDATE/DELETE/TRUNCATE on `audit_logs` for every role, including the owner.

Docker order — build, database, approved migration, then writers. The `migrate` service is profile-only and admin credentials are never passed to app/worker:

```sh
docker compose build app
docker compose up -d db
# Only after approval of the exact destination and migration plan:
SHAHOO_ALLOW_PRODUCTION_MIGRATE=1 docker compose --profile maintenance run --rm -T migrate
docker compose up -d app worker
```

Existing Docker volume (the init script does not rerun on a populated volume): take and validate a backup, stop writers, review ownership/memberships/extensions, record database and role names, never delete the volume, then run `scripts/init-db.sql` as the administrator against that database. It preserves data and migration records. Protect the Compose `.env` — it holds bootstrap credentials.

## 6. Migrations

- `scripts/migrate.mjs` reads only root `migrations/*.sql` (no subdirectories), applies pending files in name order, each in its own transaction recorded in `_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ)`, and holds an advisory lock so two migrators cannot overlap. With `MIGRATION_DB_ROLE` set it first runs `SET ROLE` to the owner.
- Guard: `DATABASE_URL` is always required; with `NODE_ENV=production` it also requires `SHAHOO_ALLOW_PRODUCTION_MIGRATE=1`. Unset it afterwards.
- Current inventory: 24 files, `0002`–`0025`. Operationally relevant: `0021` (scalar CHECKs, NOWAIT locks), `0022` (optional notification delivery table), `0023` (`sms_outbox`), `0024` (indexes + order/inventory CHECKs with an aborting preflight), `0025` (append-only `audit_logs`).
- `0024` preflight raises SQLSTATE 23514 `0024 preflight blocked: …` on legacy rows with unknown status/payment status/stock state or `reserved > on_hand`, without changing data. Keep writers stopped and resolve the rows through an owner-reviewed plan; never edit a migration or forge the ledger. Pre-check queries: [runbook §8](BACKUP_RESTORE_RUNBOOK.md#8-migration-and-ledger-checks).
- Commands: Docker `migrate` service (above); Windows `scripts\windows\migrate-db.ps1`; other native hosts `NODE_ENV=production SHAHOO_ALLOW_PRODUCTION_MIGRATE=1 MIGRATION_DB_ROLE=shahoo_migrator DATABASE_URL=<admin URL> npm run db:migrate` from a protected operator shell.
- Base seed (permissions, SMS templates, logo, base settings) runs on first use. Demo catalog/coupons load only outside production with `SEED_DEMO=1`.

## 7. Environment variable reference

`.env.example` (development), `.env.production.example` (Docker/native Linux), `.env.windows*.example` (Windows) are the templates. Column **D/W**: forwarded to the app by `docker-compose.yml` (D) / accepted by the Windows runtime allowlist (W). Keys not marked D are ignored in Docker unless you add them to the compose file; keys not marked W are dropped on Windows. Worker keys: Docker `worker` service, Windows `.env.worker`.

**Core and network**

| Variable | D/W | Values and rules |
| --- | --- | --- |
| `NODE_ENV` | set by scripts | exactly `production` enables production behaviour (Secure cookies, guards). |
| `DATABASE_URL` | D (built) W | runtime-role URL. Required in production and for every migration. Docker builds it from `APP_DB_*`. |
| `APP_URL` | D W, worker | public HTTPS origin (SEO, sitemap, payment callbacks). Compose requires it; the app falls back to the request origin if unset. |
| `APP_DOMAIN` | proxy, W | hostname for Caddy (`APP_DOMAIN` and `www.`); must match `APP_URL`. |
| `PORT`, `HOST` | set by scripts | Docker `3000`/`0.0.0.0`; Windows service `3000`/`127.0.0.1`. |
| `SHAHOO_TRUST_PROXY` | D (default 1) W | `1` only behind a proxy that overwrites `X-Forwarded-For`; otherwise IP-based limits can be spoofed. |
| `SHAHOO_RATE_LIMIT`, `SHAHOO_RATE_LIMIT_SCALE` | D W | Per-process request budget per client IP and /24 (/64) network: search 20 burst + 30/min, pages 60 + 120/min, server functions 120 + 300/min, media 300 + 900/min; networks get 8×. Exempt: payment callbacks, health, build assets, private/loopback peers. Over budget = HTTP 429 + `Retry-After` and one `traffic_budget_exceeded` log line per minute. `off` disables; `SCALE` (0.25–20) multiplies. It needs `SHAHOO_TRUST_PROXY=1` behind the proxy, otherwise nothing is limited. Not DDoS protection. |
| `NITRO_PRESET` | build time | `node-server` for self-hosting (set by the build scripts/Dockerfile). |
| `VITE_AUTH_ENABLED` | build time | keep `false`; only the exact string `true` enables the unused platform auth scaffold. Store login does not use it. |

**Database and operator only (never in the runtime file)**

| Variable | Where | Values and rules |
| --- | --- | --- |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Docker `.env` | database and bootstrap admin (`shahoo_db`, `shahoo_admin`). |
| `APP_DB_USER`, `APP_DB_PASSWORD` | Docker `.env`, Windows `.env.admin` | runtime login; must differ from the admin. |
| `MIGRATION_DB_USER` | Docker `.env`, `.env.admin` | NOLOGIN owner, default `shahoo_migrator`. |
| `MIGRATION_DB_ROLE` | process only | role the migrator switches to; set by the `migrate` service / `migrate-db.ps1`. |
| `RESTORE_DATABASE_URL` | `.env.admin` (native) | admin URL for create-database, bootstrap, migrate, restore. |
| `SHAHOO_ALLOW_PRODUCTION_MIGRATE` | process only | `1` only for an explicit production migration. |

**Administrator bootstrap**

| Variable | D/W | Values and rules |
| --- | --- | --- |
| `SHAHOO_ADMIN_EMAIL`, `SHAHOO_ADMIN_PASSWORD_HASH` | D W | create the first admin on start. Hash (`s3$…` format) from `node scripts/hash-admin-password.mjs --stdin`; legacy `s2` is still read. Treat the hash as a secret. |
| `SHAHOO_ADMIN_NAME`, `SHAHOO_ADMIN_MOBILE` | D W | optional. |
| `SHAHOO_ADMIN_ROTATE`, `SHAHOO_ADMIN_RECOVER` | D W | normally unset. `1` = rotate the active admin's password / reactivate a suspended admin with `super_admin`. Remove after use. |

**Commerce policy**

| Variable | D/W | Values and rules |
| --- | --- | --- |
| `SHAHOO_MAX_OPEN_ORDERS` | D W | unpaid stock-holding orders per buyer/mobile, 1..20, blank = 3. |
| `SHAHOO_GUEST_CHECKOUT_MODE` | W | `guest` (blank) or `login-required` (new guest orders refused). Owner decision required. |
| `SHAHOO_GUEST_HOLD_MINUTES` | W | guest hold 1..1440, blank = 60. Existing holds are not rewritten. |
| `SHAHOO_SMS_ESTIMATED_SEND_IRR`, `SHAHOO_SMS_RESERVATION_BUDGET_IRR` | W | optional SMS budget estimate (integer IRR, both or neither); not a provider billing cap. |

**Payments** (all blank/off until verified)

| Variable | D/W | Values and rules |
| --- | --- | --- |
| `PAYMENT_PROVIDER` | D W, worker | `payping`, `zarinpal`, `zibal`, `sandbox`; blank = unpaid-order checkout only. `mock` only outside production with `ALLOW_MOCK_PAYMENT=1`. |
| `PAYMENT_LIVE` | D W, worker | `1` + `NODE_ENV=production` required for real money via Zarinpal/Zibal. Callback `<APP_URL>/api/payment/gateway/<provider>/callback` (HTTPS). |
| `ZARINPAL_MERCHANT_ID`, `ZARINPAL_SANDBOX` | D W, worker | `ZARINPAL_SANDBOX=1` uses sandbox.zarinpal.com. |
| `ZIBAL_MERCHANT` | D W, worker | `zibal` = public Zibal sandbox merchant. |
| `PAYMENT_SANDBOX_SECRET`, `PAYMENT_SANDBOX_ALLOW_PRODUCTION` | D W, worker | staff-approved no-money gateway; secret 32+ chars; in production also needs `…ALLOW_PRODUCTION=1`. Turn off before launch. |
| `PAYPING_API_KEY`, `PAYPING_LIVE`, `PAYPING_RETURN_URL` | D W | PayPing is active only with `NODE_ENV=production`, `PAYMENT_PROVIDER=payping`, `PAYPING_LIVE=1`, a key, and an HTTPS return URL equal to `<APP_URL>/api/payment/payping/callback`. |
| `PAYPING_CANCEL_ENABLED`, `PAYPING_REVERSAL_ENABLED` | W | keep `0` until verified in the PayPing sandbox. |

**SMS** (OTP and order notifications)

| Variable | D/W | Values and rules |
| --- | --- | --- |
| `SMS_MODE` | D W, worker | `disabled` (default), `sandbox` (local mock only, never falls through to live), `live`. |
| `SMS_LIVE` | D W, worker | live sending needs `NODE_ENV=production`, `SMS_MODE=live`, `SMS_LIVE=1` and a known provider. |
| `SMS_PROVIDER` | D W, worker | `smsir`, `kavenegar`, `melipayamak`, `ippanel` (alias `farazsms`); `mock` only outside production with `ALLOW_MOCK_SMS=1`. |
| `SMS_IR_API_KEY`, `SMS_API_KEY` | D W, worker | SMS.ir reads `SMS_IR_API_KEY`, falling back to `SMS_API_KEY`; other providers use `SMS_API_KEY`. |
| `MELIPAYAMAK_USERNAME`, `MELIPAYAMAK_PASSWORD` | D W, worker | Melipayamak credentials instead of an API key. |
| `SMS_SENDER` | D W, worker | sender line; required for IPPanel, optional for Kavenegar, unused by SMS.ir. |
| `SMS_TEMPLATE_OTP` / `SMS_IR_OTP_TEMPLATE_ID` | D W, worker | OTP template/pattern id (SMS.ir id: positive integer). |
| `SMS_TEMPLATE_ORDER_PLACED`, `…_PAID`, `…_STATUS`, `…_SHIPMENT` | D W, worker | order templates (variables `Order`, `Amount`, `Status`, `Carrier`, `Tracking`). |
| `SMS_ORDER_NOTIFICATIONS` | D W, worker | `1` queues order SMS in `sms_outbox`; the worker sends them every 5 minutes. |

**Media storage**

| Variable | D/W | Values and rules |
| --- | --- | --- |
| `STORAGE_PROVIDER` | D W | `local` or `s3`. |
| `ALLOW_LOCAL_STORAGE` | D W | `true` required for local disk in production (persistent, backed-up storage only). |
| `STORAGE_LOCAL_DIR` | D (fixed) W | Docker `/app/storage/media`; Windows absolute drive path. |
| `STORAGE_S3_ENDPOINT`, `STORAGE_S3_BUCKET`, `STORAGE_S3_REGION`, `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY`, `STORAGE_S3_PREFIX` | D W | all required except prefix; HTTPS endpoint (plain HTTP only for localhost). |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_PREFIX` | D W | legacy aliases, used when the `STORAGE_S3_*` name is unset. |
| `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | D W | AWS/Neon names, lowest precedence; there is no AWS alias for the bucket, so set it explicitly. |

**Worker, monitoring and alerts**

| Variable | Where | Values and rules |
| --- | --- | --- |
| `WORKER_INTERVAL_SECONDS`, `WORKER_TASK_TIMEOUT_SECONDS` | Docker worker | defaults 300 (min 30) and 240. Windows uses the fixed 5-min/4-min task. |
| `WORKER_HEARTBEAT_FILE` | Docker worker | default `/tmp/shahoo-worker-heartbeat`. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `BALE_WEBHOOK_URL` | Linux `.env`; Windows `.env.monitor` only | host-monitor alerts (Telegram Bot API; Bale as an HTTPS webhook receiving `{"text": …}`); blank disables them. |
| `DB_BACKUP_DIR`, `MEDIA_BACKUP_DIR` | Linux monitor | backup folders checked for a file newer than 26 h (default `/opt/shahoo/backups/{database,media}`). |
| `SHAHOO_OPS_ALERT_WEBHOOK_ENABLED`, `…_URL`, `…_KEY` | W, Windows worker | signed operational webhook; keep `0` until migration `0022`, receiver and worker are verified. Not forwarded by `docker-compose.yml`. |

**Development only** (ignored or rejected with `NODE_ENV=production`): `SEED_DEMO`, `ECHO_OTP`, `ALLOW_MOCK_PAYMENT`, `ALLOW_MOCK_SMS`, `ALLOW_DEV_CSP`. Keep unset on servers.

**Not used by the self-hosted store:** `OIL_ENCYCLOPEDIA_ENABLED`/`OIL_ENCYCLOPEDIA_DATABASE_URL` (optional knowledge integration, disabled; not forwarded by compose or the Windows allowlist) and the one-time import keys `OIL_ENCYCLOPEDIA_SOURCE_DIR`, `…_IMPORT_URL`, `…_IMPORT_EXPECTED_HOST`, `…_IMPORT_EXPECTED_DATABASE`, `…_TARGET_BRANCH`. The former platform scaffold keys `GROK_AUTH_CLIENT_ID`, `GROK_AUTH_CLIENT_SECRET` and `GROK_PREVIEW_CLIENT_SECRET` are no longer read by any code (T06); the old preview credential is closed (T04, owner 2026-12-07).

## 8. Security behaviour to confirm on the host

- Customer, admin, cart and receipt cookies are `HttpOnly`, `SameSite=Lax`, `path=/`, and `Secure` when `NODE_ENV=production`.
- Production CSP has no `unsafe-eval` and no script `unsafe-inline`: inline scripts need the per-request nonce; images are same-origin plus `SHAHOO_CSP_IMG_HOSTS`. `nosniff`, `Referrer-Policy` and `Permissions-Policy` are set; HSTS is added for requests detected as HTTPS and by the proxy.
- Session ownership, RBAC, rate limiting (OTP, admin login per account+IP, checkout) and error reporting must be rechecked behind the real proxy.

## 9. Not verified on a real host

Image or native build on the target, migration of real data through `0025`, app/worker health and restart behaviour, Caddy certificate issuance/renewal, cookie/proxy behaviour over real HTTPS, paired database+media restore, monitoring and alert delivery, and every live payment/SMS/S3 integration.

## Release-compatible readiness

`/api/health?type=ready` uses the root migration names bundled with the release, compares the database ledger exactly, and validates required coupon/outbox columns and SELECT access without reading customer rows. Missing/extra migrations, missing columns or denied access fail closed with the existing generic 503. PostgreSQL probes never run migrations. `type=live` remains independent; the existing shared in-flight slot, deadline/backoff and log redaction remain in force. This is a compatibility gate, not a complete schema/data-integrity audit. A rollback build must be tested against its destination ledger; newer migrations are not silently assumed compatible.
