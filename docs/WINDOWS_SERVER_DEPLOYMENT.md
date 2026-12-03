

## Optional IIS trust prerequisite — 2026-12-03

The supported Caddy path remains unchanged. If an operator chooses the legacy IIS/ARR web.config, first review [the proxy/IP contract and delegated-variable prerequisites](SECURITY_HARDENING.md#proxy-trust-and-ip-identity--2026-12-03). Allow only the four documented forwarding variables, verify direct TLS termination/loopback Node binding and spoofed HTTP/TLS requests on the authorized host, then enable SHAHOO_TRUST_PROXY. The template now replaces incoming IP/scheme/Forwarded values; it does not install IIS, configure TLS bindings, response headers or a trusted outer CDN. Existing IIS installations need that explicit preparation before adopting the new template. Agent tests parse XML and execute real loopback Caddy only; actual IIS/ARR/owner-VPS acceptance remains unverified. No host configuration was changed.

# SHAHOO — Native Windows Server Deployment Guide

**Target:** Windows Server 2022/2025 or Windows 10/11 Pro on a dedicated VPS.  
**Status:** the merged baseline passed disposable native Windows CI. The Issue #23 identity changes below require their own exact-head Windows CI; owner-host installation/reboot remains unverified.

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

The [Windows runtime template](../.env.windows.example) deliberately excludes database-administrator, migration and host-monitor credentials. The [operator template](../.env.windows.admin.example) contains explicit runtime/admin URLs for the same database with distinct users. Protect `.env.admin` before bootstrap or restore. Scheduled backup uses only the runtime database credential in `.env.backup`. Keep optional host-alert credentials in the separate protected [monitor template](../.env.windows.monitor.example), copied to `.env.monitor`; it contains no database credentials. The operator-file helper removes inherited ACLs and permits only SYSTEM and built-in Administrators. Identity preparation additionally gives the dedicated monitor account read-only access to `.env.monitor`; readers verify the protected ACL/administrator owner before reading values. Missing/unprotected files, duplicate keys, conflicting targets and a combined runtime/operator file fail closed. Runtime media must use a fully qualified drive or UNC path; Docker `/app/storage/media` and relative paths are rejected by the native media tools.

For an existing installation, privately split the existing approved values and verify destinations before upgrading scripts. This procedure does not rotate provider/database credentials. Do not copy the Docker template into the Windows runtime file. Bootstrap/restore default to `.env.admin`; web uses `.env`; monitor uses `.env.monitor`. The explicit identity preparation below generates `.env.worker` and `.env.backup` with only the runtime `DATABASE_URL`, and `.env.media` with only the local-media selection/path. Re-run preparation with services stopped and tasks disabled after changing those source values; task copies do not refresh themselves. Do not print their contents or commit them.

### Dedicated identities and ACL preparation (Issue #23)

Build first, then prepare a dedicated **physical** release directory from an elevated administrator session on an authorized host. Review/save the existing ACLs and service/task bindings for recovery first. Stop the application and Caddy and disable/drain all SHAHOO scheduled tasks. Stop any manually launched SHAHOO processes too. The script refuses running services, non-disabled tasks, reparse points, drive roots, overlapping release/media/backup roots and unrelated private `.env*` files. Do not run it against a shared development tree, a `current` junction, a system directory or a live host without its approved maintenance window.

```powershell
powershell -File scripts\windows\prepare-identities.ps1 -Apply
powershell -File scripts\windows\install-service.ps1
powershell -File scripts\windows\install-caddy-service.ps1 -CaddyPath "C:\caddy\caddy.exe"
powershell -File scripts\windows\setup-server.ps1
```

If using a different service name, pass the same `-AppService`/`-ProxyService` to preparation and `-ServiceName` to its installer. Existing service/task accounts are not silently adopted: dedicated task accounts must have the expected provisioning marker, be enabled and have no local group memberships other than optional Users. Preparation creates four local batch accounts with random, undisclosed passwords. It stores only DPAPI CurrentUser-encrypted registration credentials in administrator-only `.env.tasks` (never commit/copy its contents). Microsoft requires a password when an administrator registers a different user's S4U task: the COM registration call receives it only in process memory; Task Scheduler does not retain it. Re-registration must use the original provisioning administrator/DPAPI profile; a lost profile, changed account password or missing credential store requires an explicit reviewed recovery/reprovisioning plan, never SYSTEM fallback. See [Microsoft task security contexts](https://learn.microsoft.com/en-us/windows/win32/taskschd/security-contexts-for-running-tasks). Tasks use S4U, Limited run level and their own identity. Preparation grants each dedicated account batch logon and denies interactive/RDP/inbound Windows network logon using per-account LSA rights; it does not replace group/domain policy. Canonical local account names are supplied to Task Scheduler and registered SIDs are checked in CI. Domain policy can still deny batch logon; resolve that explicitly on the authorized host, never fall back to SYSTEM/Highest. S4U does not provide Windows-integrated remote/UNC credentials. Local NTFS media is supported; UNC media requires a separate identity/ACL review. S3 web configuration remains supported, but local media backup/restore still refuses S3; use the approved object-storage recovery path instead.

| Identity | Configuration readable | Write scope |
| --- | --- | --- |
| `NT SERVICE\ShahooStore` | `.env` and its protected NSSM Parameters key | `logs/app`, local media |
| `NT SERVICE\Caddy` | no private env file; installer injects hostname and state paths only | `logs/caddy`, including certificate/config state |
| `ShahooWorker` | `.env.worker` (runtime DB only) | `logs/worker` |
| `ShahooDbBackup` | `.env.backup` (runtime DB only, no owner/admin role) | `logs/db-backup`, `C:\shahoo-backups\database` |
| `ShahooMediaBackup` | `.env.media` (media selection/path only) | `logs/media-backup`, `C:\shahoo-backups\media`; media itself is read-only |
| `ShahooMonitor` | `.env.monitor` (alert credentials only) | `logs/monitor`; worker heartbeat is readable; backups expose directory metadata, not content |

SYSTEM and built-in Administrators retain control. Code/dependencies are read/execute only for these identities. `.env.admin` and legacy log files stay administrator-only. NSSM Parameters registry ACLs exclude the other runtime/task accounts. Protect the release/data ancestors and external Node, PowerShell, NSSM, PostgreSQL and Caddy binaries against non-administrator replacement too; sealing child ACLs does not establish parent/binary integrity or full host isolation. Record target-host policy, ACL and access checks before approving release.

The native CI harness now runs actual virtual-service/S4U tokens, checks denied unrelated-secret/code/registry access and allowed scoped writes, runs the real worker/backup/monitor tasks and restarts the service. This does not prove a real reboot, target VPS access, DNS/ACME renewal or external alert delivery. Keep [#23](https://github.com/shahoo-workspace/shahoo/issues/23) open until its remaining host acceptance is independently verified.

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

The installer explicitly selects `NT SERVICE\<ServiceName>`, passes runtime settings to NSSM, and seals the Parameters registry key. Run identity preparation first. Only the application identity can read `.env`; its writes are limited to `logs/app` and configured local media. The service must not run as SYSTEM.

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

Scheduled backup selects an explicit `-PostgresBin` (default `C:\Program Files\PostgreSQL\16\bin`); it does not inherit the administrator shell's PATH. Pass the compatible client directory to `setup-server.ps1` and direct backup calls when different. For a managed database or pg_ctl process with no applicable Windows DB service, use `setup-server.ps1 -DatabaseRunsOutsideWindowsService`; application readiness/DB checks remain mandatory, while the unrelated Windows DB-service probe is inapplicable. The local-service probe remains the default.

The backup script validates its dump with `pg_restore --list`. Media restore preserves the prepared destination ACL, makes the retained pre-restore tree administrator-only and rejects reparse points; a missing/unprepared media destination fails closed. Database recovery now uses the snapshot/scratch/retained-database procedure in [the backup/restore runbook](BACKUP_RESTORE_RUNBOOK.md#windows-controlled-database-recovery-issue-28). It requires a trusted archive, a separately approved maintenance window, explicit destination matching and typing `RESTORE`:

```powershell
powershell -File scripts\windows\restore-db.ps1 -ExpectedDatabase shahoo_db -ExpectedHost 127.0.0.1 -ExpectedPort 5432
```

Use `-Force` only when an operator deliberately chooses to bypass the interactive confirmation. The monitor can send alerts if `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID` or `BALE_WEBHOOK_URL` are configured in `.env.monitor`. Never test with live alert credentials in the disposable harness.

### Versioned upgrades and rollback on a rehearsal host

Use this procedure on a disposable Windows host with synthetic data before requesting a target-host window. Record the results in [#27](https://github.com/shahoo-workspace/shahoo/issues/27) and [#16](https://github.com/shahoo-workspace/shahoo/issues/16).

1. Stage each reviewed commit in its own directory, for example `C:\Shahoo\releases\<commit>`. Keep the prior directory intact. A `C:\Shahoo\current` junction may identify the selected release, but run ACL preparation against its physical release directory; validate all resolved service/task bindings. Keep media, backups and protected operator settings outside both releases. Provision runtime-only settings at the location the candidate scripts read. Preserve ACLs and persistent log/heartbeat paths across the switch.
2. Build the candidate before taking the old service offline. Check its server entry, Node version and migration file list. Record old/new SHAs, current junction target, migration ledger and expected schema compatibility. Inventory custom command-line flags before upgrading: the three installer-owned fields are replaced in full, not merged with unknown prior arguments. Both installers now preflight paths/config, stop and wait for an existing service, rewrite and read back NSSM `Application`, `AppDirectory` and `AppParameters`, then restart with the same virtual identity. They write argument strings directly as NSSM registry values so Windows PowerShell 5.1 cannot strip literal quotes from paths containing spaces. Binding values must resolve to physical absolute local drive paths without `%` environment expansion or control characters; UNC bindings fail closed. The selected Caddy command is resolved to its absolute executable path before validation. The Caddy installer still requires explicit `-Force` for an existing service. Custom service names receive unique default display labels; explicit `-DisplayName` overrides must also be unique. Preflight rejects a key used as another display name, a desired label belonging to another service or an existing ambiguous label. Some NSSM builds canonicalize through display names even when passed a key. Labels are therefore set/read back through exact-key SCM before NSSM configuration; repair an ambiguous existing installation only through a separately reviewed SCM procedure, never by guessing with NSSM. Use one operator at a time; the stopped-service check and registry writes are not a cross-process transaction. A partial write/readback failure leaves the service stopped; inspect settings and explicitly reapply a known compatible release, never start a partly changed service.
3. Quiesce writes and disable and drain the inventory worker before the final backup. Stop the web service. Capture database and media together, record file sizes and checksums, and validate both in independent scratch destinations. Verify migration ledger, representative synthetic orders, inventory and media reads. An archive listing alone is insufficient. Preserve the originals and both release directories.
4. With all writers stopped, apply only the approved forward migration plan to the intended rehearsal database. Verify the resulting ledger before switching code. On an error, keep the service and worker stopped, retain the previous junction target and record which migrations actually committed. Never infer schema state from the exit status alone.
5. Select the prepared candidate while the site is quiescent. A junction switch alone does not rewrite NSSM or scheduled tasks. After the approved migration/ledger checks, rerun `install-service.ps1` from the selected physical release with the same reviewed `-ServiceName`, runtime env and port; rerun `install-caddy-service.ps1` with the same proxy name, explicit selected `-CaddyPath` and `-Force`. These commands start their services; do not invoke them before the database/schema/media are ready. Verify all three registry bindings, virtual identities, runtime env isolation, HTTPS readiness and a synthetic order read. Rebind scheduled-task actions through the reviewed setup procedure using the original provisioning administrator/DPAPI credential store; keep the worker disabled until its release path/settings/credentials are verified, then enable and observe a successful run. Record downtime and retain prior binaries, data and recovery artifacts. Keep external providers disabled throughout the rehearsal.
6. Rehearse a failed health check as well as a successful upgrade. If the prior binary is verified compatible with the current schema, quiesce writers, return the junction to the prior directory, verify bindings, then repeat readiness and worker checks. Switching code leaves the database ledger unchanged. If compatibility is unknown or data recovery is required, keep writers stopped and validate the saved database and media in scratch. Replacing a live destination or losing writes since backup requires a separate owner decision and recovery plan. See the [backup and restore runbook](BACKUP_RESTORE_RUNBOOK.md).

The #27 candidate adds a disposable native CI binding rehearsal in `scripts/windows/test-release-bindings.ps1`, invoked by the existing host harness. It creates fresh random virtual services and three tiny synthetic Node/Caddy HTTP releases in paths with spaces, bound only to loopback ephemeral ports. It verifies A→B bindings and response markers, rejects an invalid proxy candidate without stopping B, detects a 503 candidate and explicitly reapplies A for code rollback. Twelve portable registry/name-isolation controls cover write/readback failure, invalid state/input and ambiguous service labels. The native fixture also verifies original store bindings and readiness remain intact. Initial native CI exposed shared-label misselection; the next run proved A→B bindings but exposed an incorrectly constructed negative config. The final negative case inserts an unknown global option while retaining admin-off, automatic-HTTPS-off and loopback limits; matching Caddy 2.11.9 validation locally accepted the valid config and rejected that option. Final exact-head results must be checked in #27/the linked PR. This validates installer/service binding behavior only: no shop schema/data is migrated, no provider or certificate service is called, no task/reboot/full release is rehearsed on the owner host. Native results must be verified on the exact candidate head; local PowerShell syntax/mocked registry tests alone are insufficient. Successful and failed owner-VPS upgrades remain #27/#16 acceptance gates.

## 8. External acceptance still required

Merged main `297fe9a` passed build, virtual/S4U identity and database/media recovery checks on disposable Windows CI, including #72 controlled database restore. The #27 release-binding candidate requires its own exact-head native result; consult its linked Issue/PR. Regardless of CI results, the following remain unverified on the owner host:

- Installation, local/domain policy, least-privilege ACLs and actual reboot
- Service/task restart, DB/media/log access after reboot and external executable/ancestor integrity
- Public DNS, HTTPS certificate issuance and renewal
- Target-host database workload and independently validated backup/restore recovery
- Real PayPing, SMS.ir, shipping-provider and Torob integrations

### Windows operator settings

Keep the app account limited to its database, logs and media directory. Put restore/bootstrap credentials in an administrator-only file and pass its name with `-EnvFile` to the corresponding scripts. The web service imports only runtime settings. Set the local media path to an absolute Windows directory. Run `scripts/windows/setup-server.ps1` to schedule the independent inventory worker. Its five-minute task ignores overlapping runs, allows missed starts, and limits each invocation to four minutes. The trigger repeats for 3,650 days from registration, like the monitor trigger. Re-register both before that period expires. The worker account needs write access to `logs/worker/worker-heartbeat`. Only a successful invocation refreshes it. The host monitor reports a missing heartbeat or one older than fourteen minutes (two intervals plus one task timeout). A missing heartbeat is expected until the first successful run. A database failure before cutover attempts to restore the prior service/worker state. Once cutover is attempted, a failure or ambiguous acknowledgment leaves writers stopped/disabled for operator inspection; the original database and protective dump are retained. See the controlled recovery runbook.

In the content panel enter public contact details, support hours, order follow-up and telephone return instructions when known. Empty details are valid. In the offers panel set delivery methods, charges and delivery estimates (method description). Publish the shipping, terms, returns and privacy pages from the content panel. Online return submissions and online return processing are disabled. Product specifications can hold verified ingredients, allergens, origin, lot information and shelf-life details from the actual label. Use the natural-product filter only for the corresponding catalog classification.
