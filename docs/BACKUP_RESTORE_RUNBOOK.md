# SHAHOO — Backup, Restore & Disaster-Recovery Runbook

**Status (2026-12-02):** operational scripts and disposable local/CI recovery evidence exist. The Issue #28 Windows controlled-restore change is merged in PR #72; final main `297fe9a` passed all eight executable [CI jobs](https://github.com/shahoo-workspace/shahoo/actions/runs/46826733365) and [CodeQL](https://github.com/shahoo-workspace/shahoo/actions/runs/46826731546). The local-publication evidence below is historical; #28 remains open for the target-VPS criterion. No owner Production host, external backup target or owner-VPS recovery drill was exercised by this change.

## 1. What exists now

| Capability | Source implementation | Verification status |
|---|---|---|
| PostgreSQL logical backup | `scripts/linux/backup-db.sh`, `scripts/windows/backup-db.ps1` | Source-reviewed; runtime not executed here |
| Backup validation | `pg_restore --list` before finalizing the dump | Executed for protected dumps in the disposable #28 fixture; independent snapshot restore passed. No Production database used. |
| PostgreSQL restore | `scripts/linux/restore-db.sh`, `scripts/windows/restore-db.ps1` | Linux retains explicit destructive replacement; Windows uses the controlled recovery procedure below. Disposable evidence is separate from target-host acceptance. |
| Media archive | `scripts/linux/backup-media.sh`, `scripts/linux/restore-media.sh` | Source-reviewed; not executed |
| Retention | Database and media archive rotation by configured age on Linux and Windows | Source-reviewed; not executed |
| Monitoring | Linux Docker health checks and Windows host checks | Source-reviewed; not installed as scheduled tasks |
| Encryption | Not implemented | OPEN |
| Off-site replication | Not configured | OPEN |
| WAL archiving / PITR | Not configured | OPEN |
| Full owner-host disaster-recovery drill | Not executed on owner VPS | Disposable database/media CI exists; target-host operational acceptance remains #16 |

The 3-2-1 policy, RPO 15 minutes, and RTO 4 hours are **targets**, not achieved guarantees.

## 2. PostgreSQL logical backup — Docker/Linux

```bash
cd /opt/shahoo
scripts/linux/backup-db.sh /opt/shahoo/backups/database 30
```

The script runs `pg_dump` inside the private database container as the bootstrap database administrator, validates the custom-format archive with `pg_restore --list`, then atomically renames it. It does not publish port 5432.

## 3. Media backup — Docker/Linux

```bash
cd /opt/shahoo
scripts/linux/backup-media.sh /opt/shahoo/backups/media 30
```

The archive covers `/app/storage/media`, which is backed by the persistent `shahoo_media_data` volume. The second argument sets retention days (default 30). Restore rejects absolute paths, traversal entries and unexpected archive roots. Keep the database dump and media archive from the same recovery window.

## 4. Restore — explicit destructive operation

First verify the archive and choose the intended target. Then run:

```bash
scripts/linux/restore-db.sh /path/to/shahoo_db_YYYYMMDD_HHMMSS.dump
scripts/linux/restore-media.sh /path/to/shahoo_media_YYYYMMDD_HHMMSS.tar.gz
```

Both scripts require typing `RESTORE`. The database restore uses the bootstrap administrator to drop/recreate the target database, pre-creates required extensions/timezone, then authenticates as that administrator and uses `pg_restore --role` to create objects as the NOLOGIN migration owner. A preflight verifies that owner exists, is nonprivileged and can be selected by the administrator before stopping services or dropping the database. After restore, the shared bootstrap SQL reapplies runtime DML grants and read-only migration-ledger access. They stop `app` and `worker`; if stopping fails before destructive work, the scripts attempt to restart services. If database/media replacement has begun and restore fails, services intentionally remain stopped so an operator can inspect or recover the state rather than serving a partial restore. Never test against Production.

Windows native database and media operations are under `scripts/windows/`:

```powershell
powershell -File scripts\windows\backup-db.ps1
powershell -File scripts\windows\backup-media.ps1
powershell -File scripts\windows\restore-db.ps1 -ExpectedDatabase shahoo_db -ExpectedHost 127.0.0.1 -ExpectedPort 5432
powershell -File scripts\windows\restore-media.ps1
```

