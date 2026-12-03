# SHAHOO media storage

Media files use the `ObjectStorage` contract in `src/server/media/disk.ts`. Database rows store a provider-qualified key (`local:<filename>` or `s3:<filename>`); the public media route resolves reads through the recorded provider using the existing adapters. `STORAGE_PROVIDER` still selects new uploads. Invalid current configuration fails closed; old local reads in Production still require `ALLOW_LOCAL_STORAGE=true`. A missing object or provider error never falls back to another store, even when it contains the same filename. Keep the database and object-store bucket backed up together.

## Controlled provider switch and rollback — Issue #80, 2026-12-02

This source correction routes reads; it does not copy files, change database pointers or prove live backend availability. Keep both database metadata and objects recoverable. Existing soft-deletion checks, MIME/nosniff headers and one-hour public cache remain. Retirement/cleanup retains exact selected-adapter ownership checks; mismatched-provider cleanup stays pending rather than deleting another store's object.

Operator procedure (requires separately authorized access; not executed by this agent):

1. Inventory live provider-qualified keys and pending cleanup privately; take paired database/object snapshots and validate a recovery path. Retain the original durable local directory or S3 configuration/permissions. Never include credentials/customer metadata in evidence.
2. Copy to the intended destination without deleting originals. Verify object counts, byte integrity and expected MIME/access using synthetic canaries, then inspect representative authorized assets. Do not infer integrity from an HTTP 200 alone. Keep migration tooling separate from the public route.
3. Switch new uploads independently. Until old keys are deliberately migrated, the old backend must remain reachable by every serving instance. A Vercel/serverless process cannot read an old VPS disk merely because the key says `local:`; copy and verify those objects and update their pointers through an authorized controlled migration before moving serving hosts. Do not enable local disk on ephemeral hosts.
4. If moving existing objects, update each pointer conditionally against its expected original key only after destination verification; preserve a private reversible mapping and prevent competing upload/retirement writes from invalidating it. Do not bulk-strip/replace provider prefixes or invent a new migration script as a shortcut. This PR makes no schema or metadata migration.
5. Canary reads, uploads and authorized retirement separately, accounting for the existing one-hour cache. Retain originals and old configuration through the agreed observation/rollback period and until no live old keys or unresolved cleanup remain. No automatic purge or deletion is authorized here.
6. Roll back upload selection and only those pointers whose original objects/configuration were revalidated. Stop on uncertainty; do not serve a same-name object from a different provider. Keep backups/originals until operator acceptance and explicit deletion approval.

**Namespace limit:** `s3:<filename>` does not encode endpoint, bucket or prefix, and `local:<filename>` does not encode directory/host. Changing these settings in place changes where all keys of that provider resolve. The resolver cannot bridge two S3 namespaces or two local roots; retain the old namespace until a separately planned copy/verification/cutover is complete. These source tests are local simulated transport/PGlite evidence, not a physical storage migration or hosted acceptance.

## Development / self-hosted local disk

Local disk is the development default. For a self-hosted production server, explicitly configure:

- `STORAGE_PROVIDER=local`
- `STORAGE_LOCAL_DIR=/absolute/path/to/persistent/media`
- `ALLOW_LOCAL_STORAGE=true` (required in production)

The directory must be on durable storage, included in backups, writable by the service account, and shared by every application instance. Do not use this provider on Vercel or another ephemeral/serverless filesystem.

## S3-compatible object storage (Vercel and self-hosted)

Configure all of these server-side environment variables:

- `STORAGE_PROVIDER=s3`
- `STORAGE_S3_ENDPOINT=https://<provider-s3-api-endpoint>` (API endpoint, not the public CDN URL)
- `STORAGE_S3_BUCKET=<bucket-name>`
- `STORAGE_S3_REGION=<region>` (use the region required by the provider; Cloudflare R2 commonly uses `auto`)
- `STORAGE_S3_ACCESS_KEY_ID=<access-key-id>`
- `STORAGE_S3_SECRET_ACCESS_KEY=<secret-access-key>`
- Optional: `STORAGE_S3_PREFIX=shahoo-media`

For Neon Object Storage, the adapter also accepts the standard variables `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY`. Keep `STORAGE_S3_BUCKET` explicit; the endpoint and four credential values do not select a bucket by themselves.

The adapter uses path-style requests and AWS Signature Version 4 for PUT, GET and DELETE. The bucket must be private to the application credentials; public product images are served through the app's media route, which resolves only live database asset records and never exposes S3 credentials to the browser. A separately configured public CDN is an alternative. Do not place credentials in client variables or commit them to Git.

