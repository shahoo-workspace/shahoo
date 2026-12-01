
# SHAHOO — Native Windows Server Deployment Guide

**Target:** Windows Server 2022/2025 or Windows 10/11 Pro on a dedicated VPS.  
**Status:** source instructions and PowerShell scripts are provided; no Windows host was configured or tested.

## 1. Required components

- Node.js 22 LTS (x64)
- PostgreSQL 16 (local or a separately managed PostgreSQL host)
- Caddy for Windows, used as the reverse proxy and HTTPS certificate manager
- NSSM, installed and verified separately if the Node process must run as a Windows service

Do not expose PostgreSQL port 5432 to the public internet. Allow inbound 80/443 for Caddy and restrict SSH/RDP to trusted administrator addresses.

## 2. Prepare the application

Copy the complete project to a stable directory such as `C:\shahoo`. Open an elevated PowerShell window in that directory:

```powershell
Copy-Item .env.windows.example .env
Copy-Item .env.windows.admin.example .env.admin
Copy-Item .env.windows.monitor.example .env.monitor
notepad .env
notepad .env.admin
powershell -File scripts\windows\protect-admin-env.ps1 -EnvFile .env.admin
powershell -File scripts\windows\protect-admin-env.ps1 -EnvFile .env.monitor
```

Set at minimum:
- `DATABASE_URL` to the intended PostgreSQL 16 database using the non-superuser application role.
- Keep `RESTORE_DATABASE_URL`, `APP_DB_USER`, `APP_DB_PASSWORD` and `MIGRATION_DB_USER=shahoo_migrator` in a separate administrator-only file such as `.env.admin`. Include the matching runtime `DATABASE_URL` there for restore destination validation. Bootstrap/restore read it with `-EnvFile .env.admin`; service/worker runtime must receive only the application `DATABASE_URL` and runtime settings.
- `APP_URL` to the public HTTPS origin and `APP_DOMAIN` to the matching hostname (for example, `https://shop.example.com` and `shop.example.com`).
- `STORAGE_PROVIDER=local`, `ALLOW_LOCAL_STORAGE=true`, and a persistent writable `STORAGE_LOCAL_DIR` such as `C:\shahoo-data\media`. Create that persistent directory before starting the service; the template uses `C:/shahoo-data/media`.
- `SHAHOO_TRUST_PROXY=1` when using the supplied Caddy reverse proxy.
- A strong PostgreSQL password in the connection string. Use a hex-generated password to avoid URL-encoding ambiguity.

The [Windows runtime template](../.env.windows.example) deliberately excludes database-administrator, migration and host-monitor credentials. The [operator template](../.env.windows.admin.example) contains explicit runtime/admin URLs for the same database with distinct users. Protect `.env.admin` before bootstrap, DB backup or restore. Keep optional host-alert credentials in the separate protected [monitor template](../.env.windows.monitor.example), copied to `.env.monitor`; it contains no database credentials. The helper removes inherited ACLs and permits only SYSTEM and built-in Administrators; readers verify that ACL/owner before reading values. Missing/unprotected files, duplicate keys, conflicting targets and a combined runtime/operator file fail closed. Runtime media must use a fully qualified drive or UNC path; Docker `/app/storage/media` and relative paths are rejected by the native media tools.

For an existing installation, privately split the existing approved values into these two files and verify both destinations before upgrading scripts. This procedure does not rotate credentials. Do not copy the Docker template into the Windows runtime file. DB bootstrap/backup/restore now default to `.env.admin` and the monitor to `.env.monitor`; web/worker/Caddy/local-media operations use `.env`. Scheduled DB-backup/monitor actions select their own files explicitly. Review existing task bindings and re-register only on the authorized host.

**Identity boundary:** this Issue #24 change does not change service/task identities. A service still running as SYSTEM can read the operator file. [#23](https://github.com/shahoo-workspace/shahoo/issues/23)'s least-privilege accounts and broader ACL work remain a release gate. Restricted file ACLs and runtime environment filtering alone do not prove isolation from SYSTEM or a target-VPS rehearsal.

PayPing and SMS.ir remain disabled. Do not enable them until the merchant account, approved SMS template, callback URL and sandbox tests are verified.

