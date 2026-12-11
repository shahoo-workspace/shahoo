# SHAHOO media storage, uploads and CMS media

Canonical guide for uploads, the media library, storage backends and their backup. Older dated evidence: git history (before the 2026-12-06 consolidation).

## 1. How media works

Source: `src/server/media/` (`disk.ts` adapters, `storage.ts` + `upload-request.ts` + `sanitize-image.ts` upload pipeline, `lock.ts` reference locking/cleanup), `retireMedia` in `src/server/cms/content.ts`, routes `POST /api/media-upload` and `GET /media/file/<assetId>`.

An asset is a `media_assets` row. Two kinds exist:

- **Uploaded file** — stored through the active adapter; `storage_key` is provider-qualified (`local:<name>` or `s3:<name>`, name `med-<uuid>.<jpg|png|gif>`), `public_url` is `/media/file/<id>`.
- **External HTTPS URL** — registered in the content desk with alt text; the server validates the URL (HTTPS, known image extension) but never fetches or proxies it. `storage_key` is `external:<sha256>`, `byte_size` is 0, `public_url` is the URL itself. Duplicate live URLs are refused.

Assets are attached to products via `product_images`, and referenced by banners (desktop/mobile) and article covers.

## 2. Choosing a backend

`STORAGE_PROVIDER` selects where **new uploads** go. Reads always use the provider recorded in each key (section 6).

| Target | Backend |
| --- | --- |
| Windows VPS (current self-hosting target) | Local disk on a durable NTFS path |
| Docker / Linux self-hosting | Local disk on the `shahoo_media_data` volume (compose default) |
| Vercel or any serverless/ephemeral host | S3-compatible only; never local disk |
| Development | Local disk (default `<cwd>/data/media`) |

If the current configuration is invalid, `openStorage()` returns nothing: uploads are disabled (the content desk hides the upload form; a direct upload returns "فضای ذخیره فایل تنظیم نشده است") and reads fail closed. No backend ever falls back to another.

## 3. Local disk

```
STORAGE_PROVIDER=local          # alias: disk; empty also means local
STORAGE_LOCAL_DIR=<absolute path to persistent media directory>
ALLOW_LOCAL_STORAGE=true        # required when NODE_ENV=production ("true" or "1")
```

- The directory must be durable, writable by the app, backed up and shared by every app instance. Unset `STORAGE_LOCAL_DIR` means `<cwd>/data/media` (development only).
- **Windows:** `scripts/windows/prepare-identities.ps1` requires an absolute drive-letter path (UNC needs a separately reviewed identity/ACL plan), grants the app identity Modify and `ShahooMediaBackup` read, and writes `.env.media` (`STORAGE_PROVIDER`, `STORAGE_LOCAL_DIR`) for the backup task. Re-run it after changing the media path.
- **Docker:** the app container mounts `shahoo_media_data` at `/app/storage/media` with `STORAGE_PROVIDER=local` and `ALLOW_LOCAL_STORAGE=true` by default.

## 4. S3-compatible object storage

| Purpose | Canonical | Accepted aliases (in priority order) |
| --- | --- | --- |
| Provider | `STORAGE_PROVIDER=s3` | — |
| Endpoint (S3 API, not CDN URL) | `STORAGE_S3_ENDPOINT` | `S3_ENDPOINT`, `AWS_ENDPOINT_URL_S3` |
| Bucket | `STORAGE_S3_BUCKET` | `S3_BUCKET` |
| Region | `STORAGE_S3_REGION` | `S3_REGION`, `AWS_REGION` |
| Access key ID | `STORAGE_S3_ACCESS_KEY_ID` | `S3_ACCESS_KEY`, `AWS_ACCESS_KEY_ID` |
| Secret key | `STORAGE_S3_SECRET_ACCESS_KEY` | `S3_SECRET_KEY`, `AWS_SECRET_ACCESS_KEY` |
| Key prefix (optional) | `STORAGE_S3_PREFIX` | `S3_PREFIX` |

Validation (failure = storage disabled): endpoint HTTPS (HTTP only for `localhost`/`127.0.0.1`) with no credentials, query or fragment; bucket `^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$`; region `[A-Za-z0-9-]{1,64}` (Cloudflare R2 commonly `auto`); prefix `[A-Za-z0-9/_-]{1,180}` after trimming slashes.

**Alias caveat:** an alias is used only when the higher-priority variable is *unset*. A variable set to an empty string (as `docker-compose.yml` does for every unset `STORAGE_S3_*` and `S3_*`) blocks the fallback and disables storage. Under Docker use the canonical `STORAGE_S3_*` names.

