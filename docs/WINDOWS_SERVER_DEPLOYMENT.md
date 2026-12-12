# SHAHOO — Windows VPS Deployment Guide

**Target:** dedicated Windows Server 2022/2025 (or Windows 10/11 Pro) VPS. **Supported path:** Node.js under NSSM behind Caddy, PostgreSQL 16 on the same host. Alternative: Docker/Linux ([VPS_DEPLOYMENT.md](VPS_DEPLOYMENT.md)). See also [architecture/env reference](SELF_HOSTING_ARCHITECTURE.md), [backup/restore](BACKUP_RESTORE_RUNBOOK.md), [go-live checklist](RELEASE_CHECKLIST.md).

**Status:** the separate VPS agent reports private Windows Server 2025 database, loopback app/browser and synthetic scratch-restore results on `b15f0a1`; see the attributed host checkpoint in [STATUS.md](STATUS.md) and [Issue #16](https://github.com/shahoo-workspace/shahoo/issues/16#issuecomment-7646203116). The originating agent reviewed the returned documentation, not the raw host logs. This is not Production or real service/task/reboot acceptance. The host campaign created its database with SQL, not `create-database.ps1`. A separate disposable native-CI fixture now calls the shipping fresh-create helper; exact results belong in its Issue #16 PR. `migrate-db.ps1` execution on the private host was reported. Remaining gates are in [section 11](#11-not-yet-verified-on-a-real-host).

## 0. Next owner-VPS campaign — private laboratory first

Use the merged integration commit from GitHub, not the old `7d8f419` lab checkout. Record `git rev-parse HEAD`, clean worktree, OS edition, UTC and each command's exit code. The earlier Windows 11 host campaign is historical evidence (#95/#96): app/migration groups passed, the original full suite failed, and focused URL/CRLF and Git Bash checks passed later. It does not verify this new snapshot. Windows 11 client evidence must stay labeled separately from Server-specific acceptance.

1. Verify the **agent's actual child PowerShell token**, not merely the terminal title: `[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)`. It must be true for protected bootstrap. Inspect `Get-ExecutionPolicy -List` in that same process. Stop if scripts are denied: no Bypass, policy changes, spoofed CI markers or elevation-guard edits.
2. Inventory existing workloads/services/tasks/listeners and recovery access. Use an isolated physical release directory, private config/media/evidence paths and unused loopback ports. Do not register services, open firewall rules or reboot as part of prerequisite detection.
3. Verify Node 22.x (>=22.12), lockfile install, PostgreSQL 16 binaries, NSSM/Caddy provenance and available Bash. Never install Docker merely to bypass a missing supported container environment. `npm ci`; run focused checks while fixing; one final full prescribed suite before handoff. Preserve failures instead of reclassifying them as passes. Symlink privilege failures, PowerShell policy and #94 browser-output restrictions are distinct boundaries.
4. Use only a newly created disposable `shahoo_test` DB bound to loopback with synthetic data. Review protected admin config, run `protect-admin-env.ps1`, then `bootstrap-db.ps1` with typed confirmation and **without `-Force`**. Keep runtime DML login separate from the NOLOGIN migration owner. Never use the cluster administrator as app runtime. No Production URLs or credentials.
5. Apply existing migrations under the migration owner, then repeat for idempotency; compare the ledger against all 25 root files (`0002`–`0026`). Run the guarded PostgreSQL smoke only against its permitted loopback `shahoo_test` target. Verify runtime DML/sequence grants and DDL denial. Docker-dependent contention/backup harness remains unavailable without its full supported environment; never set `GITHUB_ACTIONS=true` to run a CI-only script.
6. Build `npm run build:windows`, prepare the private runtime configuration with the DML role and all providers disabled, then start only on loopback. Verify readiness plus synthetic storefront/admin/checkout/media flows before considering domain access. Browser-output guard #94 must be respected. A health response alone is not functional acceptance.
7. In a separate reviewed host phase, use unique lab-owned service/task names for ACL, worker heartbeat/deadline, upgrade/rollback and scratch restore checks. Review every side effect of `setup-server.ps1`; its default public firewall rules are unsuitable for a private lab. Native restore uses its separate isolated fixture, never an existing DB. Reboot needs a recovery path and a scheduled owner-confirmed window.

Post sanitized results to the existing Issues #16/#23/#26/#27/#28 and #94 as applicable. Keep actual provider/Sandbox, operator alert receipt, WAF and Production acceptance separate. Keep attributed host observations in STATUS and Issue #16; use this guide for procedures, not per-run transcripts.

### Private-lab process boundaries

- Check identity, elevation and execution policy inside the actual child doing the work. An authorized operator may use a separately elevated child for protected configuration/bootstrap; that does not elevate the regular command tool or runtime. Never change policy or use Bypass. UAC `RunAs` and redirected stdout/stderr are incompatible parameter sets; a reviewed child script may write sanitized metadata to a private lab log instead. Paths containing spaces must be quoted correctly.
- Initialize/start a scratch PostgreSQL cluster under its intended non-admin owner; use a different verified operator context for protected setup. PostgreSQL's [initdb guide](https://www.postgresql.org/docs/16/app-initdb.html) explains ownership. Use a unique physical data directory, loopback binding and an owner-restricted temporary password file; remove only test-owned secrets after use and report any cleanup denial without bypassing policy.
- Prefer the existing launcher over duplicating its runtime allowlist. In the non-elevated runtime shell, after privately configuring the DML-only `.env` and building:

  ```powershell
  $env:NITRO_HOST = '127.0.0.1'
  $env:NITRO_PORT = '3000'
  & .\scripts\windows\start-shahoo.ps1 -EnvFile .env -HostAddress 127.0.0.1 -Port 3000
  ```

  Inspect both loopback bindings first; never load `.env.admin` into the app or print environment values. Keep live providers disabled. Check liveness and readiness separately from another shell; HTTP200 pages do not establish browser interaction, order persistence or media lifecycle acceptance.
- Guarded smoke requires its exact permitted loopback `shahoo_test` target and a test/operator connection for the TEMP-table probe. Do not broaden runtime privileges. A missing Docker environment blocks Docker-dependent harnesses, not independent Windows browser checks. Linux-only fixtures require their GNU/POSIX environment; preserve Windows fixture failures and do not force or silently skip them to claim a green suite.
- Independent browser DOM/console interactions remain separate from the guarded PNG/verdict smoke (#94). The default output root is `<checkout>/artifacts/browser-smoke`; optionally set `BROWSER_SMOKE_OUTPUT_ROOT` to an **existing absolute private lab directory**. Both outputs and any baseline must stay strictly inside that same root. Roots/ancestors/files containing symlinks or Windows junctions, hard-linked files, Windows UNC/device/ADS/ambiguous names, traversal outside the root, and baseline/output collisions are rejected. Do not share the directory with concurrent untrusted writers or bypass a denial with a junction.
- To capture a running synthetic loopback app without changing system settings, use a non-admin shell with the project's locked Playwright browser installed:
  ```powershell
  # Optional: use an existing ACL-restricted directory owned by this lab.
  $env:BROWSER_SMOKE_OUTPUT_ROOT = 'C:\ShahooLab\artifacts'
  node scripts/browser-smoke.mjs http://127.0.0.1:3000/
  # Outputs: preview.png, preview-mobile.png, preview.json inside that root.
  node scripts/browser-smoke.mjs http://127.0.0.1:3000/ "$env:BROWSER_SMOKE_OUTPUT_ROOT\next.png" --baseline "$env:BROWSER_SMOKE_OUTPUT_ROOT\preview.json"
  Remove-Item Env:BROWSER_SMOKE_OUTPUT_ROOT
  ```
  Inspect the verdict and PNGs; baseline divergence is reported independently from the process exit code. Use only synthetic accounts/data; screenshots and verdict text can contain rendered page data. Never capture live/customer/private pages or commit artifacts. A missing browser must be reported, not counted as a pass.
- آزمایش end-to-end مستقل خرید و مدیریت: [بخش ۴.۱ راهنمای پرداخت](PAYMENT_AND_SMS_INTEGRATION.md#isolated-commerce-browser). این fixture بدون دسترسی Administrator و بدون DB/سرویس واقعی اجرا می‌شود؛ نتیجهٔ Windows CI را با پذیرش عملیاتی میزبان یکی نگیرید.
- `node --test scripts/browser-output.test.mjs scripts/browser-smoke-verdict.test.mjs` verifies path guards without a browser. `node scripts/browser-output.browser.mjs` runs a self-cleaning synthetic HTTP/PNG/verdict fixture on an ephemeral loopback port, separate from the full application suite; the native Windows CI job runs both. This tests the output contract, not storefront acceptance or the owner's host. Reuse unchanged evidence and rerun only affected checks during work.
- Before cleanup resolve every lab-owned path/PID and preserve required evidence. Never delete an unrelated workload or backup. Keep private config untracked and logs outside tracked source; verify listeners again at the time of the next campaign rather than assuming old cleanup results still hold.

## 1. Fast path — fresh VPS, in this order

Elevated PowerShell in the project directory. **The service must never start before the schema exists.**

1. **Install prerequisites:** Node.js 22 LTS x64 (22.12 or later; `package.json` `engines`), PostgreSQL 16 (listening on `127.0.0.1` only), Caddy for Windows and NSSM; put them on `PATH`. Inbound firewall: allow 80/443, keep 5432 closed, restrict RDP/SSH to administrator addresses.
2. **Copy the project** to a dedicated physical directory such as `C:\shahoo` (not a junction, shared development tree or system directory). Never ship a filled `.env` inside the project archive.
3. **Create and edit the environment files** (section 3):
   ```powershell
   Copy-Item .env.windows.example .env
   Copy-Item .env.windows.admin.example .env.admin
   Copy-Item .env.windows.monitor.example .env.monitor
   notepad .env; notepad .env.admin
   ```
   In `.env` set `DATABASE_URL`, `APP_URL`, `APP_DOMAIN`, `STORAGE_LOCAL_DIR` and the first administrator `SHAHOO_ADMIN_EMAIL` + `SHAHOO_ADMIN_PASSWORD_HASH` (hash: `node scripts/hash-admin-password.mjs --stdin`; never put the password on the command line). Optional: `SHAHOO_MAX_OPEN_ORDERS` (1..20, blank = 3). Leave payment/SMS keys blank. In `.env.admin` set real hex passwords (32+ characters) in both URLs and `APP_DB_PASSWORD`.
4. **Protect operator files:**
   ```powershell
   powershell -File scripts\windows\protect-admin-env.ps1 -EnvFile .env.admin
   powershell -File scripts\windows\protect-admin-env.ps1 -EnvFile .env.monitor
   ```
5. **Create the admin role and database** (fresh PostgreSQL only; prompts for the `postgres` password chosen in the PostgreSQL installer): `powershell -File scripts\windows\create-database.ps1`
6. **Create the migration owner and runtime roles** (type `BOOTSTRAP` when asked): `powershell -File scripts\windows\bootstrap-db.ps1 -EnvFile .env.admin`
7. **Apply migrations** (currently through `0026`): `powershell -File scripts\windows\migrate-db.ps1`
8. **Build** (always rebuild after updating code):
   ```powershell
   Remove-Item -Recurse -Force .output -ErrorAction SilentlyContinue
   npm ci
   npm run build:windows
   if ($LASTEXITCODE -ne 0) { throw "Build failed." }
   ```
9. **Identities, services and tasks:**
   ```powershell
   powershell -File scripts\windows\prepare-identities.ps1 -Apply
   powershell -File scripts\windows\install-service.ps1
   powershell -File scripts\windows\install-caddy-service.ps1 -CaddyPath "C:\caddy\caddy.exe"
   powershell -File scripts\windows\setup-server.ps1
   ```
10. **DNS and acceptance:** point `@` and `www` to the VPS IP. Check `http://127.0.0.1:3000/api/health?type=ready` on the host, then `https://<domain>/api/health?type=ready`, then sign in at `/admin`. A root-page response alone is not a database readiness check.
11. **Backups:** copy `C:\shahoo-backups` off the machine regularly and run a restore drill ([runbook](BACKUP_RESTORE_RUNBOOK.md)).

After any change to a payment/SMS/ops-alert key in `.env`: stop the services, disable the `SHAHOO_*` tasks, re-run `prepare-identities.ps1 -Apply`, then start/enable again — the worker reads `.env.worker`, which is only regenerated by that script.

## 2. Host requirements and runtime rules

- Keep `package-lock.json` unchanged (`npm ci`). `build:windows` produces the Nitro `node-server` entry `.output/server/index.mjs`. Production refuses to start without `DATABASE_URL` (PGlite is dev/test only).
- Keep the clock synchronized (Windows Time service). Payment and OTP expiry, cooldowns and the five-minute settlement lease use server time.
- Keep outbound TLS validation on; allow outbound HTTPS to the selected providers (reachability from the VPS is unverified).
- All payment and SMS providers stay **disabled** until merchant account, approved templates, callback URL and sandbox tests are verified ([PAYMENT_AND_SMS_INTEGRATION.md](PAYMENT_AND_SMS_INTEGRATION.md)). Callback URLs: PayPing `<APP_URL>/api/payment/payping/callback` (must equal `PAYPING_RETURN_URL` exactly); Zarinpal/Zibal/sandbox `<APP_URL>/api/payment/gateway/<provider>/callback`.

## 3. Environment files

| File | Read by | Contents | Created by |
| --- | --- | --- | --- |
| `.env` | web service (`NT SERVICE\ShahooStore`), Caddy installer (`APP_DOMAIN` only) | runtime settings | operator, from `.env.windows.example` |
| `.env.admin` | operator scripts only (`create-database`, `bootstrap-db`, `migrate-db`, `restore-db`) | `RESTORE_DATABASE_URL` (admin), matching runtime `DATABASE_URL`, `APP_DB_USER`, `APP_DB_PASSWORD`, `MIGRATION_DB_USER` | operator, from `.env.windows.admin.example` |
| `.env.monitor` | `ShahooMonitor` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `BALE_WEBHOOK_URL` only; blank disables alerts | operator, from `.env.windows.monitor.example` |
| `.env.worker` | `ShahooWorker` | runtime `DATABASE_URL` + non-empty `APP_URL`, gateway (`PAYMENT_*`, `ZARINPAL_*`, `ZIBAL_MERCHANT`), SMS (`SMS_*`, `MELIPAYAMAK_*`) and `SHAHOO_OPS_ALERT_WEBHOOK_*` keys; no PayPing keys | `prepare-identities.ps1` |
| `.env.backup` | `ShahooDbBackup` | runtime `DATABASE_URL` only | `prepare-identities.ps1` |
| `.env.media` | `ShahooMediaBackup` | `STORAGE_PROVIDER`, `STORAGE_LOCAL_DIR` | `prepare-identities.ps1` |
| `.env.tasks` | provisioning administrator only | DPAPI (CurrentUser) encrypted task-registration passwords | `prepare-identities.ps1` |

Rules enforced by the scripts:

- `.env` minimum: `DATABASE_URL` (non-superuser runtime role), `APP_URL` (public HTTPS origin) and matching `APP_DOMAIN` hostname, `STORAGE_PROVIDER=local`, `ALLOW_LOCAL_STORAGE=true`, `STORAGE_LOCAL_DIR` as an absolute drive path (template: `C:/shahoo-data/media`; relative paths and Docker's `/app/storage/media` are rejected), `SHAHOO_TRUST_PROXY=1` behind the supplied Caddy. Use hex passwords to avoid URL-encoding problems.
- The runtime reader passes only an allowlist of keys to the service and **rejects** `.env` if it contains administrator/monitor keys (`POSTGRES_*`, `APP_DB_*`, `RESTORE_DATABASE_URL`, `MIGRATION_DB_*`, `SHAHOO_ALLOW_PRODUCTION_MIGRATE`, `TELEGRAM_*`, `BALE_WEBHOOK_URL`). Other keys are silently not passed ([reference](SELF_HOSTING_ARCHITECTURE.md#7-environment-variable-reference)).
- Protected files must be owned by Administrators with inherited ACLs removed; missing/unprotected files, duplicate keys, conflicting targets and a combined runtime/operator file fail closed. Never print, copy or commit the generated files.
- Older installation: privately split existing values into `.env` / `.env.admin` / `.env.monitor` and check both `.env.admin` URLs name the same database before using newer scripts. Never copy the Docker template into `.env`.

## 4. Database roles and migrations

**`create-database.ps1`** (fresh install only): reads the separate operator role/password/database from protected `RESTORE_DATABASE_URL`, shows host/port/database and role metadata without credentials, asks for exact `CREATE:<database>`, then asks for the installer superuser password. It creates a new privileged **operator** (`LOGIN SUPERUSER`, never the app runtime) and UTF8 database. An existing role or database is rejected before writes; re-running it is **not** a credential reset or an idempotent reconciliation procedure. Use the existing approved migration/restore path for an existing installation. Local host only, lowercase identifiers and a 16+ character non-placeholder operator password; `-PsqlPath` selects the approved client. Do not bypass execution policy.

The helper frees the temporary unmanaged BSTR, disposes the SecureString and restores the previous process credential slots on success/failure; managed strings are not a forensic zeroization guarantee. Raw native output is withheld. If database creation fails after a new role was created, stop: that new role can remain because CREATE DATABASE is not transactional with role creation. Inspect the protected local target/role state through an authorized operator; do not overwrite, rotate, drop or retry automatically. Close the operator shell after the task.

`test-create-database.ps1` is invoked only by the existing disposable GitHub-hosted Windows harness. It verifies its data directory belongs to the runner and matches loopback:5439, uses unique synthetic role/database names and a protected temporary operator file, mocks only typed fixture input, and temporarily applies a SCRAM rule only for its generated login. It checks creation/UTF8/owner, positive/negative authentication, cancellation, both collision directions, unchanged existing credentials, native failure redaction and environment restoration. It restores the private HBA file and removes only previously absent fixture resources. Never spoof CI markers or run the CI fixture on the owner host. Local PostgreSQL SQL execution is evidence for the shipped SQL only; it is not native PowerShell/ACL or owner-host acceptance. Native CI results are recorded in the PR and #16.

**`bootstrap-db.ps1 -EnvFile .env.admin`** runs `scripts/init-db.sql` as the administrator. It creates the unprivileged **NOLOGIN** schema owner (`MIGRATION_DB_USER`, default `shahoo_migrator`) and the runtime login (`APP_DB_USER`) with table DML and sequence usage only — `audit_logs` gets SELECT, INSERT and `_migrations` SELECT only — and transfers database/schema ownership to the NOLOGIN owner. It asks for `BOOTSTRAP` (`-Force` skips the prompt). On an existing database first back up, stop writers and review ownership/memberships; unsupported ownership is rejected atomically. Roles are cluster-wide: use distinct names per installation. Role model: [SELF_HOSTING_ARCHITECTURE.md §5](SELF_HOSTING_ARCHITECTURE.md#5-database-role-separation).

**`migrate-db.ps1`** (default `-EnvFile .env.admin`) connects with `RESTORE_DATABASE_URL`, sets `MIGRATION_DB_ROLE` to the NOLOGIN owner, sets `NODE_ENV=production` and `SHAHOO_ALLOW_PRODUCTION_MIGRATE=1` only inside its own process, runs `scripts/migrate.mjs` and removes the credentials afterwards. Each pending root `migrations/*.sql` file runs in its own transaction and is recorded in `_migrations`; a failure rolls back that file only and stops. Take a validated backup (`backup-db.ps1`) and stop writers before an upgrade. Close the operator shell afterwards; runtime/worker roles must never be members of the owner role.

Migrations with operational impact:

- `0023_sms_outbox.sql` — transactional outbox for order SMS, delivered by the worker.
- `0024_integrity_indexes.sql` — foreign-key and open-order indexes (ordinary, non-concurrent locks: use a writer-stopped window) and CHECKs `orders_status_known`, `orders_payment_status_known`, `orders_stock_state_known`, `inventory_reserved_within_on_hand`. A **preflight** raises SQLSTATE 23514 `0024 preflight blocked: …` (naming the constraint) if any existing row has an unknown status/payment status/stock state or `reserved > on_hand`; nothing is rewritten. That is a stop condition: keep writers down, have the owner review/repair the rows, then re-run. Never edit the migration to make it pass. Count-only preflight queries: [runbook §8](BACKUP_RESTORE_RUNBOOK.md#8-migration-and-ledger-checks).
- `0025_audit_logs_append_only.sql` — triggers reject UPDATE/DELETE/TRUNCATE on `audit_logs` for every role and revoke those privileges from non-owner roles. A retention purge needs a separately reviewed migration that drops the trigger.
- `0026_coupon_per_customer_limit.sql` — adds the optional `coupons.per_customer_limit` (1–1000, NULL = no cap) and an index on `orders.coupon_id`. Additive; no data change.

## 5. Services and scheduled tasks

**Web service** — `install-service.ps1` (defaults `-ServiceName ShahooStore`, `-Port 3000`, `-EnvFile .env`) requires NSSM already installed (it downloads nothing). It runs the service as `NT SERVICE\<ServiceName>` (never SYSTEM), passes the allowlisted runtime settings plus `NODE_ENV=production`, `HOST=127.0.0.1`, `PORT` and `TZ=Asia/Tehran` through NSSM, seals the NSSM Parameters registry key, and logs to `logs\app\service-stdout.log` / `service-stderr.log`. Run `prepare-identities.ps1 -Apply` first. `start-shahoo.ps1` starts the built server in the foreground for manual checks only.

**Scheduled tasks** — `setup-server.ps1` opens inbound 80/443 in Windows Firewall and registers:

| Task | Account | Schedule | Action |
| --- | --- | --- | --- |
| `SHAHOO_Release_Expired_Holds` | `ShahooWorker` | every 5 min, 4-min limit, no overlap | `release-expired-holds.ps1`: expired holds, PayPing deadlines, gateway reconciliation, ops alerts, `sms_outbox` SMS; heartbeat `logs\worker\worker-heartbeat` on success |
| `SHAHOO_Daily_Database_Backup` | `ShahooDbBackup` | daily 03:00 | `backup-db.ps1 -EnvFile .env.backup -PostgresBin <dir>` |
| `SHAHOO_Daily_Media_Backup` | `ShahooMediaBackup` | daily 04:00 | `backup-media.ps1 -EnvFile .env.media` |
| `SHAHOO_Health_Monitor_5min` | `ShahooMonitor` | every 5 min | `monitor-health.ps1 -EnvFile .env.monitor` |

- `-PostgresBin` (default `C:\Program Files\PostgreSQL\16\bin`) must contain `pg_dump.exe`/`pg_restore.exe`; the backup task does not use the administrator's `PATH`.
- `-DatabaseRunsOutsideWindowsService` for a managed database or a `pg_ctl` process: skips only the Windows DB-service probe; readiness/DB checks stay mandatory.
- The monitor reports a missing heartbeat or one older than 14 minutes (two intervals plus one timeout). A missing heartbeat is expected until the first successful worker run.
- The repeating triggers expire after 3,650 days; re-register before then.

## 6. Identities and ACLs

`prepare-identities.ps1 -Apply` (optional `-AppService`, `-ProxyService`; pass the same names as `-ServiceName` to the installers) prepares a **dedicated physical release directory**. On an existing host, in a maintenance window: record current ACLs and service/task bindings, stop the app, Caddy and any manual SHAHOO process, and disable all `SHAHOO_*` tasks. It refuses running services, enabled tasks, reparse points, drive roots, overlapping release/media/backup roots and unrelated private `.env*` files. It creates the media directory and `C:\shahoo-backups\{database,media}` if missing.

It creates four local batch accounts (`ShahooWorker`, `ShahooDbBackup`, `ShahooMediaBackup`, `ShahooMonitor`) with random undisclosed passwords, stored only DPAPI-encrypted in administrator-only `.env.tasks`. Tasks run with S4U, Limited run level and their own identity; each account gets batch logon and is denied interactive/RDP/network logon via per-account LSA rights (this does not override group/domain policy). Re-registration needs the original provisioning administrator's DPAPI profile; a lost profile, changed password or missing `.env.tasks` requires a reviewed reprovisioning plan — **never** fall back to SYSTEM/Highest. See [Microsoft task security contexts](https://learn.microsoft.com/en-us/windows/win32/taskschd/security-contexts-for-running-tasks).

| Identity | Configuration readable | Write scope |
| --- | --- | --- |
| `NT SERVICE\ShahooStore` | `.env` and its NSSM Parameters key | `logs\app`, local media |
| `NT SERVICE\Caddy` | no private env file; installer injects hostname and state paths only | `logs\caddy` (incl. certificate/config state) |
| `ShahooWorker` | `.env.worker` | `logs\worker` |
| `ShahooDbBackup` | `.env.backup` | `logs\db-backup`, `C:\shahoo-backups\database` |
| `ShahooMediaBackup` | `.env.media` | `logs\media-backup`, `C:\shahoo-backups\media`; media read-only |
| `ShahooMonitor` | `.env.monitor` | `logs\monitor`; reads worker heartbeat; lists backup names/timestamps only |

SYSTEM and Administrators keep control; code is read/execute only; `.env.admin` stays administrator-only. Local NTFS media only (UNC needs a separate review; S4U has no network credentials). With S3 media the local media backup/restore scripts refuse to run — back up the bucket separately. Also protect parent directories and the Node, PowerShell, NSSM, PostgreSQL and Caddy binaries against replacement by non-administrators.

## 7. Reverse proxy and HTTPS

**Caddy (supported).** Use `Caddyfile.windows`, not the Docker `Caddyfile` (which proxies to the Compose host `app`). It serves `APP_DOMAIN` and `www.APP_DOMAIN`, proxies to `127.0.0.1:3000`, overwrites the forwarding headers and adds HSTS. `install-caddy-service.ps1 -CaddyPath <caddy.exe>` reads `APP_DOMAIN` from `.env`, validates the config, sets restart/log rotation, runs as `NT SERVICE\Caddy`, and replaces an existing service only with `-Force` (review it first). Certificates are issued only after both hostnames resolve to the VPS and 80/443 are open.

**IIS/ARR (legacy, optional).** `web.config` rewrites HTTPS requests to `127.0.0.1:3000`, replaces `X-Forwarded-For`, `X-Real-IP`, `X-Forwarded-Proto` and clears `Forwarded`, permanently redirects HTTP to HTTPS (except `/.well-known/acme-challenge/`), and adds HSTS on TLS responses only. It does not install IIS, TLS bindings or certificates. Before enabling `SHAHOO_TRUST_PROXY=1` behind IIS: allow exactly those four server variables in IIS, bind Node to loopback only, and test spoofed headers over HTTP and HTTPS on the real host ([proxy trust contract](SECURITY_HARDENING.md#proxy-trust-and-ip-identity--2026-12-03)).

## 8. Backup, restore and monitoring

```powershell
powershell -File scripts\windows\backup-db.ps1          # .env.backup, C:\shahoo-backups\database, 30-day retention
powershell -File scripts\windows\backup-media.ps1       # .env.media,  C:\shahoo-backups\media
powershell -File scripts\windows\monitor-health.ps1
powershell -File scripts\windows\restore-db.ps1 -ExpectedDatabase shahoo_db -ExpectedHost 127.0.0.1 -ExpectedPort 5432
powershell -File scripts\windows\restore-media.ps1
```

Dumps are validated with `pg_restore --list`. Database restore (snapshot → scratch → rename, never drops the original) needs a trusted archive, a maintenance window, matching `-Expected*` values and typing `RESTORE`. Afterwards verify `audit_logs` SELECT/INSERT and denial of UPDATE/DELETE/TRUNCATE (the restore code reapplies the restriction), and run the post-restore checks: [runbook](BACKUP_RESTORE_RUNBOOK.md#4-windows-controlled-database-recovery).

## 9. Upgrade and rollback

Rehearse on a disposable host with synthetic data first.

1. **Stage** each reviewed commit in its own directory (e.g. `C:\Shahoo\releases\<commit>`), keeping the previous one. A `current` junction may select the release, but run `prepare-identities.ps1` on the physical directory. Keep media, backups and operator files outside releases.
2. **Build the candidate before downtime**; record old/new commits, junction target and the migration ledger. Installers replace NSSM `Application`, `AppDirectory`, `AppParameters` in full, so note any custom arguments.
3. **Quiesce and back up:** disable/drain the worker task, stop the web service, back up database and media together, record sizes/checksums and validate both in scratch destinations.
4. **Migrate** with `migrate-db.ps1` while all writers are stopped. A `0024` preflight abort is a stop condition, not a retry. After `0025`, confirm runtime has only SELECT/INSERT on `audit_logs`. On any error keep services/worker stopped, keep the old junction target and record which files actually committed (`SELECT name FROM _migrations`); never infer schema state from the exit code alone.
5. **Switch:** a junction switch does not rewrite NSSM or tasks. Re-run `install-service.ps1` from the selected physical release with the same `-ServiceName`, env file and port, and `install-caddy-service.ps1` with the same name, explicit `-CaddyPath` and `-Force`. Both start their services, so run them only after schema and media are ready. Verify bindings, identities, HTTPS readiness and a synthetic order read. Re-bind tasks with `setup-server.ps1` under the original provisioning administrator; enable the worker only after its paths/settings are verified and watch one successful run.
6. **Rollback:** if the previous build is known compatible with the current schema, quiesce, switch back and re-run the installers from the previous directory (code rollback leaves the ledger unchanged). If compatibility is unknown or data recovery is needed, keep writers stopped and follow the runbook; losing writes since the backup needs an owner decision.

Installers stop the existing service, write and read back the NSSM values, then restart it. Paths must be absolute local drive paths (no UNC or `%` expansion); display names must be unique (repair an ambiguous label via a reviewed SCM procedure). Run one operator at a time. A failed write/readback leaves the service **stopped**: reapply a known release; never start a partly changed service.

## 10. Troubleshooting

| Symptom | Cause / action |
| --- | --- |
| `Runtime configuration contains administrator-only settings; split the environment files.` | `.env` contains admin/monitor keys; move them to `.env.admin`/`.env.monitor`. |
| `Remove unrelated private environment files…` | Move any `.env*` other than the seven in section 3 (`*.example` is fine). |
| `Run prepare-identities.ps1 for this service name before installation.` | Run section 1 step 9 in order; pass the same service name to both scripts. |
| `Stop SHAHOO services…` / `Disable SHAHOO tasks before changing ACLs.` | Stop `ShahooStore` and `Caddy`, disable all `SHAHOO_*` tasks, re-run `prepare-identities.ps1 -Apply`. |
| `Release, media and backup roots must be disjoint.` / `Never apply project ACLs to a drive root.` | Put media (e.g. `C:\shahoo-data\media`) outside the project and not on a drive root. |
| `psql.exe not found` | Install PostgreSQL 16 or pass `-PsqlPath` (create-database). |
| `Set a real administrator password (16+ characters)…` | Replace the `replace_with_…` placeholder in `RESTORE_DATABASE_URL`. |
| `Migration failed … The failing file was rolled back.` with `0024 preflight blocked` | Legacy rows violate a new CHECK; keep writers stopped and follow section 4. |
| Readiness fails | Read `logs\app\service-stderr.log`; check `DATABASE_URL`, migrations, media access. |
| Worker still uses old provider keys | `.env.worker` is stale: stop/disable, re-run `prepare-identities.ps1 -Apply`. |
| Monitor: `worker has no successful heartbeat` / `heartbeat is stale` | Expected before the first run; otherwise check the task's last result and `logs\worker`. |
| Task logon error | Policy denies batch logon; fix the policy, never switch to SYSTEM. |
| No certificate | DNS for both `@` and `www` must point to the VPS; ports 80/443 open; check `logs\caddy`. |
| Media restore refuses | Destination missing/unprepared, a reparse point, an unsafe archive path, or `STORAGE_PROVIDER=s3`. |

## 11. Not yet verified on a real host

- Owner-host execution of `create-database.ps1` and the worker provider-key copy in `prepare-identities.ps1`. The separate CI fixture exercises fresh creation only on its disposable cluster; migration-helper execution was reported only for the private lab. Production upgrade acceptance remains separate.
- Owner-VPS installation: domain/local policy, ACLs, binary/ancestor integrity, a real reboot and service/task recovery after it.
- Public DNS, HTTPS certificate issuance and renewal; IIS/ARR behaviour on a real IIS host.
- Real operational workload, legacy-data upgrade and independently accepted backup/media recovery. The reported synthetic scratch-restore fixture uses simulated service/task boundaries.
- A successful and a failed upgrade/rollback on the owner host (CI uses synthetic releases only).
- Real payment/SMS/shipping providers, Torob, provider reachability from the VPS and external alert delivery.

## 12. Store settings after first sign-in

Content panel: contact details, support hours, return instructions; publish shipping, terms, returns and privacy pages. Offers panel: delivery methods, charges, estimates. Online returns are disabled. Take product label data (ingredients, allergens, origin, lot, shelf life) only from the actual label.