For Vercel, set the variables in the Preview environment first and redeploy the Preview before enabling uploads. Use a separate bucket/access key for Production only after owner approval and a successful Preview upload/read/delete smoke test. The Neon Staging bucket is provisioned, but the S3 credential has not been injected into Vercel Preview; no live object round-trip has been claimed.

## Operational notes

- Uploads remain capped and sanitized by the existing server-side image pipeline.
- Database insert failure triggers object cleanup.
- A database backup without the matching object bucket backup is not a complete media backup.
- The adapter does not create buckets, manage CORS, lifecycle rules, CDN domains, or credentials. Provision these with the storage provider.


## S3 signing verification — 2026-12-01

[Issue #15](https://github.com/shahoo-workspace/shahoo/issues/15), related to [#32](https://github.com/shahoo-workspace/shahoo/issues/32): PUT signing now orders canonical headers and signed-header names alphabetically, placing content-type before host. A regression test independently derives the expected SigV4 signature from synthetic credentials and request headers. It failed before the change and passed afterward. GET and DELETE retain their existing canonical order. This change adds no provider credentials or automatic retries.

The general Preview environment has no configured durable upload adapter. The existing branch override for `feat/self-hosted-infra-remediation` specifies the verified Neon Staging endpoint and private `shahoo-media` bucket. Deployment `dpl_DjgVJVRh3eY6wphT1GodgZAiudWy` built main `e964d6b` using that override, reached READY, and its database-target assertion returned true. A synthetic administrator could sign in and open the content desk. The initial hosted upload did not produce a visible asset within the test timeout. That observation alone does not identify the provider error; the signing defect was reproduced independently. Final upload/read/retire evidence must be recorded before closing #15.


### Historical corrected-build result before credential replacement

Preview `dpl_AKg6Bj33ouhi7tJvVpt3dJebxeez` built corrected source `549e108eff7d0080e7afea1573de902170fcfbc3` with the existing Staging branch override, reached READY and emitted `STAGING_TARGET_MATCH true`. Browser-side POST to `/api/media-upload` with a synthetic JPEG returned HTTP 400 and the application's generic storage-failure message. A bounded database read found zero assets with the synthetic marker. Upload/read/retire acceptance was incomplete at that checkpoint; the later owner-approved repair below completed the hosted lifecycle.

A read-only adapter probe in deployment `dpl_Ff1LQUxLNkzQhmSCJxzKNaT76Jy5` returned `s3_get_failed_403` for a deliberately nonexistent synthetic object name. The probe printed no provider body or credential. This observation alone does not distinguish an invalid key, a signing/authorization policy or missing-object access semantics. Neon metadata listed the named Preview storage credential with read/write scopes, no revocation and expiry in 2027; the API does not expose its secret for comparison with the sensitive Vercel value. Existing credential values were preserved.

The synthetic test administrator was disabled again, its sessions revoked and its synthetic password hash cleared after testing. Private access links, credentials and browser state files were removed. The synthetic order and inactive shipping fixture remain as audit evidence; existing customer and owner records were not modified.


The subsequent read-only probe `dpl_Ch12yJFvs4tjAx7gesKy3vzqD6PJ` extracted only the provider's error-code name and reported `InvalidAccessKeyId`. This establishes that the configured Preview storage access-key identifier was not recognized by the Staging storage service. No credential value or provider body was logged. Owner confirmation was requested because credential changes had previously been deferred. The owner subsequently approved an independent Staging credential; the completed operation is recorded below. #15 remains open pending merge and acceptance verification.


### Staging credential repair and hosted lifecycle — 2026-12-01

The owner explicitly approved creating a separate Staging credential. A named credential `SHAHOO Preview Staging media 2026-12-01` was issued on `shahoo-staging/staging` with only storage:read and storage:write. It expires on **2027-03-01 at 00:00 UTC**. Neon branch credentials also cover their descendant branches. The secret was transferred directly into Vercel's existing sensitive Preview variables, scoped to `feat/self-hosted-infra-remediation`; no general Preview, Production or database variable was changed. The secret and access-key value were not printed or committed. Renew or replace the credential before expiry. Existing deployments retain their prior environment snapshots; the new credential was verified in the new deployment below.

Deployment `dpl_7gfCqhdcZ8V4cMCSgucUghdzDUFt` built source `7770aaf9068299b1faec9848ab2f673d3cf73936` with that existing branch override and reached READY.

Executed hosted checks with synthetic data:
- A content-authorized test administrator uploaded an 8×8 synthetic JPEG through the media panel. The asset became visible and application read returned HTTP 200 with 595 bytes.
- A prefix-limited Neon lookup found exactly the matching object in private `shahoo-media`. Direct unsigned GET of that existing synthetic object returned HTTP 403.
- The panel's retirement action marked the database asset retired. A subsequent prefix-limited lookup found zero matching active objects. A fresh, cache-bypassing application read returned HTTP 404.
- Anonymous upload returned HTTP 401. A separately authenticated synthetic account with no permissions received HTTP 403 on upload.
- Both synthetic administrators were disabled, their synthetic password hashes cleared and sessions revoked. Private local credentials and browser-state files were removed. The retired database record remains as audit evidence.

The initial post-retirement browser fetch reused a cached 200 response. The existing public media response has a 3,600-second cache lifetime. The fresh request verified origin denial; previously cached public image copies can remain until cache expiry. No permanent-erasure claim is made.

These hosted #15 criteria have executed evidence. #15 was closed after PR #64 merged and acceptance verification completed. No Production credential, service or data was used.

## S3 request deadline — 2026-12-01

The existing S3 adapter bounds each PUT, GET and DELETE with a 30-second abort signal. The GET deadline also applies while reading the response body. An aborted write or deletion has an uncertain remote outcome and is not automatically retried. Callers must preserve their existing compensation and error handling. Synthetic transport tests cover stalled requests, body cancellation, 404 handling and non-success responses. Live endpoint behavior remains unverified. Tracked in [Issue #58](https://github.com/shahoo-workspace/shahoo/issues/58), discovered during [#32](https://github.com/shahoo-workspace/shahoo/issues/32).


## Backing-object read bounds — Issue #35, 2026-12-03

Existing [#35](https://github.com/shahoo-workspace/shahoo/issues/35) media/resource scope continues on codex/issue35-bounded-media-reads from main7bbf708f22b14d507722834b3a11c2323746cd46. Local readFile and remote response.arrayBuffer previously had no size cap. This source gap does not establish a live oversized object or attack; no live storage/object/setting was inspected or changed.

**Compatibility boundary:**4MiB is the input-image cap, not a valid backing-read cap. The existing PNG sanitizer unfilters/recompresses up to24MiB decoded data and can produce a larger accepted stored file. A deterministic synthetic2048x2048 Sub-filter PNG measured3,596,423 input bytes and12,492,310 accepted output bytes. A new compatibility regression rejected the unpublished4MiB read proposal before publication. Input/decoded acceptance and pixel/signoff logic remain unchanged; their existing constants are shared. MAX_BACKING_IMAGE_BYTES conservatively allows4MiB retained-input metadata +24MiB decoded data +64KiB deflate/framing overhead:28MiB+64KiB (29,425,664 bytes). This covers the current rebuild envelope while bounding reads; it is not permission for larger uploads.

Local reads open one handle, reject nonregular/oversized metadata, then read64KiB chunks with an inclusive backing-limit end offset to detect at most one extra byte if the file grows after stat. Oversized/unreadable/missing local objects retain null/not-found and are not deleted/rewritten. S3 rejects advertised oversize before consumption and independently counts actual chunks when Content-Length is absent/misleading; overflow throws fixed media_read_too_large and the existing public route returns generic503. Exact-limit/empty low-level successful reads retain their behavior. Reader locks are released; unsuccessful/unused GET, PUT and DELETE response bodies are cancelled without reading provider payloads. Cancellation is best effort, not awaited on an untrusted hook.

Existing30-second S3 transport/body deadlines, status/missing-object semantics, signatures/path/prefix construction and recorded-provider selection remain unchanged. Retained/returned object data is bounded; total process memory is not measured or capped by this change: transport/decoder chunks, runtime/copies, concurrent callers and downstream responses have separate costs. No concurrency/global/edge limiter, cache, live configuration or sanitizer-policy change is introduced. Unknown legacy/corrupt objects beyond the derived envelope become unavailable until authorized operator review/re-upload; no migration/deletion/content repair or cache purge occurs. Existing cached public copies can remain until normal expiry; fresh-origin refusal is not erasure.

EXECUTED — FAIL before correction: five new storage cases failed/eleven existing cases passed; a separate accepted-PNG compatibility case failed against the unpublished4MiB proposal. EXECUTED — PASS on compatible final source: `node --experimental-strip-types --test --test-reporter=tap src/server/media/disk.test.ts src/server/media/sanitize-image.test.ts` —20 passed/zero failed/skipped. Private synthetic temporary files cover exact/overflow envelope and preservation of the accepted expanded PNG through both backends; intercepted fetch covers advertised/actual/absent/misleading lengths, early/overflow cancellation, exact/empty success/reader release and unused status/PUT/DELETE bodies. Existing timeout/status/signature/provider-isolation and GIF checks pass. No provider call or large persistent data. Final full/static/exact-head results belong in master/memory W-017/#35; Staging capacity, active WAF/distributed controls and actual external/owner-host operations remain unverified.