Adapter behaviour: path-style URLs (`<endpoint>/<bucket>/<prefix>/<name>`), AWS Signature V4 for PUT/GET/DELETE (PUT sends `content-type: application/octet-stream`), 30-second deadline per request including body read, no automatic retries. An aborted PUT or DELETE has an uncertain remote outcome. DELETE treats 404 as success. Unused provider response bodies are discarded unread.

The bucket must be **private**: the app reads with its own credential and serves images through `/media/file/<id>`; credentials never reach the browser. A separately configured public CDN is an alternative, not built in. The adapter does not create buckets or manage CORS, lifecycle rules, CDN domains or credentials — provision those with the provider. Keep secrets in the server secret store or the hosting platform's encrypted variables, never in Git, `.env.example` or client variables.

### Neon Object Storage

Neon exposes the AWS-standard endpoint/region/key variables but **no bucket name** — always set `STORAGE_S3_BUCKET`. Use a credential scoped to the intended branch with only `storage:read` and `storage:write` (branch credentials also cover descendant branches); never an AI Gateway credential.

Provisioned Staging (not Production):

- Project `shahoo-staging`, branch `staging` (`br-young-heart-b96c797x`), region `eu-central-1`
- Endpoint `https://br-young-heart-b96c797x.storage.c-7.eu-central-1.aws.neon.tech`, private bucket `shahoo-media`
- Credential "SHAHOO Preview Staging media 2026-12-01" (read/write) **expires 2027-03-01 00:00 UTC** — renew before then. It is injected only into Vercel Preview variables scoped to branch `feat/self-hosted-infra-remediation`; general Preview and Production have no storage configured.

Production: no Production bucket or credential exists. Never point Production at Staging; create a separate bucket and branch-scoped credential only in an approved cutover, after an upload/read/retire smoke test on Preview.

## 5. Upload behaviour

1. `POST /api/media-upload` (multipart: `file`, `alt`) requires an admin with `content.write`; unauthenticated → 401, no role → 403.
2. Request body is capped at 4 MiB + 64 KiB (→ 413); the file itself at 4 MiB.
3. `sanitizeImage` accepts only **JPEG, PNG and GIF**: max 4096 px per edge, decoded data ≤ 24 MiB, GIF ≤ 100 frames. JPEG/PNG pixels are decoded and rebuilt; GIF is structurally parsed and LZW-checked. WebP is rejected until a real decoder/encoder is installed. A rebuilt PNG may be larger than the 4 MiB input.
4. The object is written first, then the `media_assets` row and audit `content.media_uploaded` are inserted in one transaction. If the database insert fails, the object is removed. Alt text is trimmed to 120 characters.

## 6. Read behaviour

`GET /media/file/<id>` (id `med-…`):

- Unknown or soft-deleted asset → 404.
- The object is read **only** through the provider recorded in its key (`openStorageForKey`), regardless of the current `STORAGE_PROVIDER`. If the current configuration is invalid → 404 (fails closed). Old `local:` keys in production still need `ALLOW_LOCAL_STORAGE=true`; old `s3:` keys need the full S3 configuration present.
- Missing object → 404; provider error or oversize → 503. Never falls back to another store even if it holds the same filename.
- Response: stored MIME type, `cache-control: public, max-age=3600`, `x-content-type-options: nosniff`.
- Read bound: `MAX_BACKING_IMAGE_BYTES` = 4 MiB + 24 MiB + 64 KiB (29,425,664 bytes), covering PNG rebuild growth. Local reads reject non-regular or oversized files (→ 404) and read in 64 KiB chunks; S3 rejects an advertised oversize `Content-Length` and counts actual bytes (`media_read_too_large` → 503). Objects beyond the bound stay unavailable until re-uploaded; nothing is deleted or rewritten.

## 7. Library, linking and retirement

- Catalog writes need `catalog.write`, content/media writes `content.write`; all are validated server-side and audited.
- Attach an asset to a product from the library (`catalog.image_attached`). Removing an image from a product deletes only that link, never the shared asset; the primary image cannot be detached — make another image primary first. Product image order is saved as a complete permutation (up/down buttons; reorder accepts at most 20 images). Replacing a link does not delete the previous file.
- Every write that references an asset locks the live `media_assets` row first; retirement takes the same lock, so attach and retire cannot race. A retired asset never becomes live again.
- **Retire** (content desk): refused for official brand assets and for assets still used by a banner (desktop/mobile), live article cover or product image. It soft-deletes the row (`deleted_at`, audit `content.media_retired`); only after commit is the file removed, and only through the adapter that owns that exact key. A failed or mismatched-provider removal leaves an `ops_diagnostics` row of kind `media.file_cleanup`; pending cleanups are retried on the next retirement, again only by the owning adapter. External-URL assets have no file to remove.
- Retirement is not erasure: the origin returns 404 immediately, but public/browser caches can keep a copy for up to one hour.
- Lists of articles and media (content desk and product desk library) show only the 100 newest items, with local search; older items are not paged.

