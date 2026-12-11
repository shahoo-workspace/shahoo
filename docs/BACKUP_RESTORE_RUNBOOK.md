# SHAHOO — Backup, Restore and Recovery Runbook

Procedures for logical PostgreSQL backups, media archives, restore, post-restore checks and restore drills on Docker/Linux and native Windows. Installation: [Windows](WINDOWS_SERVER_DEPLOYMENT.md), [Docker/Linux](VPS_DEPLOYMENT.md); role model and migrations: [SELF_HOSTING_ARCHITECTURE.md](SELF_HOSTING_ARCHITECTURE.md).

**Status:** the scripts below exist and the Windows controlled restore and Linux bootstrap/restore paths are exercised on disposable PostgreSQL 16 in CI. **No restore has been performed on the owner's VPS**, and encryption, off-site copies and PITR are not configured. RPO 15 minutes / RTO 4 hours and a 3-2-1 policy are targets, not guarantees. Never test any procedure against Production.

## 1. Capabilities and gaps

| Capability | Implementation | State |
| --- | --- | --- |
| Logical DB backup (custom format, validated with `pg_restore --list`, atomic rename, retention) | `scripts/linux/backup-db.sh`, `scripts/windows/backup-db.ps1` | available |
| Media archive (local storage only) | `scripts/linux/backup-media.sh`, `scripts/windows/backup-media.ps1` | available; S3 media must be backed up at the bucket |
| DB restore | Linux: destructive drop/recreate. Windows: snapshot → scratch → rename, original retained | available; not run on owner host |
| Media restore | `restore-media.sh` / `restore-media.ps1` | available |
| Scheduling and freshness alerts | cron (Linux), `setup-server.ps1` tasks (Windows), monitor scripts | available; verify on host |
| Encrypted off-site copy (age public key + rclone, size-verified, idempotent) | `scripts/linux/offsite-backup.sh`, `scripts/windows/offsite-backup.ps1` | available; Linux tested with a stub remote, Windows not yet run; needs the owner's storage account and key (section 7.1) |
| WAL/PITR, roles/globals backup | — | **not implemented** |

## 2. Roles used by backup and restore

- **Administrator** (`POSTGRES_USER` in Docker; user of `RESTORE_DATABASE_URL` in Windows `.env.admin`): runs restores and the Docker backup; superuser.
- **Schema owner** `MIGRATION_DB_USER` (default `shahoo_migrator`): **NOLOGIN**, unprivileged. Restores create objects as this role (`pg_restore --role`/`SET ROLE`); it must exist and be selectable by the administrator before any restore starts.
- **Runtime** `APP_DB_USER`: DML only; `audit_logs` SELECT/INSERT; `_migrations` SELECT. The Windows scheduled backup authenticates as runtime (`.env.backup`) and has no admin credential.

Dumps contain only the database: roles and passwords (cluster globals), media, secrets, TLS and host configuration must be recovered separately. Keep the database dump and media archive from the same window.

## 3. Docker/Linux

**Backup** (defaults shown; second argument = retention days):

```bash
cd /opt/shahoo
scripts/linux/backup-db.sh /opt/shahoo/backups/database 30     # pg_dump -Fc inside the db container as POSTGRES_USER
scripts/linux/backup-media.sh /opt/shahoo/backups/media 30     # tar of /app/storage/media (volume shahoo_media_data)
```

**Restore** — destructive; verify the archive and target first. Both scripts ask you to type `RESTORE`:

```bash
scripts/linux/restore-db.sh /path/to/shahoo_db_YYYYMMDD_HHMMSS.dump
scripts/linux/restore-media.sh /path/to/shahoo_media_YYYYMMDD_HHMMSS.tar.gz
```