Native DB backup defaults to `.env.backup`, containing only the runtime database URL; restore/bootstrap retain administrator-only `.env.admin`. Configure both explicit URLs for one destination with distinct runtime/admin roles in the latter and protect it with `scripts/windows/protect-admin-env.ps1`. Readers reject missing/unprotected or mixed-target configuration before database work. Follow [Windows identity/ACL preparation](WINDOWS_SERVER_DEPLOYMENT.md#dedicated-identities-and-acl-preparation-issue-23) before installing services/tasks: web uses `.env`, worker `.env.worker`, media backup `.env.media` and monitor `.env.monitor`. Preparation derives task files without printing values; regenerate them with services stopped/tasks disabled after source changes. The monitor has no DB credential, and runtime/task identities cannot read `.env.admin` or DPAPI-encrypted `.env.tasks`; the latter is used only by the original provisioning administrator for S4U registration. This source separation does not prove target-host/reboot acceptance; #23 remains open.

### Windows controlled database recovery (Issue #28)

The native Windows procedure does **not** drop the selected database. This changes operational recovery; it does not authorize running it on Production or the owner VPS. Use only a trusted archive: PostgreSQL logical restores execute archive-supplied SQL. A migration-ledger match is a compatibility gate, not evidence that an untrusted archive is safe.

1. Independently confirm the direct server, port, database and recovery window, quiesce all external writers, then supply `-ExpectedDatabase`, `-ExpectedHost` and `-ExpectedPort`. These must match both URLs in protected `.env.admin`; `-Force` skips only the interactive prompt. System databases and names outside the supported 40-character ASCII identifier subset fail closed. Pick one compatible native-client directory with `-PostgresBin`; no PATH guessing. URL query options/poolers are not supported by this native procedure; do not strip TLS requirements to make a connection work. It requires a direct administrator with PostgreSQL superuser privileges and already reviewed isolated runtime/NOLOGIN migration roles. Managed-provider recovery requires its own approved procedure.
2. A per-destination host mutex prevents concurrent local restores. A fresh `restore-<random>` subdirectory below `BackupDir` is sealed for Administrators/SYSTEM before copying data. Reparse-point ancestors are rejected. The selected archive is copied there once to avoid changing the input between validation and restore. Trust/protect the backup source and parent paths against other administrators. Raw PostgreSQL diagnostics are suppressed; operator-facing errors contain no SQL or credential values.
3. Stop the application and worker, preserving their previous enabled/running states; refuse remaining database clients. Create independent `pre-restore.dump` via `pg_dump` and check its TOC with `pg_restore --list` before creating a scratch database. This directory is outside the ordinary `shahoo_backup_*` retention glob. It is local recovery evidence, not an encrypted or off-site backup.
4. Restore the input into a uniquely named scratch database with `--single-transaction --exit-on-error --no-owner --no-privileges`, recreate the two supported extensions as administrator, restore objects as the migration owner and apply database-local runtime grants. No role password is changed. Validate the exact root migration ledger for this release, required orders/products tables, all public table reads, valid indexes/constraints and runtime DML/read-only-ledger access. The current 19-file inventory is `0002`–`0020`; older/newer archives require a separate compatibility/upgrade review. Validation does not compare business semantics or media consistency.
5. Fence both database connections and terminate any late sessions. In one PostgreSQL transaction, check the original target OID and rename the original to `<database>_prior_<random>` and scratch to the target. Failure of the second rename rolls back the first. Reopen and revalidate the new target, then restore only previously running/enabled writers. Verify application readiness and matching media before reopening external traffic. Keep all other database operators excluded throughout the maintenance window; the host mutex does not coordinate another machine.
6. Before cutover, failure attempts to reopen the untouched original if fenced and restore previous service/worker state. After any cutover attempt, failure or lost acknowledgment leaves the app stopped and worker disabled. Never assume a network error means COMMIT failed. Inspect database names, OIDs and `datallowconn` from the maintenance database, and retained files before an explicit recovery decision. The script does not automatically delete, switch back or reopen an ambiguous target.

The original database remains intact under its `_prior_` name with connections disabled on success; failed scratch databases and protected input/list/snapshot artifacts are deliberately retained for operator recovery. They consume disk and may contain sensitive data. Record their names, reconcile application/media and writes since backup, then authorize cleanup separately. Do not blindly rerun, delete retained databases, or invoke the old destructive procedure as a shortcut. Native connections and psql locks use 10-second timeouts; psql validation statements use a five-minute timeout. PostgreSQL dump/restore tools can override statement timeouts and require operator monitoring/capacity planning; these are not bounded scheduled jobs. Larger workloads require a reviewed operational plan. An interrupted operator process may require the same manual state inspection.

**Local verification — 2026-12-02:** actual PostgreSQL 16 Alpine in an isolated `--network none` container with synthetic rows and a one-entry fixture migration ledger; PowerShell 7.5.4 from the official release, published SHA-256 verified. Eleven state-machine scenarios cover wrong destination, invalid archive, dump interruption, restore-command interruption, readable-TOC/truncated-data failure, migration mismatch, actual validation-session termination, real SQL failure between the two renames, lost acknowledgment before and after a real COMMIT, and success. The original database OID/rows and writer states are asserted on failures; success checks restored rows and intact/fenced prior database. A protective snapshot is independently restored into another disposable database. Linux substitutes only Windows service/task and ACL boundaries; this is local-real PostgreSQL plus simulated Windows lifecycle, **not NTFS/service/owner-host evidence**. The existing native Windows harness also invokes these regressions with real NTFS ACL handling and then runs its actual service/task/application recovery path. Native results subsequently passed in PR #72 and on merged main `297fe9a`, as recorded in [Issue #28](https://github.com/shahoo-workspace/shahoo/issues/28#issuecomment-7337180621). The owner-VPS exercise remains open in #16/#28.

`restore-media.ps1` separately preserves the prior media directory under administrator-only `.pre-restore-*`, retains the prepared destination ACL and rejects reparse points and unsafe archive paths. It is not changed by #28. Linux database restore remains destructive and is not upgraded by this Windows-specific change.

## 5. Scheduling

Linux example (after validating paths, permissions and service account):

```cron
0 3,15 * * * cd /opt/shahoo && ./scripts/linux/backup-db.sh
0 4 * * * cd /opt/shahoo && ./scripts/linux/backup-media.sh
*/5 * * * * cd /opt/shahoo && ./scripts/linux/monitor-health.sh
```

Windows scheduled tasks are registered by `scripts/windows/setup-server.ps1`. The four tasks use independent S4U/Limited batch identities and scoped configuration/write paths; SYSTEM is not a fallback. Review their actual tokens, local/domain batch-logon policy, ACLs and external binary/ancestor integrity on the authorized host. See the [Windows identity instructions](WINDOWS_SERVER_DEPLOYMENT.md#dedicated-identities-and-acl-preparation-issue-23).

## 6. Required work before Production approval

- Configure encrypted backups with a separately stored encryption key.
- Configure an independent off-site destination and verify object retention/immutability.
- Configure PostgreSQL WAL archiving and PITR only after choosing and testing a supported archive tool.
- Back up and restore roles/globals and all media, not only the public schema.
- Run a restore drill on a disposable PostgreSQL instance with representative media.
- Compare migration state, row counts, indexes, and media references after restore.
- Record actual RPO/RTO measurements and the operator responsible.
- Alert on failed backup, stale backup, disk pressure, and failed restore.
- Never claim PITR, encryption, off-site recovery, or a successful restore until evidence exists.

### Role-aware disposable verification — 2026-12-01

For [#25](https://github.com/shahoo-workspace/shahoo/issues/25), `bash scripts/test-db-bootstrap.sh` exercised a fresh PostgreSQL 16 container, all 19 root migrations, conversion from runtime ownership with retained synthetic data/history, and scratch dump/restore under the NOLOGIN owner. Runtime DML/identity operations passed; protected DDL and ledger writes were rejected. A simulated missing-owner preflight rejected restore before stop/drop. This is local-real PostgreSQL plus mocked shell-control-flow evidence. It does not complete [#28](https://github.com/shahoo-workspace/shahoo/issues/28)'s snapshot/scratch-validation/controlled-swap acceptance, or a target VPS/Production drill. Preserve that separate approval and recovery boundary.