CMS notes: existing static pages keep their routes and slugs; new pages live in `site_pages` at `/pages/{slug}` and only published pages are public. Page/article bodies are plain Persian text (a blank line starts a paragraph; HTML is not executed). Empty article SEO title/description fall back to the owner-written title/summary. Menus, home sections and banners are ordered with up/down buttons validated as a full permutation. Banners cannot be deleted in the UI — deactivate them. Product packages are never deleted (order/inventory references) — deactivate them. Optional product fields (English name, origin, ingredients, usage/storage, SEO, attributes) are stored only when entered; the app never generates product claims.

## 8. Backups

A database backup without the matching media backup is not a complete backup: keep both, taken together and restorable together.

- **Windows local disk:** task `SHAHOO_Daily_Media_Backup` (04:00, account `ShahooMediaBackup`, after the 03:00 database backup) runs `scripts/windows/backup-media.ps1 -EnvFile .env.media`, producing `C:\shahoo-backups\media\shahoo_media_<yyyyMMdd_HHmmss>.zip` with a non-empty-archive check and 30-day retention (`-BackupDir`, `-RetentionDays`). Restore with `scripts/windows/restore-media.ps1 [-ArchiveFile <zip>] [-Force]` (defaults to the newest archive; type `RESTORE` unless `-Force`): it rejects links, reparse points, absolute or `..` paths, stops `ShahooStore`, moves the current directory to `<dir>.pre-restore-<guid>` (private ACL), extracts into the protected directory and restarts the service.
- **Docker/Linux:** `scripts/linux/backup-media.sh` / `restore-media.sh` archive the `shahoo_media_data` volume.
- **S3:** the local scripts refuse `STORAGE_PROVIDER=s3`; use the provider's bucket backup/versioning, paired with the database snapshot.

Full procedures and post-restore checks: [BACKUP_RESTORE_RUNBOOK.md](BACKUP_RESTORE_RUNBOOK.md).

## 9. Switching provider or moving objects

Keys do not encode location: `s3:<name>` does not record endpoint, bucket or prefix, and `local:<name>` does not record directory or host. Changing those settings in place re-points **every** existing key of that provider. The resolver cannot bridge two S3 namespaces or two local roots, and there is no migration tool. A serverless host cannot read an old VPS disk just because a key says `local:`.

Controlled procedure (requires separate authorization; not yet executed):

1. Privately inventory live keys and pending cleanups; take paired database/object snapshots and validate recovery. Keep the old directory or S3 configuration and permissions. No credentials or customer data in evidence.
2. Copy objects to the destination without deleting originals; verify counts, bytes and MIME/access with synthetic canaries and representative assets (an HTTP 200 alone is not proof).
3. Switch new uploads (`STORAGE_PROVIDER`) independently; the old backend must stay reachable by every serving instance until its keys are migrated. Never enable local disk on ephemeral hosts.
4. To move existing objects, update each pointer conditionally against its expected original key only after destination verification, keeping a private reversible mapping and blocking competing upload/retire writes. Do not bulk-rewrite provider prefixes.
5. Canary reads, uploads and retirement separately (mind the one-hour cache). Keep originals and old configuration through the rollback period and until no old keys or unresolved cleanups remain.
6. Roll back upload selection and only pointers whose originals were revalidated; stop on uncertainty. Delete originals only with explicit approval.

## 10. Known limits and gaps

- No backend migration tool (section 9); mismatched-provider cleanups stay pending. WebP is rejected; HTTPS-URL assets are never fetched or size-checked.
- Read bounds cap returned data, not total process memory; no concurrency limiter, cache or WAF in the media path.
- No Production S3 bucket/credential; the Staging credential expires 2027-03-01.

## 11. Verification status

- Local: `node --experimental-strip-types --test src/server/media/disk.test.ts src/server/media/sanitize-image.test.ts` covers local/S3 adapters with intercepted transport (SigV4 PUT header order against an independently derived signature, timeouts, 404/non-success, read bounds, provider isolation) and the sanitizer.
- Hosted (2026-12-01, Vercel Preview branch override against Neon Staging, synthetic data): upload through the media panel and app read 200; object present in the private bucket and direct unsigned GET 403; retire → fresh read 404 and object removed; anonymous upload 401; no-permission upload 403.
- Not verified: Production storage, a Windows VPS local-disk upload/backup/restore round-trip, any physical backend migration.