## 3. Bootstrap roles and apply database migrations

The shared SQL creates an unprivileged NOLOGIN database/schema owner (`MIGRATION_DB_USER`, default `shahoo_migrator`) and a separate DML-only runtime login. Bootstrap authenticates through the administrator-only file's `RESTORE_DATABASE_URL`. This changes ownership and grants and requires explicit confirmation:

```powershell
powershell -File scripts\windows\bootstrap-db.ps1 -EnvFile .env.admin
```

For existing databases, validate a recoverable backup, quiesce writers and review ownership, memberships, custom objects and additional consumers before using the same conversion. Unsupported custom ownership rejects atomically. Use distinct role names for independent installations. See [the role boundary](SELF_HOSTING_ARCHITECTURE.md#5-database-role-separation).

For migration, securely inject the **administrative** connection into this operator process's `DATABASE_URL` (never the service configuration), and select the NOLOGIN owner. Do not echo credentials. The example assumes that protected injection and exact-destination approval have already occurred:

```powershell
$env:NODE_ENV = "production"
$env:MIGRATION_DB_ROLE = "shahoo_migrator" # match the reviewed MIGRATION_DB_USER
$env:SHAHOO_ALLOW_PRODUCTION_MIGRATE = "1"
try {
    node scripts/migrate.mjs
    if ($LASTEXITCODE -ne 0) { throw "Migration failed." }
} finally {
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:MIGRATION_DB_ROLE -ErrorAction SilentlyContinue
    Remove-Item Env:SHAHOO_ALLOW_PRODUCTION_MIGRATE -ErrorAction SilentlyContinue
}
```

Use a dedicated operator shell and close it afterwards. Application/worker credentials must never be given membership in the owner role. The production guard and separate owner do not authorize a Production operation. Native Windows execution of the environment-file changes is pending their PR's disposable Windows CI; local Linux PostgreSQL evidence does not prove a Windows/VPS rollout.

## 4. Build and run

```powershell
npm ci
npm run build:windows
if ($LASTEXITCODE -ne 0) { throw "Build failed." }
powershell -File scripts\windows\start-shahoo.ps1
```

The build script sets Nitro's `node-server` preset. The app should answer on `http://127.0.0.1:3000/api/health?type=ready`; a successful root-page response alone is not a database readiness check.

## 5. Run as a Windows service

The service installer expects NSSM to be installed separately; it no longer downloads an unverified executable. After configuring `.env` and building:

```powershell
powershell -File scripts\windows\install-service.ps1
```

The installer passes the configured `.env` values to NSSM. Restrict ACLs on the project directory, `.env`, NSSM service configuration and log directory. Verify the service account has write access to persistent media and logs.

## 6. Caddy reverse proxy and HTTPS

Use the Windows-specific Caddyfile, not the Docker Caddyfile:

`Caddyfile.windows` uses the `APP_DOMAIN` process environment variable and proxies to `127.0.0.1:3000`. Install Caddy as a persistent service (NSSM must be installed separately) using the same hostname from `.env`:

```powershell
powershell -File scripts\windows\install-caddy-service.ps1 -CaddyPath "C:\caddy\caddy.exe"
```

The script reads `APP_DOMAIN` from `.env`, validates the Caddyfile, configures automatic restart and log rotation, and refuses to replace an existing service unless `-Force` is supplied. Review an existing Caddy service before using `-Force`. The Docker `Caddyfile` instead proxies to the Compose service name `app`; it is not suitable for native Windows execution.

Before expecting certificate issuance, point both the hostname in `APP_DOMAIN` and `www.` plus that hostname to the server's public IP; allow inbound TCP 80/443. HTTPS issuance and renewal were not tested in this source-only audit.

## 7. Backup, restore and monitoring

```powershell
powershell -File scripts\windows\backup-db.ps1
powershell -File scripts\windows\monitor-health.ps1
```

The backup script validates its dump with `pg_restore --list`. Restore is destructive and requires typing `RESTORE`:

```powershell
powershell -File scripts\windows\restore-db.ps1
```

Use `-Force` only when an operator deliberately chooses to bypass the interactive confirmation. The monitor can send alerts if `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID` or `BALE_WEBHOOK_URL` are configured in `.env`.

### Versioned upgrades and rollback on a rehearsal host

Use this procedure on a disposable Windows host with synthetic data before requesting a target-host window. Record the results in [#27](https://github.com/shahoo-workspace/shahoo/issues/27) and [#16](https://github.com/shahoo-workspace/shahoo/issues/16).

1. Stage each reviewed commit in its own directory, for example `C:\Shahoo\releases\<commit>`. Keep the prior directory intact. Use a stable `C:\Shahoo\current` junction for service and task entry points. Keep media, backups and protected operator settings outside both releases. Provision runtime-only settings at the location the candidate scripts read. Preserve ACLs and persistent log/heartbeat paths across the switch.
2. Build the candidate before taking the old service offline. Check its server entry, Node version and migration file list. Record the old and new SHAs, current junction target, migration ledger and expected schema compatibility. Inspect NSSM's application, arguments and working directory and each scheduled task's action. If any points directly to an old release, the junction switch alone will leave mixed versions running. Correct and verify those bindings on the isolated host first. The installer starts the service and its install-time arguments depend on the resolved project path.
3. Quiesce writes and disable and drain the inventory worker before the final backup. Stop the web service. Capture database and media together, record file sizes and checksums, and validate both in independent scratch destinations. Verify migration ledger, representative synthetic orders, inventory and media reads. An archive listing alone is insufficient. Preserve the originals and both release directories.
4. With all writers stopped, apply only the approved forward migration plan to the intended rehearsal database. Verify the resulting ledger before switching code. On an error, keep the service and worker stopped, retain the previous junction target and record which migrations actually committed. Never infer schema state from the exit status alone.
5. Switch only the junction to the prepared candidate while the site is quiescent. Verify its resolved target, service settings, task actions, access permissions and persistent media path. Start the web service, check HTTPS readiness and a synthetic order read, then enable and observe a successful worker run. Record elapsed downtime. Keep external providers disabled throughout the rehearsal.
6. Rehearse a failed health check as well as a successful upgrade. If the prior binary is verified compatible with the current schema, quiesce writers, return the junction to the prior directory, verify bindings, then repeat readiness and worker checks. Switching code leaves the database ledger unchanged. If compatibility is unknown or data recovery is required, keep writers stopped and validate the saved database and media in scratch. Replacing a live destination or losing writes since backup requires a separate owner decision and recovery plan. See the [backup and restore runbook](BACKUP_RESTORE_RUNBOOK.md).

## 8. Not yet verified

- Native Windows build and service startup
- NSSM service restart and secret ACLs
- Caddy service registration, certificate issuance and renewal
- PostgreSQL migration and concurrent workload on Windows
- Backup/restore drill and media backup
- Real PayPing, SMS.ir, shipping-provider and Torob integrations

### Windows operator settings

Keep the app account limited to its database, logs and media directory. Put restore/bootstrap credentials in an administrator-only file and pass its name with `-EnvFile` to the corresponding scripts. The web service imports only runtime settings. Set the local media path to an absolute Windows directory. Run `scripts/windows/setup-server.ps1` to schedule the independent inventory worker. Its five-minute task ignores overlapping runs, allows missed starts, and limits each invocation to four minutes. The trigger repeats for 3,650 days from registration, like the monitor trigger. Re-register both before that period expires. The worker account needs write access to `logs/worker-heartbeat`. Only a successful invocation refreshes it. The host monitor reports a missing heartbeat or one older than fourteen minutes (two intervals plus one task timeout). A missing heartbeat is expected until the first successful run. A failed database restore leaves the worker disabled and the web service stopped until an operator verifies recovery.

In the content panel enter public contact details, support hours, order follow-up and telephone return instructions when known. Empty details are valid. In the offers panel set delivery methods, charges and delivery estimates (method description). Publish the shipping, terms, returns and privacy pages from the content panel. Online return submissions and online return processing are disabled. Product specifications can hold verified ingredients, allergens, origin, lot information and shelf-life details from the actual label. Use the natural-product filter only for the corresponding catalog classification.