`restore-db.sh` first verifies the NOLOGIN owner exists and is selectable, then stops `app` and `worker`, drops and recreates the database owned by the migration owner, recreates `uuid-ossp`/`pgcrypto` as administrator, restores with `--no-owner --role=<owner>`, and re-runs `scripts/init-db.sql` (runtime grants, read-only ledger, `audit_logs` SELECT/INSERT). If stopping the services fails it tries to restart them; once they are stopped and the drop has begun, any failure leaves them **stopped** for inspection. `restore-media.sh` rejects absolute/traversal paths, unexpected roots, links and special files, and refuses `STORAGE_PROVIDER=s3`. On success both print "Run the post-restore checks in docs/BACKUP_RESTORE_RUNBOOK.md" — that is [section 6](#6-post-restore-checks); the Windows `restore-db.ps1`/`restore-media.ps1` print the same reminder.

## 4. Windows controlled database recovery

```powershell
powershell -File scripts\windows\backup-db.ps1      # .env.backup → C:\shahoo-backups\database, -RetentionDays 30, -PostgresBin
powershell -File scripts\windows\backup-media.ps1   # .env.media  → C:\shahoo-backups\media
powershell -File scripts\windows\restore-db.ps1 -ExpectedDatabase shahoo_db -ExpectedHost 127.0.0.1 -ExpectedPort 5432 [-DumpFile <file>]
powershell -File scripts\windows\restore-media.ps1 [-ArchiveFile <file>]
```

The Windows procedure never drops the selected database. Use only a **trusted** archive: a logical restore executes archive-supplied SQL. It requires an approved maintenance window and does not authorize running against Production.

1. **Confirm the destination.** `-ExpectedDatabase/-ExpectedHost/-ExpectedPort` must match both URLs in protected `.env.admin`; typing `RESTORE` is required (`-Force` skips only that prompt). System databases, names outside a 40-character ASCII identifier subset, URL query options and poolers are refused. Choose the client tools with `-PostgresBin` (no `PATH` guessing). The administrator must be a direct superuser; managed PostgreSQL needs its own procedure. Quiesce all external writers.
2. **Isolate inputs.** A per-destination host mutex blocks concurrent local restores. A fresh `restore-<random>` directory under `BackupDir` is sealed to Administrators/SYSTEM and the archive is copied into it once. Errors shown to the operator contain no SQL or credentials.
3. **Stop writers and snapshot.** The app service and worker task are stopped/disabled (their prior state is recorded); remaining DB clients are refused. A `pre-restore.dump` of the current database is taken and checked with `pg_restore --list`. It is local evidence, not an off-site backup, and is outside the normal retention glob.
4. **Restore into scratch and validate.** Restore into a uniquely named scratch database (`--single-transaction --exit-on-error --no-owner --no-privileges`), recreate the two extensions, create objects as the owner, apply runtime grants. Validation requires the **exact** root migration list of the running release (`migrations/*.sql`, currently 25 files `0002`–`0026`), the orders/products tables, readable public tables, valid indexes/constraints and runtime DML/read-only-ledger access. An archive taken before `0023`–`0026` fails this gate on the current release: restore it with the matching older release, or into scratch and then upgrade with the reviewed migration procedure (including the `0024` preflight). Never edit the ledger.
5. **Cut over.** Connections are fenced and late sessions terminated; in one transaction the original is renamed `<database>_prior_<random>` and scratch is renamed to the target (if the second rename fails both roll back). The target is revalidated and only previously running writers are restarted. Check readiness and media before reopening traffic.
6. **Failures.** Before cutover, the script reopens the untouched original and restores the previous service/worker state. After a cutover attempt, any failure or lost acknowledgment leaves the app stopped and the worker disabled: inspect database names, OIDs and `datallowconn` from the maintenance database before deciding. A network error does not prove COMMIT failed. The script never deletes, switches back or reopens an ambiguous target automatically.

Retained after success or failure: `<database>_prior_<random>` (connections disabled), failed scratch databases, the protected input copy, listing and snapshot. They use disk and contain sensitive data; record their names, reconcile writes since the backup, and delete only with separate authorization. Do not blindly rerun or fall back to a destructive restore. Connection/lock timeouts are 10 s and validation statements 5 min; dump/restore runtime is unbounded, so monitor large restores.

`restore-media.ps1` keeps the previous media tree as administrator-only `.pre-restore-*`, preserves the prepared destination ACL, rejects reparse points and unsafe archive paths, and fails closed on a missing/unprepared destination. Media backup/restore refuse S3.

## 5. Append-only `audit_logs` and restore

Migration `0025` adds triggers `audit_logs_append_only` (UPDATE/DELETE) and `audit_logs_no_truncate` that raise SQLSTATE 42501 for every role, including owner and administrator, and revokes those privileges from non-owner roles.

- Supported restores never delete audit rows: Linux drops/recreates the database, Windows restores into a new scratch database; `pg_restore` loads rows before triggers exist, and `DROP TABLE`/`DROP DATABASE` are not blocked. Never add `TRUNCATE`, `DELETE FROM audit_logs` or `pg_restore --data-only` into a populated table to a recovery or reset step — they fail by design.
- Purging or redacting audit history is not an operational task: it needs a reviewed migration that drops the trigger in the same transaction, plus owner approval.

Both restores leave the runtime role with only `SELECT, INSERT` on `audit_logs`: Linux re-runs `scripts/init-db.sql`; Windows `restore-db-core.ps1` revokes `UPDATE, DELETE, TRUNCATE` on it after the general runtime grant. Verify with the grant check in section 6.

## 6. Post-restore checks

Run these after **every** restore and drill, before reopening traffic. Connect with `psql` as the administrator to the restored database (Docker: `docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"`). Record results, duration and the operator.

1. **Readiness:** `curl -fsS "http://127.0.0.1:3000/api/health?type=ready"` (Docker: `docker compose exec -T app curl -fsS …`). Root page success is not enough.
2. **Migration ledger equals the release's files:**
   ```bash
   ls migrations/*.sql | xargs -n1 basename | LC_ALL=C sort > /tmp/expected
   psql -Atc 'SELECT name FROM _migrations ORDER BY name COLLATE "C"' > /tmp/applied   # add connection options
   diff -u /tmp/expected /tmp/applied
   ```
3. **Ownership:** database, `public` schema and all tables owned by the migration owner; runtime not a member of it:
   ```sql
   SELECT tableowner, count(*) FROM pg_tables WHERE schemaname='public' GROUP BY 1;
   SELECT pg_has_role('shahoo_app','shahoo_migrator','MEMBER');                     -- expect false
   ```
4. **Runtime grants:**
   ```sql
   SELECT t, p, has_table_privilege('shahoo_app', 'public.'||t, p)
   FROM unnest(ARRAY['audit_logs','_migrations','orders']) t,
        unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p ORDER BY 1,2;
   ```
   Expect `audit_logs`: SELECT/INSERT only; `_migrations`: SELECT only; `orders`: SELECT/INSERT/UPDATE/DELETE, no TRUNCATE. On Windows fix `audit_logs` as in section 5.
5. **Constraints, triggers, indexes:**
   ```sql
   SELECT conname FROM pg_constraint WHERE conname IN ('orders_status_known','orders_payment_status_known',
     'orders_stock_state_known','inventory_reserved_within_on_hand','orders_money_nonnegative');      -- expect 5 rows
   SELECT tgname FROM pg_trigger WHERE tgrelid='public.audit_logs'::regclass AND NOT tgisinternal;   -- expect 2
   SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;                                     -- expect none
   ```
6. **Data sanity and counts:** compare with the counts recorded at backup time:
   ```sql
   SELECT 'orders',count(*) FROM orders UNION ALL SELECT 'order_items',count(*) FROM order_items
   UNION ALL SELECT 'payments',count(*) FROM payments UNION ALL SELECT 'payment_attempts',count(*) FROM payment_attempts
   UNION ALL SELECT 'products',count(*) FROM products UNION ALL SELECT 'media_assets',count(*) FROM media_assets
   UNION ALL SELECT 'audit_logs',count(*) FROM audit_logs;
   SELECT count(*) FROM inventory WHERE reserved > on_hand OR reserved < 0 OR on_hand < 0;            -- expect 0
   ```
7. **Payments and queued SMS:** review `SELECT state, reconciliation_required, count(*) FROM payment_attempts GROUP BY 1,2;` and `SELECT state, count(*) FROM sms_outbox GROUP BY 1;`. Anything paid, settled or sent after the backup is missing or `pending` again (pending SMS would be re-sent by the worker). Reconcile with the provider panels ([PAYPING_CONFIGURATION_CHECKLIST.md](PAYMENT_AND_SMS_INTEGRATION.md)) before enabling the worker and reopening checkout; never infer payment state from HTTP failures.
8. **Media:** open several products and recently uploaded images through the site; restored media must match the database from the same window.
9. **Worker:** after enabling it, confirm one successful cycle (Docker: `docker compose ps worker` healthy; Windows: fresh `logs\worker\worker-heartbeat`).
10. **Windows only:** record the retained `_prior_` database and restore artifacts (section 4) for later authorized cleanup.

## 7. Scheduling

Linux (after validating paths and the executing account):

```cron
0 3,15 * * * cd /opt/shahoo && ./scripts/linux/backup-db.sh
0 4 * * * cd /opt/shahoo && ./scripts/linux/backup-media.sh
30 3,15 * * * cd /opt/shahoo && OFFSITE_AGE_RECIPIENT=age1... OFFSITE_RCLONE_REMOTE=offsite:shahoo-backups ./scripts/linux/offsite-backup.sh
*/5 * * * * cd /opt/shahoo && OFFSITE_STAGING_DIR=/opt/shahoo/backups/offsite ./scripts/linux/monitor-health.sh
```

The Linux monitor checks container health, app readiness, free disk ≥ 15 % and a backup newer than 26 h in `DB_BACKUP_DIR`/`MEDIA_BACKUP_DIR`. Windows tasks (DB 03:00, media 04:00, monitor every 5 min) are registered by `setup-server.ps1` under dedicated S4U accounts; SYSTEM is never a fallback ([Windows guide §5](WINDOWS_SERVER_DEPLOYMENT.md#5-services-and-scheduled-tasks)). Copy backups off the host on a schedule (7.1).

### 7.1 Off-site encrypted copy

1. **Key (once, NOT on the server):** on the owner's own machine run `age-keygen -o shahoo-backup.key`. Store that file offline in two places (e.g. password manager + USB in a safe). Only its public line `age1...` goes to the server. Without the private key the backups cannot be restored — losing it loses every off-site copy.
2. **Storage:** a bucket/folder at a provider other than the VPS host (ArvanCloud Object Storage, another S3-compatible provider, or SFTP to another server). Turn on versioning or object lock and a lifecycle rule (e.g. keep 90 days). Create an access key that can write and list but **not delete**. Configure it on the server with `rclone config` as remote `offsite`.
3. **Run after each DB backup:** Linux cron above; Windows: a scheduled task 30 min after the DB backup running `powershell -File scripts\windows\offsite-backup.ps1 -Recipient age1... -Remote offsite:shahoo-backups` (age.exe and rclone.exe installed under Program Files, rclone config owned by the task account).
4. **What it does:** encrypts the newest DB dump (must be < 26 h old) and media archive with the public key, checks the age header, writes a `.sha256`, uploads with `rclone copy --immutable` to `remote/YYYY/MM/`, checks the uploaded size, marks it `.sent` (re-runs skip it) and touches `last-offsite-ok`, which the Linux monitor checks when `OFFSITE_STAGING_DIR` is set. With no remote it only encrypts into staging and warns.
5. **Restore from off-site:** `rclone copy offsite:shahoo-backups/YYYY/MM/<file>.age .`, check `sha256sum -c`, then `age -d -i shahoo-backup.key -o <file> <file>.age` on a trusted machine, then the normal restore (sections 3/4).
6. **Drill:** restore one off-site copy end to end at least once before go-live and record it (section 9).

## 8. Migration and ledger checks

### 8.1 Upgrading an existing production database (e.g. `0019` → `0026`)

1. **Preflight (read-only, any time):** `DATABASE_URL=<runtime or admin URL> npm run db:preflight` (Windows: set `DATABASE_URL` in the shell, then `node scripts\migration-preflight.mjs`). It lists pending files and runs the count-only checks that `0021` and `0024` would abort on. `GO` = continue; `BLOCKED` = stop, the counts go to the owner for a data-fix decision; nothing was changed either way.
2. **Backup:** fresh DB + media backup, verified with `pg_restore --list`, plus the off-site copy (7.1). Note the row counts in section 6.
3. **Rehearse:** restore that backup into a disposable database (section 9), run the migrator there, then the section 6 checks. Time it.
4. **Window:** stop the app service and worker (`0021` takes `ACCESS EXCLUSIVE NOWAIT` locks and fails with 55P03 if anything holds them).
5. **Apply:** Docker `docker compose --profile maintenance run --rm migrate` with `SHAHOO_ALLOW_PRODUCTION_MIGRATE=1`; Windows `scripts\windows\migrate-db.ps1`. Each file is its own transaction.
6. **Verify:** a second migrator run prints `up to date`; section 6 checks; `_migrations` ends at the newest file; start app and worker; check `/api/health?type=ready`.
7. **If a file fails:** keep writers stopped, read `_migrations` to see what committed, and do not edit migrations. Either fix the data under an owner-approved plan and re-run, or restore the step-2 backup.

The checks below are what the preflight runs; they can also be run by hand.

- `_migrations` has exactly `name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now()`. A second migrator run must print `up to date` and leave `applied_at` unchanged. A filename match does not prove SQL content was unchanged; keep release checksums.
- Before upgrading a database to `0024`, run these count-only checks on an authorized copy (nonzero = stop; owner-reviewed data plan required; never print row contents to logs):
  ```sql
  SELECT count(*) FROM orders WHERE status NOT IN ('pending','awaiting_payment','pending_payment','paid','processing',
    'ready_to_ship','shipped','handed_to_carrier','delivered','cancelled','returned','refunded','refund_recorded',
    'partially_refunded','partial_refund_recorded','expired');
  SELECT count(*) FROM orders WHERE payment_status NOT IN ('unpaid','pending','pending_payment','verified','paid','failed',
    'expired','refund_recorded','partial_refund_recorded','refunded','partially_refunded');
  SELECT count(*) FROM orders WHERE stock_state NOT IN ('held','captured','released','restocked');
  SELECT count(*) FROM inventory WHERE reserved > on_hand;
  ```
- `0021` (if still pending) aborts on negative order/payment amounts or non-positive line quantity and needs `ACCESS EXCLUSIVE NOWAIT` locks on `orders`, `order_items`, `payments`, `payment_attempts` (SQLSTATE 55P03 if busy): stop writers first.
- On a failed upgrade keep writers stopped and read `_migrations` to see which files committed; each file is atomic. Prefer application rollback with compatible constraints kept; dropping a constraint needs a reviewed forward migration.

## 9. Restore drill on disposable infrastructure

Run a drill before go-live and after every schema change. Use a single-user machine, synthetic data first, then an authorized backup; dumps contain personal data — never commit or publish them. Bind only to loopback and keep passwords out of URLs, arguments and history:

```bash
set +x; set -e; umask 077
unset DATABASE_URL PGPASSWORD PGSERVICE PGOPTIONS
RUN_DIR=$(mktemp -d "${TMPDIR:-/tmp}/shahoo-drill-XXXXXXXX"); PG_CONTAINER="shahoo-drill-$(basename "$RUN_DIR")"
openssl rand -hex 32 > "$RUN_DIR/password"
printf '127.0.0.1:55432:*:shahoo_test:%s\n' "$(cat "$RUN_DIR/password")" > "$RUN_DIR/pgpass"; chmod 600 "$RUN_DIR"/*
export PGHOST=127.0.0.1 PGPORT=55432 PGUSER=shahoo_test PGDATABASE=postgres PGPASSFILE="$RUN_DIR/pgpass" PGSSLMODE=disable
docker run -d --rm --name "$PG_CONTAINER" -e POSTGRES_USER=shahoo_test -e POSTGRES_PASSWORD_FILE=/run/pg-password \
  --mount "type=bind,source=$RUN_DIR/password,target=/run/pg-password,readonly" \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,size=1g -p 127.0.0.1:55432:5432 postgres:16
until pg_isready -q; do sleep 1; done
createdb -w --template=template0 shahoo_restore
pg_restore -w --exit-on-error --no-owner --no-acl -d shahoo_restore /path/to/shahoo_db_YYYYMMDD_HHMMSS.dump
# run section 6 items 2, 5 and 6 with PGDATABASE=shahoo_restore, then clean up:
docker stop "$PG_CONTAINER"; rm -rf -- "$RUN_DIR"
```

The client `pg_dump`/`pg_restore` must not be older than the server major version. Record image digest, client/server versions, durations and results. For a full drill also restore with the real scripts on a disposable Compose project or Windows host (the role-aware paths are covered by `scripts/test-db-bootstrap.sh` and `scripts/windows/test-safe-restore.ps1`), restore the paired media archive, and start the app against the restored copy.

**Acceptance:** `pg_restore` exits 0; ledger matches the release; ownership, grants, constraints, triggers and index validity pass; counts match the backup record; representative catalog, order, payment and media reads succeed through the app; measured restore time is recorded against the RTO.

## 10. Required before production approval

- Off-site copy configured and verified (7.1): key stored offline, bucket with versioning/object lock, a no-delete access key, and one recorded restore from the off-site copy.
- WAL archiving/PITR with a tested tool, or an explicit owner deferral.
- Backup of roles/globals and all media, not only the database.
- A recorded drill (section 9) on disposable infrastructure, then on the target host, with measured RPO/RTO and a named operator.
- Alerts for failed or stale backups, disk pressure and failed restores.
- Never claim PITR, encryption, off-site recovery or a successful restore without evidence.
