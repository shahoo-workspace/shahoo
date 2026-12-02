# SHAHOO — Project Master Report

**Original report date:** 2026-11-27\
**Original repository snapshot:** `main` at `f6d2183e9dd54d33c49463300234a813efe2e599`\
**Repository:** `shahoo-workspace/shahoo` (public)  
**Purpose:** Single current engineering, implementation, verification and release-status reference for maintainers and AI agents.

> **Current decision: NOT APPROVED FOR PRODUCTION RELEASE.** The application has a substantial implementation and CI evidence, but payment-recovery work, security hardening, Production schema upgrade, real target-host operations, authenticated Preview testing and external provider verification remain open. A green historical CI run is not a launch approval.

## 1. Executive summary

SHAHOO is a Persian-first (RTL) e-commerce application for natural and organic products. Its current implementation includes a customer storefront, customer accounts, catalog and inventory management, CMS and magazine content, operational order management, payment/SMS adapters, PostgreSQL migrations, and both Vercel and self-hosted deployment paths.

The codebase is worth continuing. The work to date has been incremental and has retained the existing React/TanStack/Drizzle architecture; **a rewrite is not indicated by the evidence reviewed**.

The repository contains 508 tracked files at the reviewed `main` snapshot. Most application files, migrations, tests, scripts and brand assets are functional project material. The main maintainability problem is the number of parallel historical batch reports, project-state snapshots, and handoff documents at the repository root. Those documents frequently preserve old “current” statuses that were later superseded. This cleanup makes this file the sole current progress/evidence summary and moves old reports into clearly marked archives without discarding their historical record.

### Reviewed #79 merge and #81 integration — 2026-12-02

A-ORIGIN-73 executes O-OWNER's continuation request. #79 merged as `f42a7ea3ea15feba30c460877217ccddb3bc636e` after all eight executable CI jobs, both CodeQL analyses and final aggregate success on `841e24c`; merged main tree exactly matched that tested source. [#78 repository acceptance](https://github.com/shahoo-workspace/shahoo/issues/78#issuecomment-7356406624) is complete/closed; #32 remains open and existing live s2 credentials have not been upgraded. Main checks triggered by merge are not claimed passed from PR checks.

The existing #81 branch now integrates that main, resolving five actual documentation/test conflicts while preserving both auth and recorded-provider media regressions/history. Original #81 head `116aa29` had all eight executable CI jobs and final CodeQL success; the new integrated head needs its own checks. #83/#82 has eight executable CI successes but aggregate CodeQL was queued at recheck; #77 has no checks. Keep incomplete PRs unmerged. No workflow rerun/dispatch, credential/database/service operation or manual deployment. Existing owner grant covers possible merge-triggered automatic Production deployment; no deployment result is inferred. Vercel's legacy Git alias resolves to the same GitHub repository ID, not a different project.

EXECUTED — PASS: integrated `node scripts/run-tests.mjs` exited 0 — scripts 166 passed/two Windows-only skips, application 254 passed, migration-integration 172 passed (592 passed, zero failed, two skipped overall). All 27 focused auth/media/desk cases passed. Final typecheck (including Vite/Nitro build) and lint (zero errors/11 existing warnings) passed; whitespace, exact live Issue index, changed Markdown links/fragments and full patch/source-preservation checks passed. The incomplete first full-runner attempt is not included in these counts; its missing test import was corrected before the successful final run. No provider/credential/database/service operation or workflow rerun/dispatch.

### Recorded-provider media read correction — 2026-12-02

Requester O-OWNER; executor/routine decision maker A-ORIGIN-73; [#80](https://github.com/shahoo-workspace/shahoo/issues/80) under #32, branch `codex/issue32-recorded-media-provider`, main baseline `ba69d3b0cc2cc696ecedd92e9029adffc9923cce`. Open/closed duplicate searches found no existing correction. Actual registered media GET reproduced wrong bytes: a local: asset returned a same-named S3 object's bytes when uploads selected S3 (nine focused desk tests passed/one expected failure before correction).

The existing storage factory now resolves the validated recorded provider without mutating upload selection, hiding invalid configuration or bypassing Production local-disk opt-in. Media reads never cross providers on 404/error. Live/deleted-row guards and MIME/cache/nosniff behavior remain; upload, retirement/cleanup ownership, schema, dependencies and service settings are unchanged. Synthetic regression uses a private temporary directory, PGlite and in-process intercepted S3 responses; no external request or real media/credential operation. [The existing media guide](MEDIA_STORAGE.md#controlled-provider-switch-and-rollback--issue-80-2026-12-02) records controlled copy/verification/cutover/rollback and the inability of provider-only keys to distinguish S3 namespaces/local roots. Source correction does not prove a physical migration or hosted availability.

EXECUTED — PASS: `node scripts/run-tests.mjs` exited 0 — scripts 166 passed/two Windows-only skips, application 249 passed, migration-integration 170 passed (585 passed, zero failed, two skipped overall). `npm run typecheck` (including pretypecheck Vite/Nitro build), `npm run lint` (zero errors/11 existing warnings), `node --check scripts/run-tests.mjs`, full patch/scope review and `git diff --check` passed. Changed Markdown links/local fragments, the freshly fetched 18-Issue index and unique master numbered headings passed a temporary local validator; external URL availability was not tested. No standalone application build beyond the successful pretypecheck build, no local real-PostgreSQL/Windows/hosted test or new service operation is claimed. Actual-route temporary media files were removed and environment/fetch restored.

Historical pre-integration check (superseded by W-008 above): #77/#21 head `4500eb2` remains open with no checks; #79/#78 head `841e24c` remains open with eight successful executable CI jobs and successful CodeQL workflow analyses, but a queued aggregate CodeQL check after processing timeout (analysis API 403). Do not merge either without applicable completed exact-head checks. #76 was merged; its main CI/CodeQL passed. #32's S3-adapter review is checked from [existing #15/#58 acceptance evidence](https://github.com/shahoo-workspace/shahoo/issues/32#issuecomment-7353862973), without repeating hosted tests. Password-policy work is pending #79; other #32 topics remain open. No live database, storage, deployment or provider operation in this batch.

### Versioned admin password policy — 2026-12-02

Requester O-OWNER; executor/routine decision maker A-ORIGIN-73. Main baseline `ba69d3b0cc2cc696ecedd92e9029adffc9923cce`, branch `codex/issue32-versioned-admin-password`, parent [#32](https://github.com/shahoo-workspace/shahoo/issues/32) and focused [#78](https://github.com/shahoo-workspace/shahoo/issues/78). #32 expressly requires separately tracking a confirmed independent defect; open/closed password/scrypt searches found only #32. Current main generated admin s2 with N=16384,r=8,p=1 and shared that helper with OTP. The official OWASP raw source confirms N=32768,r=8,p=3 as a 32 MiB alternative; the rendered source returned 403. No new KDF dependency or architecture change.

Runtime/bootstrap/offline generation share one bounded s3 policy using async node:crypto. Canonical parsing accepts known costs only; repository-generated s2 admin hashes remain readable. Both valid formats receive comparable fixed KDF work and timing-safe comparison. At most two admin KDF operations run per process with no unbounded queue; busy responses are retryable, not password failures. OTP s2 cost/format, session hashes, account/IP throttles and role checks are preserved. No existing credential is automatically rewritten/reset/rotated. CLI --stdin avoids argv/history exposure; .env.example changes comments only, with all values unchanged.

Focused evidence: policy/legacy/OTP/format/input/cost bounds, concurrent admission/recovery, private synthetic CLI input, bootstrap compatibility, correct/wrong/disabled login and unchanged stored hashes. EXECUTED — PASS: node scripts/run-tests.mjs (the prescribed npm run test:project entrypoint), clean exit 0: scripts 166 PASS/2 Windows-only skips, application 253 PASS, migration-integration 171 PASS; total 590 PASS, zero FAIL, two SKIP. Focused policy/OTP 16 and bootstrap/login 12 tests passed separately (not added again to the full-suite count). npm run typecheck (including build), final tsc, full lint (0 errors/11 existing warnings), changed-file lint, npm run build, script syntax, git diff --check and 67 local Markdown links/fragments/master headings passed. No new dependency/schema or actual credential/configuration value change. Exact-head CI/publication is pending, not reported passed; later results go immediately in #78/the PR and into the next coherent memory checkpoint. No real credentials were retrieved, generated for an actual account, disclosed, tested or changed. No live DB/schema, configuration, provider or owner-host operation. [The operator migration/rollback procedure](SECURITY_HARDENING.md#versioned-admin-passwords--issue-78) retains legacy residual risk: pre-s3 binaries cannot read s3; actual protected operator rollout and target-host performance are not established. Supporting old hashes is not migration of live credentials.

Parent #32's S3-adapter review criterion was verified/checked against already-closed #58 (merged #59, bounded transport/body/404/error evidence), closed #15 (merged #64, dated authorized Staging CRUD/access evidence), current unchanged endpoint/path/signature guards and retained passing application contract tests. [Review evidence](https://github.com/shahoo-workspace/shahoo/issues/32#issuecomment-7353862973). No hosted test repeated; no current live availability or separate storage-provider migration claim. Other parent criteria stay open.

#77 (#21, head 4500eb2) still lacks exact-head CI/checks at recheck, and remains open/unmerged. This auth work is independent from main, not a duplicate/retarget of #77. #32's other hardening topics remain open; do not claim the entire parent or Production readiness complete.

### Reconciliation queue and internal operational diagnostics — 2026-12-02

Requester O-OWNER; executor/routine decision maker A-ORIGIN-73; existing open [#22](https://github.com/shahoo-workspace/shahoo/issues/22), branch `codex/issue22-reconciliation-queue`, main baseline `d253c08a95b15e8b9dca87e6176a47f603cf0a8d`. #75 main CI and CodeQL independently verified successful. #21's live criteria retain the real callback contract/Sandbox gap; no callback method/browser contract is guessed.

The existing order desk receives a separate orders.read + orders.write queue, bounded search/page output and explicit safe DTO (no customer contact/provider reference/code/key/raw error). It identifies reconciliation flags, unknown/manual review/verified-but-unsettled attempts and stalled leases/expired redirect deadlines without changing financial state. Existing maintenance records at most 100 candidates/run, one new/one thirty-minute-aged diagnostic per attempt through conflict-safe stable keys; resolved rows are rechecked and already-alerted rows cannot starve the next batch. It reuses ops_diagnostics and existing scheduling, with redacted count-only maintenance output; no schema/dependency/configuration change or new notification service.

Focused evidence includes authenticated-role/privacy/search/pagination, bounded concurrent deduplication/no-starvation, and a synthetic verified charge with real local stock shortfall: verified reference/amount survive settlement failure, read-only admin retry is denied, authorized local retry captures stock/payment once and duplicate callback makes no second provider call. Real disposable PostgreSQL 16.16 also passed four-worker diagnostic deduplication and private-evidence exclusion, plus existing concurrency/backup-restore probes. Initial typecheck exposed missing SQL projection aliases (corrected); an initial request-context test expected the framework to rethrow a guarded error, so the fixture was corrected to observe rejection inside the request, without weakening authorization. EXECUTED — PASS: `npm run test:project` — scripts 166 passed/2 Windows-only skips, application 248 passed, migration-integration 169 passed (583 passed, zero failed, two skipped overall). All four new reconciliation cases passed; initial focused admin desk command passed eight tests before adding the final age/lease case. `npm run typecheck` (including build), full lint (zero errors/11 existing warnings), changed-file lint, final build, script syntax, `git diff --check` and 57 local Markdown links/fragments/master headings 1–16 passed. Disposable PostgreSQL 16.16 four-worker alert deduplication and existing concurrency/backup-restore probes passed; temporary DBs/container/dump/image alias cleaned. Actual CI/publication is pending, not claimed passed. Final publication/merge evidence is retained in #22/the PR and folded into the next coherent memory checkpoint.

Acceptance remains partial. Internal diagnostics are stored, not externally delivered; actual worker execution, operator receipt, Vercel scheduling/Production alerting and large-scale performance are not established. The [operator procedure](PAYPING_CONFIGURATION_CHECKLIST.md#reconciliation-operations--issue-22-2026-12-02) assigns responsibilities by authorized role, separates real provider refund from ledger entries and preserves unknown outcomes. No real refund API/result workflow is invented; #18/#21 provider/Sandbox and #22 real delivery/refund criteria remain open. No live DB/provider/secret/host operation was performed.

### Safe customer payment recovery — 2026-12-02

Requester O-OWNER, executor/routine implementation decision maker A-ORIGIN-73; existing open [#20](https://github.com/shahoo-workspace/shahoo/issues/20), branch `codex/issue20-safe-payment-retry`, starting main `ef53bc9f164436fbefcdf9c22824d3ac2de9dbbc`. #74's governance/memory change is merged; #47 accepted/closed; PR/main CodeQL passed. Owner requested continued remediation with less repeated context/output; reuse recorded evidence and perform necessary proportional checks.

Order-page customer payment now uses the existing authenticated initiation API. Only the authenticated owner receives the customer DTO/action when the provider gate and unexpired unpaid held order allow it; guest receipt/staff access does not confer payment ownership. Server code locks the owned order, validates amount with the existing converter, serializes creation with cancellation/hold release, inserts one attempt/audit and calls the provider outside the DB lock. Valid redirect-pending attempts can resume under the same/new browser key. Unknown/manual-review/verified/settlement/unrecognized states, stale holds/attempts and cross-order key reuse do not start a replacement payment. Creation errors persist reconciliationRequired; a post-creation hold expiry retains its provider code for reconciliation, and conditional updates cannot downgrade concurrent verified evidence. No schema/index/migration or provider gate change.

EXECUTED — PASS: 18 lifecycle tests (eight new recovery tests), using only synthetic/in-process provider responses. A disposable loopback PostgreSQL 16.16 container with all 19 root migrations passed the existing concurrency/backup/restore harness and the new four-independent-connection initiation race: exactly one intent and audit, later key resumes without a provider call. Scratch databases/dumps/container and the temporary cached image alias were cleaned. The first local container probe failed due to socket availability; explicit TCP probing corrected that local harness invocation, which then passed; no project test was weakened. EXECUTED — PASS: `npm run test:project` — scripts 166 passed/2 Windows-only skipped; application 248 passed; migration-integration 165 passed (579 passed, 0 failed, 2 skipped overall). `npm run typecheck` (including pretypecheck build), final `tsc --noEmit`, `npm run lint` (0 errors/11 existing warnings), changed-file ESLint, final `npm run build`, script syntax and `git diff --check` passed. Documentation validation: 55 local links/fragments and master headings 1–16 passed. Exact-head CI/publication is pending; no claim that local mocks establish provider/Sandbox or hosted browser acceptance. Publication/merge evidence is retained in #20/the PR and folded into the next coherent memory checkpoint.

Acceptance remains partial. Customer recovery and cancel/timeout/duplicate/new-attempt/concurrent protections have local mock/database evidence; browser/hosted payment acceptance is not independently established. Definitive provider terminal outcomes and abandoned-attempt expiry/reconciliation policy still need evidence from #18/#21. Local hold expiry is not proof of no charge: no new automatic terminal provider transition or active-slot release was invented. Keep #20 open after this batch; no live PayPing/SMS/shipping, live DB/secret or owner-host operation was performed. See [PayPing recovery guide](PAYPING_CONFIGURATION_CHECKLIST.md#customer-payment-recovery--issue-20-2026-12-02).

### Attributed memory and review-batch governance — 2026-12-02

Owner request, recorded 2026-12-02 11:57 UTC; requester/decision maker O-OWNER, executor and routine implementation decision maker A-ORIGIN-73 (ChatGPT/Codex; exact deployment model/reasoning setting not independently verifiable). [Issue #47](https://github.com/shahoo-workspace/shahoo/issues/47) is reused/reopened after duplicate checks for the explicit owner-approved [Project Memory](MEMORY.md), branch `codex/issue47-attributed-project-memory`, baseline main `3dcd64667ba90dd54fbb419696cb9d83970aa411`. This single new file is the owner's exception to the no-new-report-file rule; it stores attributed owner requests/public decisions, actor identity provenance, active workflow/checkpoints, roadmaps, evidence and next action, not a parallel Issue database or raw transcript. Model/mode claims supplied by the owner remain labelled owner-reported; unavailable identity fields are never invented. Existing DECISIONS history is preserved and linked. Current entry points and mandatory read/update cadence reference memory.

PR governance now requires clear scoped behavioral titles, correct existing type/context labels on every new PR and meaningful coherent review-ready batches (for example several related Issues or related files). Do not publish for every tiny edit, pad counts, combine unrelated risks, waive checks or create status-only report PRs. Local checks continue throughout work; actual failures justify coherent corrective pushes. Actor-scoped grants remain nontransferable and protected-operation boundaries remain separate. This explicitly requested multi-file governance change is one coherent documentation batch even though its main tracking Issue is #47.

The requested #13/#23 completion check did not establish full acceptance. Neon project shahoo-production (`billowing-queen-40432154`), production branch `br-curly-dust-ba1kq0xb`, database shahoo, was confirmed from metadata. A READ ONLY transaction with five-second statement timeout selected only identity/ledger metadata at 11:53 UTC: 15 names from 0002–0016, no 0017–0019 entries, read_only=on. This does not prove every physical schema object, a recoverable backup, a controlled upgrade or post-upgrade CMS/order health; #13 stays open. It does not expand #13's 0019 target to 0020. [Recorded evidence](https://github.com/shahoo-workspace/shahoo/issues/13#issuecomment-7344568126). #23's first five repository/native-CI criteria are verified through merged #69 and preserved in #72/#73, but real owner-host installation/reboot/access acceptance is unverified; [recheck evidence](https://github.com/shahoo-workspace/shahoo/issues/23#issuecomment-7344568589). #23 stays open. No customer data/connection string or provider dashboard retrieved and no live DB write, credential/configuration change or owner-host operation performed.

[Main CI 46872500143](https://github.com/shahoo-workspace/shahoo/actions/runs/46872500143) and [CodeQL 46872499162](https://github.com/shahoo-workspace/shahoo/actions/runs/46872499162) passed on this baseline; these are prior application/CI evidence, not new runtime tests for this documentation change. New focused validation: EXECUTED — PASS, `git diff --check` and 104 local Markdown links/fragments across eight files, entry-point references, actor/model provenance, attribution, PR-batch/label/check rules, sequential master headings, Markdown-only scope and conflict-marker checks. Complete diff reviewed; non-Markdown files unchanged. Main has no configured required status contexts/branch rules at this checkpoint; the existing owner documentation-only CI exception applies, with no workflow setting change or manual dispatch/rerun. Actual publication/merge results are recorded in #47/the PR and folded into the next coherent memory checkpoint. No application, migration, dependency, CI workflow or deployment setting change is part of this batch. #36 remains excluded and #29/#33 stay closed.

### Scoped merge authorization and final #73 review — 2026-12-02

The owner granted the originating Codex assistant in this conversation permission to merge reviewed Issue-backed PRs with passing checks and their resulting automatic Production deployments, without repeating that approval request. The grant is explicitly **only for that originating assistant**, not replacement agents/conversations/operators. Record it as scoped evidence, not a relaxation of AGENTS.md or transferable Production authorization. Live database migrations/restores, credentials, provider activation, DNS and owner-VPS operations retain their separate boundaries.

[PR #73](https://github.com/shahoo-workspace/shahoo/pull/73), code head `93913be8dd2bdac1d576f1957116a073fcc9842a`: final [CI 46869965180](https://github.com/shahoo-workspace/shahoo/actions/runs/46869965180) passed all eight executable jobs (optional Manus skipped); [CodeQL 46869957958](https://github.com/shahoo-workspace/shahoo/actions/runs/46869957958) passed both analyses. Native Windows logs independently confirm twelve controls and all five release/isolation markers, including rollback and original store readiness; prior failed runs and the historical fixture-network uncertainty remain documented below. Full diff, final head/base, review submissions/inline comments (none), whitespace and local Markdown links were verified. The final approval/evidence edit changes only this report and the handoff; non-Markdown content is byte-identical to the tested code head. Owner documentation-only CI exception applies: live main had no configured required checks/rules. No test/configuration is weakened; the actual merge uses an explicit normal message and preserves automatic main workflows. Exact merge/main-check/deployment evidence is recorded subsequently in #27/the PR without another status-only source push. #27 and #16 remain open for target-host acceptance; no deployment or owner-host success is inferred from CI.

### Windows release binding verification — 2026-12-02

[Issue #27](https://github.com/shahoo-workspace/shahoo/issues/27), branch `codex/issue27-service-release-bindings`, begins at main `297fe9a143e405260ce12e0bebb439b35a216a00`. [#72](https://github.com/shahoo-workspace/shahoo/pull/72) is merged after explicit owner approval including possible automatic Production deployment; its merge tree matches source `3962e1d`. Final [main CI](https://github.com/shahoo-workspace/shahoo/actions/runs/46826733365) passed eight executable jobs and [CodeQL](https://github.com/shahoo-workspace/shahoo/actions/runs/46826731546) passed. #28 remains open for its target-VPS criterion; criteria 1–5 have repository/disposable CI evidence. Vercel returned no project deployment since that merge window; no manual deployment or live DB/provider/credential/owner-host operation occurred.

Fresh #26/#27 review found #26's original trigger-duration omission already corrected and registered in native CI. The two focused Node worker guards passed again; source/native settings and a successful worker heartbeat do not verify reboot, missed-run, long-run termination, actual overlap suppression or stale-heartbeat alert behavior on the owner host. #26 remains open. #27's first four runbook criteria are present in merged source, but actual successful/failed target-VPS upgrades are still missing. Open/closed duplicate searches returned only #27 for the release-binding defect; no duplicate Issue/PR was created.

A source-verified #27 gap remains in existing-service upgrades: the web installer only passed the server entry to `nssm install` on first install, leaving old `AppParameters` during reconfiguration; the proxy likewise retained its previous executable. The candidate uses `scripts/windows/service-release.ps1` to validate absolute local paths, require a stopped service, write `Application`/`AppDirectory`/`AppParameters` as typed NSSM registry values with literal argument quotes, and read back all three before restart. Build/config/path preflight precedes downtime; a configuration failure leaves the affected service stopped rather than restarting a partial binding. Virtual identities and sealed registry ACLs remain. Scheduled-task bindings, database migration/compatibility, media and target-host acceptance are deliberately separate operational gates, not silently handled by the service installer.

EXECUTED — PASS locally: official pinned PowerShell 7.5.4 SHA-256 verification, all Windows script syntax, seven synthetic service/registry-boundary controls (quoted spaced paths, running-service rejection, write/readback failures and invalid relative/expansion/newline inputs), and two focused Node worker guards. The existing native test-host now calls `test-release-bindings.ps1`: fresh random virtual services, three synthetic HTTP release directories with spaces, loopback ephemeral ports and Caddy automatic HTTPS disabled. It checks initial A, running A→B app/proxy executable/working-directory/quoted-argument changes, invalid proxy config preserving B and an explicitly detected unhealthy candidate followed by operator-style code rollback to A. It uses only synthetic runtime settings; its dummy database URL is never connected and no provider is contacted. Services and temporary files are cleaned. At local publication native execution is pending; source wiring is not Windows execution. Final source/full-suite/CI results belong in the linked Issue/PR. No schema, dependency, workflow configuration, public DNS/ACME, licensing or production setting change. Keep #27 open for #16's owner-host upgrade evidence; #36 excluded and #29/#33 preserved closed.

EXECUTED — PASS on Linux / Node 24.22.3: `npm run test:project` (573 total: 571 passed, 2 Windows-only cases skipped locally, 0 failures; 166 script + 248 application + 157 integration passes), `npm run typecheck` including prebuild, `npm run lint` (0 errors/11 existing warnings), `npm run build`, `git diff --check`, all 50 local Markdown targets/fragments in the four changed documents, numbered headings 1–16 and fresh 16-Issue index parity. Seven portable PowerShell boundary cases passed separately. Official PowerShell 7.5.4 archive SHA-256 `1fd7983fe56ca9e6233f126925edb24bf6b6b33e356b69996d925c4db94e2fef` was verified; temporary tool and dependency symlink removed after local checks. Native NSSM/NTFS/HTTP fixture execution is pending the linked PR's exact-head CI; local source parsing does not establish those outcomes.

Native follow-up: initial [CI 46830426408](https://github.com/shahoo-workspace/shahoo/actions/runs/46830426408) on `2a4f7cb735a838b27e37df694c1df342c5044caa` **FAILED** its Windows job; seven other executable jobs and CodeQL passed. The added custom-service fixture used the same default display name as the existing disposable store. NSSM reported later commands against `ShahooStore`, and startup failed; no owner/Production service was involved. The follow-up generates unique default labels for custom service names, rejects desired-label/key/legacy-label ambiguity before NSSM, and uses `Set-Service -Name`/readback to set labels via the exact SCM key. It retains all spaced-path/invalid-proxy/unhealthy-rollback tests and adds original main-binding and readiness invariants. Twelve portable controls (seven binding + five name-isolation cases) and syntax checks passed after re-verifying the same official PowerShell checksum. Focused Node identity/worker guards passed; no app/Node-test/dependency/migration/workflow tree changed after `2a4f7cb`, so its full local suite/build evidence is preserved without a redundant full local rerun. Corrected exact-head native/all-CI evidence is pending the same PR; one additional coherent source push is necessary for this actual failure, not a manual workflow rerun. No check was removed or weakened.

Second native follow-up: [CI 46832180747](https://github.com/shahoo-workspace/shahoo/actions/runs/46832180747) on `cdb93db50e1293bfd7d753138968e4dc1e47ec26` **FAILED** Windows while seven other executable jobs and CodeQL passed. Twelve native controls, first A startup and real spaced-path A→B web/proxy bindings passed. The negative proxy fixture incorrectly replaced its config with a bare string that Caddy parsed as a valid site address; validation passed and the negative assertion correctly failed. This was a fixture error, not evidence that the binding fix failed. The revised fixture injects an unrecognized global option into the existing admin-off/automatic-HTTPS-off/loopback configuration, preserving its safety limits even for negative input. Matching official Linux Caddy 2.11.9 (archive SHA-256 `5b8cb7faf8726a2028ad96a66e54e6e81e8f361bc6175e5d22bbd997cc5177fb`, release digest and published SHA-512 verified) accepted the extracted valid config and rejected that specific invalid option locally. Only `caddy validate` ran; no local server started and temporary tool/configs were removed. The prior failed fixture did not retain network traces, so its possible DNS/ACME activity cannot be independently ruled out; no live account credentials or Production/owner-host operations were configured. The final fixture explicitly disables those capabilities. The new optional Caddy display-label parameter is appended to preserve existing positional arguments. No application/dependency/migration/workflow tree changed and no assertion was weakened; final exact-head native CI remains pending in the same PR.

### Controlled Windows database recovery — 2026-12-02

*Historical local-publication evidence; subsequent #72 merge and successful native/main CI are recorded above and in #28.*

[Issue #28](https://github.com/shahoo-workspace/shahoo/issues/28), branch `codex/issue28-safe-restore` from main `f27d9f79b913c4f63a2aa1ab90244227cd25de35`: fresh live review confirmed #28 open, no open PR and no duplicate beyond dependent host rehearsal #16. The baseline includes merged #71/#69 and successful final-main [eight-job CI](https://github.com/shahoo-workspace/shahoo/actions/runs/46820896136)/[CodeQL](https://github.com/shahoo-workspace/shahoo/actions/runs/46820895016). #70 is closed; #23 remains open; 16 Issues remain open including excluded #36.

The native Windows restore entry point now delegates to `scripts/windows/restore-db-core.ps1`: explicit expected destination and client directory, protected single-copy input and independent pre-restore dump, quiesced writers, scratch restore with one transaction, root-ledger/schema/index/constraint/read/runtime-grant validation, and atomic rename retaining the original database rather than drop/recreate. Before cutover, failures attempt prior writer-state recovery; after an attempted cutover, failures and lost COMMIT acknowledgment keep writers stopped/disabled for operator inspection. No runtime credential rotation, application change, schema/migration change, dependency or CI configuration change. Operator archive trust, disk capacity, retained artifacts, direct-admin privilege, full-release ledger compatibility and external-writer exclusion are explicit limits in the [recovery runbook](BACKUP_RESTORE_RUNBOOK.md#windows-controlled-database-recovery-issue-28). Linux destructive recovery remains unchanged.

EXECUTED — PASS: official pinned PowerShell 7.5.4 SHA-256 verification and all Windows PowerShell syntax; actual PostgreSQL 16 Alpine in a network-isolated disposable container with a one-entry fixture ledger, eleven regression scenarios plus independent protective-snapshot restore. Wrong target/corrupt archive, interrupted dump/restore, readable-TOC/truncated data, ledger mismatch, actual validation-session termination, a real SQL failure between renames and acknowledgment loss before/after COMMIT preserve the original database and assert safe writer state; committed ambiguity is recovered only by an explicit fixture-operator step; success asserts restored data and intact/fenced original. Local service/task/ACL boundaries are test substitutes, not Windows APIs. Native harness wiring runs the same regressions with actual ACL handling plus its existing service/task readiness/recovery checks; exact-head native CI is pending publication. No Production/provider/credential/owner-host operation or deployment performed. Keep #28 open for remaining acceptance, especially #16's target-VPS rehearsal. Full-suite and publication evidence are recorded in the linked Issue/PR as completed; no unexecuted check is claimed here.

EXECUTED — PASS on Linux / Node 24.22.3: `npm run test:project` (573 total: 166 script + 248 application + 157 integration passes; two Windows-only script cases skipped locally); `npm run typecheck` including prebuild; `npm run lint` (0 errors, 11 pre-existing warnings); `npm run build`; `git diff --check`; all 49 local Markdown targets/fragments in the four changed documents; root numbered headings 1–16 and unchanged index parity with 16 fresh open Issues. The restore-specific `scripts/windows/test-safe-restore.ps1` passed separately against actual PostgreSQL 16.16, with Windows lifecycle/NTFS substituted only in the local container adapter. Its official pinned PowerShell archive SHA-256 was `1fd7983fe56ca9e6233f126925edb24bf6b6b33e356b69996d925c4db94e2fef`. The disposable container, downloaded tool and fixture artifacts were removed after verification; no global installation/configuration change. Required native CI and owner-host outcomes are not inferred from these local passes.

### Authorized #71/#69 integration — 2026-12-02

The owner explicitly approved merging #71 followed by #69, including possible automatic Production deployment. [#71](https://github.com/shahoo-workspace/shahoo/pull/71) merged as `222125ea0035760c59d536f5730e6c22d39a914f`. The complete resulting tree equals exact-head-tested `20825eaf8566a070b73df1caf9d96487989cb943`; its eight executable CI jobs and both CodeQL analyses passed. #70's minimal lock/audit/native-regression/documentation criteria were verified and it was closed. This does not assert private Dependabot-alert closure, exploit absence or Production readiness. No live database/provider/credential operation or manual deployment occurred.

Existing branch `codex/issue23-windows-least-privilege` integrates that main with reviewed #69 code `39e92e7`/documentation `176e886`. Three conflicts were resolved line by line, retaining both documentation topics and the full test-host header: clean-runner/task-credential/account guards, eight monitor-evidence controls, both Windows batch-argument regressions, and the original task/service/DB/media recovery path. All other code/configuration matches the already-tested component trees; no application, root migration, workflow or provider setting was changed. Numbered report sections 1–16 and historical evidence are preserved. The fresh compact index records 16 open Issues.

At publication, the combined tree requires its own normal CI; no CI-skip marker is used for code integration. Local focused/syntax/audit/link checks and subsequent exact-head/main workflow results are recorded in [#23](https://github.com/shahoo-workspace/shahoo/issues/23)/[#69](https://github.com/shahoo-workspace/shahoo/pull/69). Keep #23 open: native CI is not owner-VPS/reboot acceptance. The unchanged low-disk alarm is validated rather than declaring the runner healthy. #36 remains excluded and #29/#33 closed. Automatic deployment requires independent observed evidence; owner authorization is not proof that Vercel deployed. The latest approval does not authorize Production migration/role conversion, credential changes, provider activation, DNS or owner-VPS operations.

### Verified review checkpoint — 2026-12-02

*Historical pre-approval snapshot; the authorized integration above supersedes its merge/Issue status.*

Main remains `c6ca7cc57435044173ad450c08c4b52287531f57`. [PR #69](https://github.com/shahoo-workspace/shahoo/pull/69)'s code head `39e92e7f6e70e713dbda84ce436fd07d219c5961` passed all eight executable jobs in [46815421132](https://github.com/shahoo-workspace/shahoo/actions/runs/46815421132), both analyses/aggregate [CodeQL](https://github.com/shahoo-workspace/shahoo/actions/runs/46815414445); optional Manus skipped. Native logs confirm eight monitor-classifier controls, both virtual services/HTTPS readiness, actual app-token scoped writes/denied secret and code access before/after recovery, all four S4U token scopes including denied admin/registry/backup reads, real scheduled worker/backup/monitor execution and database/media restore. Windows PostgreSQL client/server tools were 17.12; Linux PostgreSQL 16 evidence is separate. The unchanged 15% disk alarm correctly fired on this disposable runner. Passing its evidence-classification test does not declare the runner healthy or satisfy owner-host/reboot acceptance. Keep #23 open.

[PR #71](https://github.com/shahoo-workspace/shahoo/pull/71), code head `20825eaf8566a070b73df1caf9d96487989cb943`, passed all eight executable jobs in [46814347216](https://github.com/shahoo-workspace/shahoo/actions/runs/46814347216) and both analyses/aggregate [CodeQL](https://github.com/shahoo-workspace/shahoo/actions/runs/46814343039), optional Manus skipped. Its two real Windows batch-forwarding regressions passed with zero skips; the local Linux full suite had 568 passes/two platform skips. The minimal cross-spawn 7.1.2 lock has zero full/production-only npm audit findings. This fix is unmerged: main/#69 still have the old development dependency. #70 stays open pending merge/acceptance; private alert status is not independently available (403). No exploitation/compromise assessment or license audit is implied.

The final #69 update is Markdown only and preserves the exact CI-verified code/config/test tree. Under the owner's explicit Markdown-only quota instruction, its commit uses `[skip ci]` to avoid another unchanged-code suite; main's live active rules query returned `[]`, and no required check/protection/workflow was altered or bypassed. The five earlier #69 native failures and their corrections remain dated below; no manual workflow dispatch/rerun was used. #71 had one code publication/CI run. Documentation links, numbered-section preservation, whitespace and live 17-Issue index parity are checked locally. No new merge/closure, owner-VPS operation, live credential/database/provider action or manual deployment occurred. A read-only Vercel query found no deployment since 04:10 UTC; Git context remains linked through `arefbrh/shahoo`, which resolves to the same repository ID 1465003705. The project-summary API omitted current Production-branch/build-ignore details, so absence of deployment records does not establish disabled automatic deployment. Approval for the earlier three merges does not authorize an additional Production effect here.

### Windows least-privilege follow-up — 2026-12-02

[Issue #23](https://github.com/shahoo-workspace/shahoo/issues/23), branch `codex/issue23-windows-least-privilege`, from main `c6ca7cc`: live review confirmed both NSSM services had no explicit identity and all four scheduled tasks used SYSTEM. Open/closed Issue and open-PR checks found the existing #23 scope, with related #24/#25 already merged/closed; no new Issue/duplicate PR was created. The merged baseline's [eight CI jobs](https://github.com/shahoo-workspace/shahoo/actions/runs/46807195419) and [CodeQL](https://github.com/shahoo-workspace/shahoo/actions/runs/46807194541) succeeded.

The follow-up selects virtual service accounts and independent limited S4U batch users, seals code/env/registry/data/log ACLs and derives task files containing only their required runtime settings. Automated DB backup uses the DML runtime login, while bootstrap/restore retain administrator-only configuration. Local-media backup cannot write media. Media restore preserves destination ACLs and seals the retained old tree against runtime writes; scratch verification/controlled swap remains #28. Monitor can list backup metadata but cannot read archives/dumps; it can read worker heartbeat. Host preparation is explicit/elevated, refuses unsafe paths/reparse points/overlaps and active services/tasks, and never prints generated account passwords/configuration. It requires a dedicated physical release and stopped manual processes. Parent/binary integrity, domain policy, UNC identities and target-host acceptance are not implied by child ACLs.

The expanded existing disposable Windows harness checks actual service/S4U tokens, scoped secret/code/registry/backup access, scheduled worker/backup/monitor execution and restart readiness. Local PowerShell parsing is syntax-only; it does not execute Windows APIs. At publication, exact-head native CI was pending; consult #23/the linked PR for subsequent results. Owner-host reboot remains unverified. EXECUTED — PASS on Linux/Node 24.22.3: `npm run test:project` (163 script + 248 application + 157 integration tests = 568, zero failures/skips); final script group after adding three identity guards (166 passed); focused Windows/Linux guards (14 passed); `npm run typecheck` including prebuild, `npm run lint` (0 errors/11 existing warnings), `npm run build`, focused ESLint/Prettier, `git diff --check`, 42 relative Markdown targets/fragments and unchanged Issue index matching 16 live open Issues. PowerShell 7.5.4 was downloaded temporarily from its official release, SHA-256 verified against the published asset digest, and used only to parse all host scripts plus the embedded batch probe; embedded Node probe syntax also passed. No global installation/configuration change. No existing host/service, live DB/provider/credential or deployment was changed. Keep #23 open; host acceptance cannot be replaced by CI.


First exact-head CI [46810342867](https://github.com/shahoo-workspace/shahoo/actions/runs/46810342867) on PR #69 head `70779c3` passed seven executable jobs, including the full project suite, actual PostgreSQL and Docker recovery, and both CodeQL analyses passed separately. Native Windows built successfully, prepared the ACLs and started the virtual app service, then failed at S4U task registration with `0x80070005` (access denied). It did **not** establish working task tokens or complete recovery. The follow-up explicitly provisions per-account batch-logon rights, denies interactive/RDP/inbound Windows logon, supplies canonical local account names, and cleans up test-only LSA rights/accounts. The C# P/Invoke helper compiled locally; Windows API execution requires the updated head's automatic CI. The backup/restore runbook's stale SYSTEM/env bindings were reconciled in the same follow-up. Final local script group (166), focused guards (14), script/embedded syntax, C# compilation, focused lint/format, whitespace and 44 relative documentation targets/fragments passed. A focused ESLint invocation initially could not resolve the shared dependency directory after its temporary symlink was removed; restoring that local link and rerunning passed, with no dependency change. No test was weakened, workflow manually rerun or existing host changed.


Second CI [46811228980](https://github.com/shahoo-workspace/shahoo/actions/runs/46811228980), head `aa77214`, still failed S4U registration despite successful account/LSA/ACL preparation. The earlier assumption that an administrator could register another user's S4U task without a password was incorrect. [Microsoft's registration security contract](https://learn.microsoft.com/en-us/windows/win32/taskschd/security-contexts-for-running-tasks) requires authentication at registration. The corrected helper stores DPAPI CurrentUser-encrypted generated credentials only in administrator-only `.env.tasks`, supplies the credential in memory to explicit COM S4U/LeastPrivilege registration, verifies the registered SID/logon/run level and retains no plaintext file/CLI/log copy. Task Scheduler does not retain S4U passwords. Re-registration requires the provisioning administrator profile; no silent password reset or privileged fallback. All runtime/task token probes additionally deny `.env.tasks` access. Exact-head native verification remains required. These are synthetic CI Windows accounts; no owner-host/provider/Production credential was accessed or changed.


Third native CI [46812252864](https://github.com/shahoo-workspace/shahoo/actions/runs/46812252864), head `31bc471`, reached the COM registration helper and failed with a PowerShell method-invocation wrapper. Review against [Microsoft's exact signature](https://learn.microsoft.com/en-us/windows/win32/taskschd/taskfolder-registertaskdefinition) identified an implementation error: definition/flags arguments were reversed. The order was corrected, and error handling now reports only the innermost HRESULT without credential-bearing exception text. A local typed mock of that public signature reproduces the bad-order failure and accepts the corrected order; it does not prove Windows registration. The security guide's unqualified Windows least-privilege claim was also corrected to a target/pending verification statement. Updated-head native CI remains mandatory; no checks are bypassed.


Fourth native CI [46812851208](https://github.com/shahoo-workspace/shahoo/actions/runs/46812851208), head `caaae71`, successfully registered all four S4U/Limited tasks, verified both virtual service identities, reached HTTPS readiness, passed the actual app-token scoped-write/denied-secret/code checks, and completed the real worker task/heartbeat. It then failed the scheduled database backup. This fixture selects PostgreSQL 17 tools, whereas tasks do not inherit the CI process's client PATH and the prior fallback named version 16. The follow-up makes `PostgresBin` explicit for scheduled/direct backup and passes the fixture's selected directory; native execution must confirm the result. The pg_ctl fixture is explicitly marked as outside a Windows DB service, preserving default local-service monitoring and always checking application/database readiness; it does not prove a Windows PostgreSQL service or target-host reboot. Synthetic backup/monitor logs provide bounded failure diagnostics. No owner host or live DB changed.


Fifth native CI [46813688168](https://github.com/shahoo-workspace/shahoo/actions/runs/46813688168), head `8b6f9db`, confirmed PostgreSQL client 17.12 and successful scheduled runtime-role DB backup, media backup, worker and app-token checks. The monitor correctly returned an alert because disposable-runner C: free space was 14.1%, below the unchanged 15% threshold. The job still failed its earlier all-zero-exits assumption. The follow-up changes only CI evidence classification: healthy result needs readiness/success and no alert; exit 1 is acceptable only with verified HTTP 200 readiness and exactly one structured low-disk alarm below 15%. Missing backup, other faults, multiline failures, wrong threshold/result and absent readiness/success remain failures. Eight pure PowerShell positive/negative controls exercise this classifier; production monitor threshold/action is not relaxed. A low-disk runner is not declared healthy or release-approved. Exact-head full CI remains required.
### Development-tool command injection — 2026-12-02

*Historical publication evidence; #71 is now merged and #70 closed as recorded above.*

[Issue #70](https://github.com/shahoo-workspace/shahoo/issues/70), branch `codex/issue70-cross-spawn-security` from main `c6ca7cc`: GitHub push reported a critical Dependabot alert, but its private alert API returned HTTP 403. Independent `npm audit --json` and the [public GitHub advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) verified vulnerable `cross-spawn` 7.0.6, a development-only transitive dependency of ESLint 9.39.5 (`^7.0.6`). Open/closed searches for the package, advisory and command-injection wording returned no duplicates; #32 explicitly requires a distinct confirmed defect to have its own Issue. This is a dependency vulnerability, not evidence of exploitation or a demonstrated customer-facing route. Application/source searches found no direct use; ESLint's initializer/MCP CLI paths use the library. Those optional commands were not executed.

Official npm metadata verified compatible fixed 7.1.2, its tarball integrity and unchanged child dependencies/Node requirement. `npm update cross-spawn --package-lock-only --ignore-scripts` also produced unrelated optional/peer lock churn; that churn was discarded, retaining only this entry's version/resolved/integrity fields. A fresh `npm ci` on the minimal lock succeeded. No direct dependency, override, application, migration, workflow, provider or licensing change was made.

EXECUTED — PASS on Linux, Node 24.22.3/npm 11.19.1 with TLS verification enabled: full project suite 570 total, 568 passed and two Windows-only tests skipped (163 script + 248 application + 157 integration passes); typecheck/prebuild, lint (0 errors/11 existing warnings), build and focused lint/format. Full `npm audit --json` and `npm audit --omit=dev --json` both reported zero vulnerabilities after the update. A benign private-temp batch-forwarding regression checks that quote/ampersand input remains literal and that newline arguments reject before launch. The existing native Windows harness explicitly runs both tests; Linux skips are not Windows evidence. Exact-head CI/native results belong in the linked Issue/PR. The Issue index matches 17 fresh live open Issues. Keep #70 open until merge and acceptance verification; do not infer private alert closure, Production readiness or exploit absence from audit results. No live credential/provider/database/host, deployment or global Codex setting was changed. #36 remains excluded; #29/#33 were not reopened.

### Authorized integration checkpoint — 2026-12-02

The owner explicitly authorized merging PRs #66/#67/#68, including possible automatic Production deployment. #66 merged as `703363b57f36d075700de749d8720f9082bdbe2b`; after verifying its new main merge base/full diff, #68 was retargeted and merged as `0d00a09835efc32dc4632c532901104eb3712350`. Each resulting merge tree equals its exact CI-verified PR head. #25's five database-role criteria and #24's five Windows configuration criteria were verified and those Issues closed. #23's SYSTEM identity risk and owner-host criteria remain open. The fresh compact index records 16 open Issues.

#67 integrates its already-reviewed OTP implementation with that main baseline. The sole text conflict in this report retained the complete OTP/guest evidence and Windows/continuation evidence. No application/script/test changes were made to resolve the conflict; full source/diff, whitespace, heading preservation and documentation targets were checked. Its original `6908826` passed all eight CI jobs and both CodeQL analyses. The source merge preserves the role/Windows code already verified in #66/#68. #30 remains open for its external acceptance criteria; #31's owner policy decision is not implied by the merge authorization. No live DB migration/role conversion, manual deployment, provider activation or credential change occurred. Current automatic deployment status requires its own observed evidence.

### Hosted checkout and S3 signing — 2026-12-01

Hosted #14 verification on main `e964d6b` registered one synthetic unpaid order, reopened its receipt, then cancelled it through the application. Staging follow-up confirmed released stock and cleared hold. See [release verification](RELEASE_VERIFICATION.md) for deployment, synthetic cleanup and exact observations.

For #15, authenticated Staging content access succeeded using an isolated test administrator. The initial hosted media upload timed out without a visible asset. A separate local regression reproduced incorrect S3 PUT canonical-header ordering. Branch `codex/issue15-s3-signature-order` places content-type before host and verifies the expected signature independently. Seven adapter tests, focused TypeScript and ESLint passed. See [media verification](MEDIA_STORAGE.md); corrected-build hosted upload returned generic HTTP 400 and no matching media row; a read-only adapter probe returned 403 for a nonexistent key. Existing storage credential metadata shows read/write scopes and no revocation, but the actual secret pairing remains unverified. A further read-only probe extracted only the provider code InvalidAccessKeyId. Owner confirmation was subsequently granted for an independent Staging credential. The successful hosted lifecycle is recorded in the later checkpoint below; Production credentials were preserved. No new Issue was created for these existing-Issue fixes.

### Backlog execution priority — 2026-12-01

Owner clarification, tracked under existing [Issue #47](https://github.com/shahoo-workspace/shahoo/issues/47), branch `codex/issue47-existing-issue-priority`: AGENTS.md now explicitly prioritizes fixing existing Issues, executing applicable available checks and maintaining canonical evidence. New records support distinct verified findings after duplicate checks. Partially satisfied acceptance remains open. This documentation change was checked with `git diff --check` and relative Markdown target verification. No application behavior or operational approval boundary changed.

### Preview/Staging refresh — 2026-12-01

[Issue #61](https://github.com/shahoo-workspace/shahoo/issues/61), branch `codex/issue61-preview-staging-refresh` from `e964d6b`: existing migration 0020 was applied atomically only to the verified Neon Staging branch. Follow-up SQL verified 19 root migration records, the mapping table and its three indexes, and zero mapping rows. One Preview deployment reached READY at the exact current main SHA; authenticated root and readiness checks returned HTTP 200 with database connected. See the [release verification checkpoint](RELEASE_VERIFICATION.md) for deployment identity, connection limitations and final checks. A subsequent boolean build assertion in Preview `dpl_Arrna6B1CyBwr59n1zd1jQ8ghznW` returned `STAGING_TARGET_MATCH true`, verifying the general Preview value against the exact Neon Staging endpoint and database. Sensitive values were neither printed nor changed. This evidence does not establish Production schema, provider readiness or end-to-end hosted acceptance.

### Windows worker verification — 2026-12-01

[Issue #26](https://github.com/shahoo-workspace/shahoo/issues/26), branch `codex/issue26-worker-schedule` from `e964d6b`: the registration script now gives the five-minute trigger the same 3,650-day repetition period as the monitor. A successful worker run refreshes a file in the logs directory. The monitor flags a missing or stale file. `node --test scripts/windows-worker.test.mjs` passed two source-level checks on Linux. The Windows runner test now inspects the registered task and successful heartbeat. Reboot, missed starts, overlap, timeout and alert behavior still require Windows evidence. See [the Windows guide](WINDOWS_SERVER_DEPLOYMENT.md) and [the target-host rehearsal](https://github.com/shahoo-workspace/shahoo/issues/16).

### S3 transport deadline — 2026-12-01

Branch `codex/s3-request-deadline` from `e964d6b`, [Issue #58](https://github.com/shahoo-workspace/shahoo/issues/58), related to [#32](https://github.com/shahoo-workspace/shahoo/issues/32): PUT/GET/DELETE now use a 30-second deadline, including GET body consumption. Nine media adapter tests passed with synthetic fetch responses and cancellation. Focused ESLint and `tsc --noEmit` passed. No provider request, storage migration or deployment was performed. See [the media guide](MEDIA_STORAGE.md). Issue #32's other criteria remain open.

### Preview/Staging continuation — 2026-12-01

Owner authorization covers synthetic Preview/Staging testing. Live Neon metadata and bounded SQL verified the Staging project/branch and 18 applied root migrations through 0019, with zero active shipping methods. Vercel authenticated fetch verified Preview readiness at deployment `dpl_8GipmBrMfjM4cpVxsqqoLANBjkEs`. The connector did not expose a connection value, so the deployed database target remains unverified before writes. See [the release checkpoint](RELEASE_VERIFICATION.md).

Branch `codex/issue14-guest-shipping-fixture`, based on `e964d6b`, adds isolated application tests for [#14](https://github.com/shahoo-workspace/shahoo/issues/14) and existing quota boundaries in [#31](https://github.com/shahoo-workspace/shahoo/issues/31). The nine-test checkout suite and two additional focused quota tests passed. TypeScript and focused ESLint passed. Hosted checkout, administrator/media verification, PostgreSQL concurrency and target-VPS operations remain outstanding. No Production operation occurred.

### Merge and acceptance checkpoint — 2026-12-01

The owner explicitly approved merging PRs #56, #57, #59, #60, #62, #63 and #64, including possible automatic Production deployment. All seven are merged; integrated application baseline is `3efefa00bd523822020f280983b45260702b1c08`. Original reviewed PR heads had successful executable checks. GitHub reported main unprotected with no active branch rules. Later documentation-conflict resolutions were checked locally and merged without bypass flags; automatic workflows were left to run normally.

Issues #14, #15, #58 and #61 were closed after their acceptance evidence and merged source were verified. A fresh Staging read reconfirmed 19 migrations, cancelled/unpaid/released synthetic checkout, retired synthetic media and two disabled test accounts. On integrated main, 11 checkout, 10 media and two worker tests passed. Final main CI [46687343063](https://github.com/shahoo-workspace/shahoo/actions/runs/46687343063) passed all eight executable jobs; the optional Manus harness was skipped. A Vercel query returned no deployment record for the integrated SHA. No Production database operation, manual Production deployment or provider activation occurred.

A text-conflict helper temporarily truncated the master report during PR #59 integration. The full baseline and all topic additions were restored in PR #60 before the remaining merges. Final review retained every original numbered section heading; the integrated report had 461 lines versus the 408-line starting report. The helper was replaced with a line-based resolver and a minimum-length guard. No application source was deleted by that documentation error.

#26 and #27 remain open for target-host acceptance. #29 and #33 remain closed; #36 remains excluded by owner instruction. The refreshed [Issue index](../REMAINING_ISSUES.md) matches all 18 live open Issues. Next scoped work is #25, then #30/#31.

### Runtime/migration role separation — 2026-12-01

[Issue #25](https://github.com/shahoo-workspace/shahoo/issues/25), branch `codex/issue25-db-role-separation` from main `70d37ff4e15df76c7feeed9cf967732d1c7e1577`: administrative bootstrap now assigns this database/public schema to an unprivileged NOLOGIN owner. Runtime retains table DML and sequence USAGE/SELECT, with SELECT-only access to the migration ledger. Operator migrations authenticate separately and explicitly SET ROLE to the owner; Compose uses a profile-only maintenance container. App/worker do not receive that administrative connection. Linux/Windows restore use the same owner and reapply runtime grants. No root migration file or applied database was changed.

EXECUTED — PASS on Linux / Node 24.22.3: `bash scripts/test-db-bootstrap.sh` against disposable PostgreSQL 16, covering all 19 root migrations, fresh installation, conversion from runtime ownership, preserved synthetic data/ledger, idempotency, unrelated database ownership, scratch restore, runtime DML/identity privileges and denied protected DDL/ledger writes. Legacy PUBLIC ALL grants were deliberately introduced and removed by conversion. Unsupported custom ownership, inherited runtime memberships and a LOGIN migration owner reject before conversion. An initial guard incorrectly included PostgreSQL's internal TOAST objects; the local regression exposed it, and the guard was corrected to exclude internal namespaces before publication.

EXECUTED — PASS: `node --test scripts/linux-safety.test.mjs scripts/migrate-guard.test.mjs` (10 tests), `bash -n scripts/test-db-bootstrap.sh scripts/linux/restore-db.sh`, `node --check scripts/migrate.mjs`, synthetic `docker compose config --quiet`, `npm run typecheck` (including Vite/Nitro prebuild), `npm run lint` (zero errors, 11 existing warnings), and `npm audit --omit=dev --audit-level=high` (zero reported vulnerabilities). `npm run test:project` passed 163 script, 247 application and 152 integration tests (562 total), zero failures/skips. Integration application tests use PGlite; the separate role harness above is real PostgreSQL. The two trailing numbered headings were also made sequential (15/16); the questionnaire stays in section 14 and its handoff reference is unchanged.

CI-real on PR #66 initial head `2c31189`: native Windows bootstrap/service/restore and PostgreSQL jobs passed. The Docker job failed because the maintenance service lacked the private database network (`EAI_AGAIN db`); the service network was corrected. A local-real Compose maintenance run using Node 22 and disposable PostgreSQL then applied all 19 migrations and verified runtime ledger access. A full local Docker build was attempted but blocked by Alpine repository TLS trust; certificate verification was preserved. Follow-up CI on the corrected head is pending. The existing pull_request/main CI triggers remain unchanged. The only workflow edit routes its disposable self-hosted migration through the maintenance container. PostgreSQL CI uses local service/container databases; Windows CI creates a loopback-only temporary cluster. Neither is Production. Corrected-head CI [46695091815](https://github.com/shahoo-workspace/shahoo/actions/runs/46695091815) passed on `0f8d9f4`. Final fixture review also corrected anonymous-volume cleanup (`docker rm -fv`); a real PostgreSQL harness run passed and before/after volume inventories were identical. Nine identified volumes from earlier synthetic bootstrap runs were removed individually, without pruning unrelated resources. Final cleanup-head automatic CI remains pending. No live role conversion, deployment, provider operation or manual workflow run was performed. #23/#24/#28 target-host/security/recovery criteria remain separate; this change does not complete them. #25 stays open pending PR integration and acceptance verification.

### Current snapshot

| Area | Current state |
|---|---|
| Source integration | PR #11 self-hosted integration is merged to `main`; PR #19 documentation refresh is merged |
| Tests and CI | See the verification section for dated CI evidence and the linked PR checks. |
| Database | Source inventory on `main`: 19 root migrations, `0002`–`0020`. See the verification section for historical environment evidence. |
| Payments | PayPing adapter and attempt lifecycle exist, but payment retry/terminal state and reconciliation gaps remain; Live must stay disabled |
| SMS | SMS.ir Verify adapter exists; account/template/delivery is not verified; Live must stay disabled |
| Storage | Disk and S3-compatible adapters exist; Staging bucket configuration is recorded, but complete app-level Preview PUT/GET/DELETE and Production media operation are not proven |
| Hosting | Vercel Preview exists; self-hosted Docker and native Windows scripts are integrated; target VPS rehearsal is outstanding |
| Release | Not approved. Follow the open GitHub release issues and milestone; do not infer readiness from code presence |

## 2. Product and architecture

### Product capabilities present in source

- Public catalog, product detail, variants, cart, server-priced checkout, guest order creation, receipts and order tracking.
- Customer OTP sign-in, account profile, address management, order history and wishlist.
- Admin catalog/product/variant editing, inventory desk, order/customer management, staff permissions, reports and support workflows.
- Database-backed homepage sections, banners, menus, pages, magazine articles and SEO metadata.
- Order fulfillment, shipment records, picking/packing workflows, invoices/print views and carrier-specific tracking-link support.
- PayPing payment adapter and durable payment-attempt lifecycle; SMS.ir Verify and Kavenegar adapters; internal notifications.
- Disk and S3-compatible media storage adapters.
- Health/readiness endpoints, migration scripts, Linux/Docker and native Windows deployment/backup/restore tooling.

“Present in source” does not mean “connected to a live provider” or “verified in Production.” Provider and environment boundaries are in [Provider status](PROVIDER_STATUS.md), [Production guide](PRODUCTION.md), and the release issues.

### Stack and data rules

- React 19, TypeScript, TanStack Start, Vite, Nitro, Drizzle ORM, PostgreSQL/Neon, PGlite for local development/tests, Tailwind, Zod and Zustand.
- Root SQL migrations are ordered under `migrations/`; optional platform-auth SQL under `migrations/auth/` is not part of the shop migrator.
- PostgreSQL is the intended deployed database; a configured PostgreSQL failure must not fall back to PGlite.
- Prices, totals and ledger amounts are integer IRR in storage; display conversion to toman is a presentation concern.
- Server-side code owns price, inventory, authorization, payment verification and transaction boundaries.
- SHAHOO brand assets, Persian copy, RTL layout and the current product identity are to be preserved.

## 3. Implementation history — consolidated by batch

The table below is a concise history of the work recorded across the former Batch 00–10 reports. It is **not** a claim that every historical test was rerun on the current `main` snapshot.

| Phase | Delivered / corrected | Evidence boundary |
|---|---|---|
| Batch 00 — baseline | Read-only inventory of auth, commerce, payments, SMS, admin, media, CMS, support, SEO, migrations and deploy config; recorded baseline issues and test limitations | Static review; no production DB, provider or browser operation |
| Batch 01 — platform safety | Production requires `DATABASE_URL`; no silent PGlite fallback; explicit development/mock gates; seed safety; checkout/address/idempotency protections; build separated from migrations; admin bootstrap safeguards | Source fixes and focused tests; no live provider or Production DB |
| Batch 02 — commerce integrity | Cart merge/adopt rules, server-authoritative checkout, transactional stock/coupon/order updates, payment replay rules, hold expiry/refund/order-transition protections, audit and media cleanup behavior | Focused script/application tests and typecheck recorded in that batch; no real gateway |
| Batch 03 — storefront reliability | Safe not-found/error pages, guarded async actions, cart response ordering and retry behavior, guest/account wishlist isolation, media upload feedback, accessibility primitives | Pure/static tests passed; full browser and responsive verification deferred |
| Batch 04 — homepage/CMS | Database-driven homepage sections, banner carousel interaction/reduced-motion behavior, section ordering and empty states; migration `0010` provisions missing structural homepage sections without inserting demo products | Focused PGlite and source-level tests passed; no Production migration |
| Batch 05 — customer account | Profile fields, immutable verified mobile, address CRUD/default handling, private customer order history and aggregate demographic reporting; migration `0011` | Focused account/address/checkout tests recorded; full browser and Production checks deferred |
| Batch 06 — catalog/content | Product editor, variant and gallery management, CMS page creation, menu/banner/homepage management, article SEO, bounded media/content pickers | Focused CMS/catalog/commerce suites and scoped lint/typecheck recorded; full suite/browser checks deferred |
| Batch 07 — admin operations | Order/customer/inventory desks, authorization/privacy, status reasons, inventory movement history and audit trail; migration `0012` | Focused admin desk and lifecycle suite recorded as 18/18 in Revision 01; PGlite evidence is not PostgreSQL race proof |
| Batch 08 — audit and hardening | Auth scaffold changed to explicit opt-in; Better Auth advisory/API remediation; quote/cart sellability consistency; OTP challenge correctness; seed-collision protections; hardcoded Preview OAuth secret removed from current source and replaced with runtime configuration | Several revision-specific test snapshots passed; four private platform tests remained blocked by missing private `.grok` inputs; the prior credential's rotation was not verified |
| Batch 09 — payment/SMS preparation | PayPing durable attempt model, callback parsing, server-side verification, unknown-outcome persistence, settlement lease recovery and admin review path; SMS.ir Verify adapter and explicit unknown-delivery handling; migrations `0013`–`0016` | Mock/local tests only; no real PayPing payment, SMS delivery, merchant sandbox or Production provider connection |
| Batch 10 / PR #11 — self-hosting integration | Integrated Docker/Node server build, worker, PostgreSQL role bootstrap, Caddy, Linux/Windows scripts, backups/restores, health checks and CI recovery coverage; corrected integration defects before merge | PR #11 candidate CI passed on its recorded pre-merge SHA; no actual owner VPS rehearsal or Production cutover |

### Additional merged work

- PR #1 addressed Vercel runtime loading of PGlite.
- PR #6 added disposable PostgreSQL contention and backup/restore CI coverage.
- PR #8 improved catalog save reliability and admin guidance.
- PR #9 added CMS navigation/central brand settings and S3-compatible media adapter work.
- PR #10 PWA branding changes were closed without merge; they were outside the approved product scope.
- PR #19 refreshed README, contributor guidance and repository documentation. This PR supersedes its previous point-in-time documentation, not the need for this consolidated report.

## 4. Test and verification evidence

### Important historical evidence

| Evidence snapshot | Recorded result | What it proves — and what it does not |
|---|---|---|
| Batch 02 | 205 script tests and 145 pure/app tests passed; alias-enabled commerce suite recorded 37 passes; typecheck passed | That historical baseline only; not a current full-main rerun |
| Batch 03 | 18 pure frontend logic tests and 9 static frontend-source tests passed | Not browser E2E, DOM interaction, mobile or accessibility verification |
| Batch 04 correction | PGlite seed/migration 3/3, static frontend 10/10, CMS/homepage rules 9/9 | Not real PostgreSQL or Production migration |
| Batch 05 | 20 pure tests, 4 account/address PGlite tests, 19 checkout/completion tests, 2 account wiring tests recorded as passing | Not full project suite or live customer data |
| Batch 06 | CMS 12/12, catalog 5/5, commerce/account regression group 41/41, pure rules 16/16 | Not full JS-aware typecheck, full browser or Production |
| Batch 07 Revision 01 | Admin desk + completion flow 18/18 | PGlite behavior, not independent PostgreSQL client contention |
| Batch 08 Revision 02 | Typecheck/lint/build passed; app 215/215; migration/PGlite 94/94; private script group 212/216 | Four private `.grok` tests blocked; no full PostgreSQL/host/provider verification |
| Batch 08 Revision 02.1 | Typecheck/lint/build passed; app 217/217; migration/PGlite 103/103; private script group 212/216; npm audit reported zero vulnerabilities for that snapshot | Historical environment evidence; not a fresh audit of today’s full Git history |
| Batch 09 | Provider/payment/OTP mocked and local suites recorded as passing; full script group 212/216 (four private-harness tests blocked) | Mocked behavior only; no live provider |
| PR #11 candidate CI | GitHub Actions run [45683089313](https://github.com/shahoo-workspace/shahoo/actions/runs/45683089313) passed the candidate's enabled CI jobs, including Quality, Project tests, PostgreSQL, Windows recovery, Docker/self-hosting, provider mocks and security. PR text records 516/516 project checks across groups | Exact pre-merge candidate SHA only; this is not a current run of every subsequent main commit and not a real owner-host rehearsal |
| Vercel Sandbox, 2026-11-25 | 479/479 project tests, typecheck, lint, Vercel build, auth invariant and selected security/worker/S3 checks were recorded as passing on a GitHub main checkout plus a selected overlay | Not a complete test/build of every file in the integrated candidate/archive |
| Latest main workflow after PR #19 | [45687170773](https://github.com/shahoo-workspace/shahoo/actions/runs/45687170773) completed successfully on `f6d2183`; event was dynamic and PR #19 was documentation-only | Not evidence of a fresh full application CI run after PR #11 |

**Do not add historical counts together.** The test groups overlap, use different source snapshots and sometimes run with different dependency sets.

### Current verification status

- At [`fec9e63`](https://github.com/shahoo-workspace/shahoo/commit/fec9e6342487dfe2cbf54d5bebe2bc5a39d7dc41), `main` contains 19 root migrations (`0002`–`0020`). [`0020_oil_product_links.sql`](../migrations/0020_oil_product_links.sql) adds explicit storefront product-to-encyclopedia oil mappings. Approval requires a reviewer and timestamp, and each oil can have at most one approved product mapping. The SQL inventory establishes source contents only.
- The 2026-11-27 report records that [PR #11](https://github.com/shahoo-workspace/shahoo/pull/11) CI applied the 18 migrations through `0019` to disposable PostgreSQL 16. That report and [Issue #13](https://github.com/shahoo-workspace/shahoo/issues/13) record Production at `0016` and Staging and a disposable branch at `0019`. Those observations document the earlier upgrade evidence. Section 11 records the separate isolated Oil Guide branch evidence.
- PR #12 merged as `3a14aba66b56f9c4f6e971b883fa13f1f83db407` after CI run [#303](https://github.com/shahoo-workspace/shahoo/actions/runs/46309444263) passed all eight executable jobs on head `3c611f345082e27ce1469209003d9fdd9c323b5d`; the optional Manus harness was skipped. Project tests included the 0016→0019 synthetic PGlite upgrade and four smoke-target rejection cases, while PostgreSQL integration used the disposable CI service. CodeQL run [#135](https://github.com/shahoo-workspace/shahoo/actions/runs/46309442513) passed both analyses. [Issue #17](https://github.com/shahoo-workspace/shahoo/issues/17) was closed after merge and evidence review. These checks do not prove any Production schema upgrade.
- The 2026-11-27 report recorded a documentation-triggered workflow after PR #19. For checks on the documentation reconciliation, see [PR #50](https://github.com/shahoo-workspace/shahoo/pull/50).
- On 2026-11-30, [PR #53](https://github.com/shahoo-workspace/shahoo/pull/53) merged as `0c52bbac043af8f235f526d443a2d6e1e210465c`. Windows CI now downloads official Caddy v2.11.9 and verifies its pinned SHA-512 before running the Windows host recovery test. CI run [#295](https://github.com/shahoo-workspace/shahoo/actions/runs/46307724166) passed all eight executable jobs; the optional Manus harness was skipped. PR #50 recorded this source/version and run evidence; [Issue #52](https://github.com/shahoo-workspace/shahoo/issues/52) closed after verification. No Production operation or deployment occurred.
- On 2026-11-30, [PR #54](https://github.com/shahoo-workspace/shahoo/pull/54) added a redacted idle-client `pg.Pool` error listener and disposable PostgreSQL backend-termination/reconnect coverage for [Issue #29](https://github.com/shahoo-workspace/shahoo/issues/29). CI run [#307](https://github.com/shahoo-workspace/shahoo/actions/runs/46485951250) passed all eight executable jobs and CodeQL's two analyses; the optional Manus harness was skipped. The recovery test only proves behavior against the disposable runner database, not Production, a full DB-server restart, or the owner VPS. The PR is not yet merged as of this report update.
- After that report update on 2026-11-30, PR #54 merged as `1d2a5f360e556f019db2a3b7a5a3d3bbe2cff650`. CI run [#308](https://github.com/shahoo-workspace/shahoo/actions/runs/46486883772) passed all eight executable jobs and CodeQL's two analyses; the optional Manus harness was skipped. The disposable PostgreSQL reconnect check passed, and Issue #29 was closed after acceptance verification. No Production database, full server restart, VPS, PayPing provider, or deployment was involved. The current issue index reflects the 20 Issues still open at this update.
- Real Production migration, actual owner VPS, authenticated Preview order/admin/media workflows, live provider calls, full-history secret scan and complete accessibility review remain unverified.

- [Issue #49](https://github.com/shahoo-workspace/shahoo/issues/49) reconciliation merged in PR #50 as `5131698926fcc96c2cadcbdca23ab0fd08dbf83e`; its five-file diff and CI run #299 passed. Issue #49 was closed after acceptance verification. At that earlier update, the issue index reflected 21 open Issues.

## 5. Current release blockers and tracking

2026-12-01 — [Issue #27](https://github.com/shahoo-workspace/shahoo/issues/27), branch `codex/issue27-windows-release-runbook` from `e964d6b`: the [Windows deployment guide](WINDOWS_SERVER_DEPLOYMENT.md) now defines release and rollback rehearsal steps. Static review traced NSSM settings, task paths and the restore runbook. No host upgrade or rollback was performed. Target-host evidence remains open in [#16](https://github.com/shahoo-workspace/shahoo/issues/16).

GitHub Issues are the source of truth for status, assignment, conversation and acceptance evidence. The links below point to the current open work. Avoid creating a second copy of an Issue in this report; update the GitHub Issue instead.

| Issue | Current work |
|---|---|
| [#13](https://github.com/shahoo-workspace/shahoo/issues/13) | Take and verify a recoverable backup, then review Production schema upgrade from `0016` to `0019`; no unapproved Production migration |
| [#14](https://github.com/shahoo-workspace/shahoo/issues/14) | Staging shipping-method setup and Preview guest checkout |
| [#15](https://github.com/shahoo-workspace/shahoo/issues/15) | Authenticated Preview admin access and private media upload/read/delete flow |
| [#16](https://github.com/shahoo-workspace/shahoo/issues/16) | Full target-VPS restore, health, reboot and operations rehearsal |
| [#18](https://github.com/shahoo-workspace/shahoo/issues/18) | Provider account, approved templates, sandbox and explicit owner decision for payment/SMS/shipping |
| [#20](https://github.com/shahoo-workspace/shahoo/issues/20) | Payment attempt terminal states and safe customer payment-again action |
| [#21](https://github.com/shahoo-workspace/shahoo/issues/21) | PayPing callback return contract and browser redirect; verify actual method in Sandbox |
| [#22](https://github.com/shahoo-workspace/shahoo/issues/22) | Admin reconciliation queue, alerting, retry and actual refund/compensation procedure |
| [#23](https://github.com/shahoo-workspace/shahoo/issues/23) | Run Windows services/tasks with least privilege and restrictive ACLs |
| [#24](https://github.com/shahoo-workspace/shahoo/issues/24) | Separate Windows runtime environment from database-admin credentials and use Windows media paths |
| [#25](https://github.com/shahoo-workspace/shahoo/issues/25) | Separate migration/schema-owner role from runtime DML role |
| [#26](https://github.com/shahoo-workspace/shahoo/issues/26) | Make Windows worker task duration/heartbeat behavior explicit and test it |
| [#27](https://github.com/shahoo-workspace/shahoo/issues/27) | Versioned Windows release directories, upgrade and rollback runbook |
| [#28](https://github.com/shahoo-workspace/shahoo/issues/28) | Safe restore via snapshot, scratch restore and validated swap |
| [#30](https://github.com/shahoo-workspace/shahoo/issues/30) | OTP brute-force and SMS-pumping policy hardening |
| [#31](https://github.com/shahoo-workspace/shahoo/issues/31) | Review 24-hour guest stock holds and resistance to reservation abuse |
| [#32](https://github.com/shahoo-workspace/shahoo/issues/32) | Re-check lower-priority password hash, S3, storage migration, DB constraints, IIS headers and alerting items |
| [#33](https://github.com/shahoo-workspace/shahoo/issues/33) | Revoke/rotate historical Preview OAuth credential, inspect usage and run a full-history secret scan |

### Do not enable before the relevant gates pass

- Keep PayPing Live and SMS.ir Live disabled until their independent sandbox, contract, authorization and recovery checks pass.
- Do not run Production migrations from this documentation cleanup.
- Do not copy administrator database credentials into the web-runtime environment.
- Do not treat internal refund-ledger entries as money returned by a bank/provider.
- Do not claim an owner Windows VPS is proven by CI on a disposable Windows runner.

## 6. Security review of the current repository snapshot

**Review type:** targeted static review of the Git tree, environment templates, CI workflow, selected authentication/provider files and repository-wide code-search results. This is not a Gitleaks/detect-secrets full-history scan, a dynamic penetration test, or a review of GitHub-hosted Actions secrets.

### Findings

1. **No actual `.env` file was present in the reviewed tracked tree.** The two tracked environment files are examples. Their connection strings/passwords are clearly placeholders. `.env.example` has blank runtime values. `.env.production.example` contains placeholder admin/runtime connection strings and Docker-shaped paths; this is a configuration-template hardening issue tracked by #24, not an observed live password.
2. **No common hard-coded credential signatures appeared in targeted current-source searches** for common GitHub PAT, AWS access key, Stripe live key or Slack bot token prefixes. This does not exclude custom tokens, encrypted/encoded material, secrets in binary assets, environment settings, workflow secrets, or historical commits.
3. **PEM-key pattern follow-up:** code search returned several documentation paths for the phrase “BEGIN PRIVATE KEY”; the fetched current contents of those paths did not contain literal PEM private-key boundary lines. No actual private-key block was observed in those inspected files.
4. **Historical Preview OAuth credential:** Batch 08 Revision 02.1 records that an earlier source archive contained a shared Preview OAuth client secret, removed from the current source and replaced with runtime environment configuration. It explicitly did not rotate/revoke the credential. Because this is a public repository, removal from the current tree does not make a credential safe. Track rotation, usage review and full-history scan in #33.
5. **CI secret check is limited.** The current workflow checks for committed secret-like filenames (`.env`, `*.pem`, `*.key`) and runs `npm audit --omit=dev --audit-level=high`; it does not perform a full content-based scan of all refs/history. Do not report this as a clean secret scan.
6. **GitHub Security alert APIs were not available to this review connection.** No statement is made about the absence of GitHub Secret Scanning or Code Scanning alerts.
7. **Public metadata such as Git author names/usernames and sample hostnames is not itself a credential.** Do not remove attribution/history solely because author metadata is visible.

### Security hygiene changes in this PR

- Expand `.gitignore` to preserve both `.env.example` and `.env.*.example`, while ignoring local environment files, private-key/certificate files, database dumps and common test/build artifacts.
- Add contributor rules prohibiting secrets, connection strings, OTP codes and customer data in public Issues/PRs.
- Preserve the fact of the historical credential exposure and assign the required action; do not rewrite history or claim rotation without an owner-approved operation.
- Keep actual provider tokens, admin database credentials and OAuth secrets in protected environment/secret storage only.

## 7. Repository organization after cleanup

### Current entry points

- `README.md` — concise Persian project overview, quick start, architecture and current document links.
- `AGENTS.md` — portable agent rules; directs every agent to this report and GitHub Issues.
- `PROJECT_HANDOFF.md` — short operational entry point and first steps for the next agent.
- `REMAINING_ISSUES.md` — compact pointer list to GitHub Issues; no second, diverging issue database.
- `CHANGELOG.md` — chronological shipped-change history.
- `DECISIONS.md` — durable product/engineering decisions.
- `docs/PROJECT_MASTER_REPORT.md` — this consolidated implementation, verification, security and release report.

### Archive policy

Old batch reports, handoff snapshots and point-in-time status documents are moved under `docs/archive/` in categorized folders. They are retained as historical evidence and are **not** current instructions. Technical runbooks, provider configuration references, migration history, tests, code, and official brand assets remain in their current locations.

### Active PWA scaffold removal

The owner directed removal of the Grok-branded PWA/install scaffold after dependency review. The implementation branch removes its Vite plugin, Nitro middleware, install tutorial, shared PWA/head-injection helpers, virtual OG module declaration, route references, and `public/__grok/` assets as one unit. Separate Grok authentication, host detection, connector and preview-bridge integrations remain because they are independent runtime paths; removing them without a replacement would change login and host compatibility. This source cleanup does not rewrite Git history or remove historical PR #10/archive evidence.

Likewise, logo files that share content hashes may be compatibility aliases/fallback assets or are used in invoice/preview code. They were not removed without a complete runtime/brand-reference review.

## 8. Operating rules for future agents

1. Start with `AGENTS.md`, this report, then open GitHub Issues and the release milestone.
2. Re-fetch the latest `main`, the relevant Issue and open PR state before making changes. This report has a date and base SHA; it can become stale.
3. Work on a feature branch and submit one focused PR. Do not push directly to `main`.
4. Add evidence and update the corresponding GitHub Issue; do not create another batch-status document for every pass.
5. Label each verification accurately: executed pass, executed fail, environment-blocked, not executed, or static review only.
6. Do not use Production credentials/data in tests, builds, migrations or restore procedures. Use disposable PostgreSQL and synthetic data.
7. Preserve the SHAHOO RTL/brand and existing server-side transaction/auth boundaries.
8. Keep provider gates fail-closed. No real PayPing/SMS/shipping connection without explicit owner authorization.
9. Close an Issue only when its acceptance criteria are proven and the test/operational evidence is recorded.

## 9. Source documents and retained technical references

The documentation index is [docs/README.md](README.md). Keep the technical guides there as focused references: production, release checklist, self-hosting, Windows/VPS, backup/restore, PostgreSQL verification, payment state machine, provider status, media storage and security hardening.

**Supersession rule:** for current implementation and release status, this report and the current GitHub Issues supersede old “current status” wording inside archived batch reports. Archived reports remain useful for historical context and the exact scope of the corresponding phase, not for current readiness claims.


## 10. Security, licensing and documentation roadmap — 2026-11-27

### Evidence-based findings

The following are engineering review findings and open verification items, not a penetration-test certificate or legal opinion.

| Area | Finding | Tracking / release consequence |
|---|---|---|
| Historical credential | A shared Preview OAuth credential was present in an earlier source snapshot. Current-source removal is recorded, but revocation/rotation and full-history scan are not verified. | [#33](https://github.com/shahoo-workspace/shahoo/issues/33); do not rewrite public history or rotate without owner/provider authorization. |
| DDoS / bots / WAF | Selected application rate limits exist, but end-to-end edge protection, WAF/bot policy, upstream DDoS coverage, distributed abuse resistance and bounded load results have not been established. | [#35](https://github.com/shahoo-workspace/shahoo/issues/35); no claim of DDoS immunity. No volumetric testing against Production. |
| Repository licensing | No root `LICENSE` or `NOTICE` file was found in the reviewed snapshot. `package.json` has `private: true`, which is not a license or proof of rights. This is not by itself proof of infringement. | [#36](https://github.com/shahoo-workspace/shahoo/issues/36); owner/legal decision required before publishing distribution terms. |
| Third-party dependencies and fonts | Exact license/notice obligations for locked direct/transitive dependencies, Vazirmatn, Cinzel and other bundled assets have not been fully inventoried. | [#36](https://github.com/shahoo-workspace/shahoo/issues/36); SBOM and license review required. |
| Grok/PWA rights and source history | The owner directed removal of the active Grok-branded install/PWA scaffold after dependency review and stated that rights to other SHAHOO project materials belong to them. The current implementation branch removes those active files; `main` and Git history remain unchanged until merge. Separate Grok auth/host integrations remain. | [#36](https://github.com/shahoo-workspace/shahoo/issues/36); owner statement is recorded as project direction, not independently verified legal evidence. Keep open for distribution posture and third-party dependency/font/license obligations. |
| Legal/customer-facing content | Rights to logos, photography, product copy, scientific excerpts and published terms/privacy/returns content require documented provenance and qualified review. | [#36](https://github.com/shahoo-workspace/shahoo/issues/36); engineering review is not legal advice. |

### Security verification boundaries

- Existing application controls such as OTP/admin throttles and guest checkout limits are targeted controls, not a substitute for network/edge DDoS mitigation.
- The current repository review did not establish a configured WAF, CDN bot-management policy, provider-side DDoS profile, or measured load capacity.
- No authorized dynamic penetration test, volumetric DDoS simulation, full-history secret scan, or real-host security validation was performed in this review.
- The current CI secret check and `npm audit` evidence are scoped checks; neither proves the entire Git history or every deployed environment is free of secrets/vulnerabilities.
- The security hardening guide is a checklist/reference, not a certification against OWASP ASVS or proof that every described host control is active. Verify the actual host, proxy, firewall, headers and service permissions.

### Ordered remediation roadmap

| Priority / phase | Work | Exit condition |
|---|---|---|
| P0 — credential containment residual | Issue #33 was closed at the owner's direction. Historical scan evidence classified the two PayPing candidates as a documented placeholder; OAuth revocation, provider log review and complete historical exposure assessment remain unverified. Do not claim provider-confirmed revocation or a completed history rewrite. | Residual risk remains visible here despite the closed Issue; revisit if the owner requests further credential verification or new evidence emerges. |
| P0 — distribution/rights decision | Resolve #36: record the owner-provided rights statement, define proprietary/public-viewable/open-source posture, complete dependency/font/asset license review and retain SBOM/notice evidence. The active Grok/PWA scaffold is being removed on the linked implementation branch. | Approved distribution posture, dependency/font obligations and remaining asset decisions recorded; Issue stays open until merge and acceptance verification. |
| P1 — edge and abuse protection | Resolve #35: map actual traffic path; define WAF/DDoS/bot policy, proxy trust, endpoint-specific rate limits, telemetry and bounded Staging load tests. | Controls configured or explicitly deferred with risk acceptance; tests and residual limits documented. |
| P1 — application security backlog | Reconcile #30–#32 and relevant #23–#28 items against current `main`; split independently verified defects, preserve existing fail-closed and least-privilege behavior. | Each Issue has current source evidence, focused fix and executed tests. |
| P1 — operational release gates | Resolve #13–#18 and payment recovery #20–#22; Production migration and live providers remain separately authorized operations. | Backup/restore, provider sandbox, Preview and target-host evidence meet their Issues. |
| P2 — controlled oil recommendation integration | Resolve #37 only: connect the v3.2 knowledge source to the existing recommendation engine through isolated, read-only access and explicit product mapping. | Approved/signoff data only influences recommendations; tests pass in disposable Neon/Staging. |

### Documentation policy for all agents

The repository's existing files remain the documentation system of record. Do not create a new report, audit report, batch summary, status file, handoff file, or duplicate issue register for each agent session. Extend this report and the existing focused runbooks; update the compact `REMAINING_ISSUES.md` index and the corresponding GitHub Issue. Keep `PROJECT_HANDOFF.md` concise. New documentation files require explicit owner approval when no existing document can reasonably be extended.

### Current decisions and boundaries

- Production release remains **NOT APPROVED**.
- No Production database import/migration, live provider activation, DNS/firewall/WAF change, destructive test, credential rotation, or public Git-history rewrite is authorized by this roadmap alone.
- The oil encyclopedia is a reusable future knowledge source for agents and content workflows. Its only current runtime integration scope is the existing oil recommendation system; public encyclopedia pages, broad CMS/product integration, automatic content generation and manufacturing/formulation are out of scope. See [#37](https://github.com/shahoo-workspace/shahoo/issues/37).


## 11. Oil Encyclopedia v3.2 recommendation integration preparation — 2026-11-27

### Owner-approved scope

The encyclopedia remains a reusable knowledge source for future agent-assisted product creation, product descriptions, customer Q&A and educational content. The current owner-approved runtime scope is the Oil Guide/recommendation experience. PR #42 integrated approved encyclopedia enrichment into the existing recommender; PR #45 adds a separate database-driven taxonomy/discovery baseline. The owner has since clarified that the desired primary experience is a guided customer questionnaire returning three ranked oils from all 41 canonical encyclopedia oils, independent of storefront product availability. The current PR #45 visual design is not accepted as final and is to be redesigned by the next agent. Broad CMS/product/API integration beyond the Oil Guide, automatic content generation and manufacturing/formulation remain out of scope. Tracking: [Issue #37](https://github.com/shahoo-workspace/shahoo/issues/37), [PR #42](https://github.com/shahoo-workspace/shahoo/pull/42), [PR #45](https://github.com/shahoo-workspace/shahoo/pull/45). See [Oil Guide Product & Design Handoff](OIL_GUIDE_PRODUCT_AND_DESIGN_HANDOFF.md).

### Current application behavior and integration design

- The existing `/oil-guide` uses product-level `oilFinder` metadata (intended use, texture and scent) and a simple score. It does not currently use the encyclopedia.
- Merged PR #42 adds a separate `oil_product_links` mapping table with `pending/approved/disabled` states. No product-to-oil mappings are inferred or prefilled; approval requires an admin identity and timestamp.
- The encyclopedia reader is opt-in through `OIL_ENCYCLOPEDIA_ENABLED=true` and a separate `OIL_ENCYCLOPEDIA_DATABASE_URL`. It never falls back to the storefront `DATABASE_URL`.
- The runtime reads only `oil_encyclopedia.public_oil_profiles` and `oil_encyclopedia.public_safety_warnings` in a `READ ONLY` transaction. It does not query base research/audit tables.
- Existing recommendation scoring remains unchanged. Approved bank facts and safety warnings enrich mapped results; no unapproved narrative is converted into recommendation tags.

### v3.2 data and SQL import checks

- Re-ran `validation/validate_v32.py` from the supplied archive: **0 errors, 0 warnings, 44 active JSON tables, 16/16 fail-closed tests passed**.
- The validator explicitly reports SQL execution as `NOT_RUN`; it validates the data package, not a live PostgreSQL import.
- All 41 oil profiles have `customer_display_allowed=false`; 22 are eligible-but-pending and none is approved. All 14 safety dossiers also have zero final approvals. The customer-facing views therefore correctly return no approved records today.
- The v3.2 bundle still has version drift: `schema_v32.sql` header and `DATABASE_SCHEMA.md` / `DATA_DICTIONARY.md` identify v3.1. `Table_Decisions.json` also contains legacy `row_count/location` keys alongside the v3.2 `rows_v3/location_v31` shape. The dedicated importer corrects the generated header and normalizes those legacy keys without modifying the original archive or dropping the data.
- The importer namespaces the 47 SQL tables and 7 views into `oil_encyclopedia`, scopes the read role's grants/revokes/default privileges to that schema, imports only the 44 active JSON tables, and skips the consolidated export and validation report. It is separate from the normal storefront migration runner.

### Staging and branch observations — 2026-11-27

- Created isolated Neon branch `oil-encyclopedia-v32-integration` (`br-raspy-river-b9kyn1t1`) from Staging after aggregate checks found no customer or order rows in the source Staging branch.
- Applied and verified migration #0020 (`oil_product_links`) on that isolated branch only. The table and indexes exist; mapping row count is **0**. The `pg_trgm` extension and NOLOGIN group role `shahoo_oil_encyclopedia_reader` were also created/verified there; no encyclopedia tables or views have been imported yet.
- The full v3.2 encyclopedia schema and data have **not** yet been imported into this branch. The dedicated importer has not yet been run against Neon. The reader group is NOLOGIN, non-superuser and non-BYPASSRLS; no dedicated LOGIN reader credential exists.
- The final PR CI run for head `57f371bdf041c6ed4f8e72f59a16eb786531919b` passed all eight executable jobs (project tests, PostgreSQL integration/migrations, quality, Docker/Compose, migration inventory, security, Windows build/recovery, payment/SMS mocks); the private Manus harness was skipped by design. The package validator still reports SQL execution as `NOT_RUN`.
- The 2026-11-27 record reports no Vercel encyclopedia environment variables or manual deployment during this work. The Vercel history checked at that time contained no deployment for merge commit `b51be73505b4e43c1e61b0a877d153d3de483b61`. It records no changes to Production or shared Staging configuration.

### Next gates

1. Run the guarded importer against the isolated Neon integration branch only; verify 47 tables, 7 views, row counts, foreign keys, view definitions, role privileges and zero approved-view rows.
2. Create a separate login role as a member of `shahoo_oil_encyclopedia_reader`; verify it cannot write or access unrelated schemas. Add `OIL_ENCYCLOPEDIA_DATABASE_URL` only to a specifically approved Staging Preview environment; keep the feature flag off until tests pass.
3. Test the existing recommendation path for missing source, no mapping, ambiguous mapping, unapproved records, safety warnings and synthetic approved fixtures. Existing scoring must remain unchanged.
4. Confirm actual sellable product identities and create explicit, reviewed product mappings; no name-only inference. Obtain qualified content/safety signoff before any record can pass the public views. Only then consider enabling the feature in Staging.
5. Production import, migration, environment changes and feature activation require separate explicit owner approval and the normal Production migration/backup gates.

## 12. Oil Guide database-driven taxonomy and discovery — 2026-11-27

### Implementation in PR #45

- [PR #45](https://github.com/shahoo-workspace/shahoo/pull/45) merged into `main` as `fec9e6342487dfe2cbf54d5bebe2bc5a39d7dc41` on 2026-11-28. It introduces a data-driven discovery experience under the existing `/oil-guide` route while retaining the existing quick recommendation wizard.
- The new route architecture includes area, category, concern, search and canonical oil-profile pages. All encyclopedia reads are server-side through validated TanStack Start server functions and the separate optional reader connection.
- The new reader accesses only explicit `public_guide_*` views and the existing `public_oil_profiles`, `public_claims`, `public_protocols`, `public_faq`, `public_oil_qa`, `public_safety_warnings` and `public_problem_oils` views. It does not read internal research/audit tables.

### Taxonomy derived from the actual v3.2 package

- The importer creates `guide_areas`, `guide_categories`, `guide_concerns` and `oil_guide_mappings` in the isolated `oil_encyclopedia` schema; it does not add conflicting tables to the storefront `public` schema.
- Three navigation areas are defined: Hair, Skin and Topical use.
- Five source-backed categories are derived from actual `Applications.category` values: `ساقه مو`, `ریشه مو و پوست سر`, `پوست`, `سنتی و موضعی` and `ماساژ`.
- The 38 concern/topic records preserve their canonical `Applications.app_id`. The source's combined `ریشه مو و پوست سر` category is retained as one category; the source does not justify splitting roots and scalp. No independent hair-ends, hair-length or feet categories are fabricated.
- Oil-to-topic relationships are generated from actual `Problem_Oil_Map` records, retaining canonical `oil_id` and supporting `map_id`. These are inserted only as `needs_human_review` / `hidden`; this is a traceable review queue, not customer-facing eligibility.

### Publication and least-privilege gates

- The public guide mapping view requires an explicit manual mapping approval (`review_status=approved`, `display_status=published`, reviewer and timestamp) and a matching row in the existing signed-off `public_problem_oils` view plus the signed-off `public_oil_profiles` view.
- The read-only role receives SELECT only on the four new `public_guide_*` views. It receives no direct SELECT on the taxonomy mapping tables or internal v3.2 research tables.
- Public area/category metadata may be listed with an approved oil count of zero. Concern pages and oil cards appear only when at least one valid public mapping exists. Profile sections are omitted unless their respective approved public view returns data.
- If the reader is disabled or unavailable, the UI shows an explicit status message and never falls back to unverified storefront metadata or hardcoded oil profiles.

### Historical verification — 2026-11-27

- A failed PR #45 typecheck during review showed that TanStack route types had to be generated first. The fix ran the Vite build as `pretypecheck` before `tsc`.
- The implementation notes recorded Staging deployment `dpl_BBvx9Qsi7p4HCi1gsfBLctpQX1Y7` as READY at pre-merge commit `9b31e20af170158324ad1cedb7ced19a06cba118`. The separate encyclopedia database was unimported and unconfigured at that point, and the guide showed its disabled-source state.
- At that checkpoint, the taxonomy SQL had not been run on the isolated branch. The notes recorded no dedicated reader login, Vercel encyclopedia configuration, product mappings, customer-content approvals, feature activation or Production changes.

### Next steps after the merge

Follow the import, reader, review and activation gates in section 11 and track their status in [Issue #37](https://github.com/shahoo-workspace/shahoo/issues/37). During an authorized Staging verification, check the merged route tree and safe empty state. On the isolated import branch, verify the four taxonomy views, source relationships, grants and zero initial customer-visible mappings before any publication review.

## 13. Owner-clarified Oil Guide recommendation and redesign direction — 2026-11-27

The owner clarified that the current PR #45 visual design is not the desired final UX. The implementation must be preserved as a technical baseline, while the customer-facing experience is redesigned around a guided questionnaire and a three-result ranked recommendation.

- Candidate universe: all 41 canonical v3.2 oils, not the current three storefront oil products. Product mapping, listing status and stock must not affect recommendation eligibility or rank.
- Separate canonical oil identity, reviewed recommendation eligibility, customer-content publication approval and commerce availability. The current v3.2 snapshot still has no final-approved oil profiles and no customer-approved Problem_Oil_Map rows; no publication gate may be bypassed to make the feature appear populated.
- Questionnaire: source-backed areas, categories and concerns, with relevant progressive questions for hair/skin attributes, intended use, preferences and sensitivities only where reviewed data supports them.
- Results: three unique oils ranked 1–3 whenever at least three are legitimately eligible. Use a transparent 0–100 compatibility score, not a claim of proven efficacy or probability. Safety exclusions are hard gates; missing data is not a positive match.
- A non-stocked/non-listed oil remains a valid recommendation; show commerce availability separately and offer a purchase link only for an explicit oil-product mapping.
- Do not invent unsupported concerns/categories, benefits, usage protocols or safety claims. Keep the roots/scalp category combined as in source data unless reviewed evidence justifies a taxonomy change.
- Full requirements, current code paths, operational limitations, UX direction and acceptance tests are documented in [docs/OIL_GUIDE_PRODUCT_AND_DESIGN_HANDOFF.md](OIL_GUIDE_PRODUCT_AND_DESIGN_HANDOFF.md). This focused document was explicitly requested by the owner.

This section supersedes any earlier implication that the final Oil Guide should remain a product-only recommender or that its customer experience should be limited to browsing the taxonomy. No production action is authorized.


## 14. Oil Guide guided questionnaire and 41-oil recommender — 2026-11-27

### Branch and preservation boundary

- During the original review of PR #45, the follow-up branch `feat/oil-guide-guided-recommendations` was created from the inspected PR #45 head `bc726036d3e185d02113dc10dc4e8c91ba2ed80f`, not from `main`.
- At the time of that handoff, the changes were isolated to the follow-up branch. The notes recorded no merge, shared database import, Vercel secret/flag update, Production change or deployment at that point.

### Implemented in the follow-up branch

- Replaced the primary `/oil-guide` customer journey with a Persian RTL, mobile-first staged questionnaire. The old product-only recommender is no longer the primary flow; the existing taxonomy/search pages remain secondary browse paths.
- Added validated server functions for questionnaire data and recommendation submission. Encyclopedia reads use the separate connection in read-only transactions and only the dedicated guide views. The browser never connects to Neon.
- Added an explicit recommendation review table, seeded pending for every canonical oil. Its limited customer-facing name/attribute snapshot is NULL by default and must be transcribed from source and approved by an authorized reviewer; import does not auto-fill it. The review table keeps `recommendation_status`, `safety_decision` and `display_status` separate; the candidate view exposes recommendation-candidate eligibility and customer-display approval separately and combines them only for customer ranking. A new candidate view starts from all canonical `oils` rows and has no storefront/product/inventory join. Names and facts are returned only after separate recommendation-specific human review and limited display approval.
- Recommendation snapshot approval, recommendation eligibility, safety decision, limited customer display approval and questionnaire concern approval are separate from full encyclopedia profile/public-content approval. Every scored concern relationship must still pass its human mapping review and the source `public_problem_oils` final-signoff view. The new questionnaire label gate is limited to the new recommender views; the existing PR #45 `public_guide_oils` browse projection retains its prior behavior and the detailed profile/browse gates remain unchanged.
- Added deterministic scoring (initial weights: concern 60, category 25, area 10, texture 5), reason codes, factor breakdown, canonical-ID deduplication, deterministic tie-breaks and hard safety eligibility gates. Scores are compatibility scores, not clinical efficacy or probability.
- Added post-ranking storefront availability enrichment. Approved product mapping, product publication and stock are never candidate filters or scoring inputs.

### Tests added

- `scripts/oil-guide-recommendations.test.mjs`: 41 canonical candidate rows remain in the pool when only three storefront products are mapped; an unlisted oil can still rank; commerce metadata does not change rank/score; deduplication, safety exclusions, missing attributes, deterministic ordering and fewer-than-three behavior.
- `scripts/oil-guide-taxonomy.test.mjs`: review/publication gates and the canonical-oil-rooted recommendation view, including the absence of storefront/inventory joins.
- CI run #280 on follow-up head `78dbc447ac5350241138e18276a888bba281c9f9` completed successfully. Project tests: 147 passed, 0 failed. Quality/build, PostgreSQL integration and migrations, migration inventory, security checks, Windows native build/recovery, self-host Docker/Compose validation, and payment/SMS mocks all passed. The optional Manus private platform harness was skipped by the workflow. This is CI verification only; it is not a database import or deployment.

### Data and release observations — 2026-11-27

- At that checkpoint, the v3.2 source had no final-approved full oil profiles or public problem-oil mappings. The recommendation-specific snapshots and concern/mapping approvals were pending or hidden.
- The follow-up notes recorded that the full source import and SQL execution against the isolated Neon branch were still pending. The questionnaire was designed to show the insufficient-approved-data notice until at least three oils and their source-backed relationships pass the separate recommendation, safety and display reviews.
- The 2026-11-27 follow-up notes recorded no changes to PR #45’s Staging preview, its disabled-source state or the existing Production release boundaries.


## 15. Owner-directed Grok/PWA scaffold removal — 2026-11-29

- Issue #36 is the tracking Issue. The owner directed removal of the Grok-branded install/PWA scaffold after dependency review and stated that rights to other SHAHOO project materials belong to them. This is recorded as an owner statement, not independently verified legal evidence.
- Branch `codex/remove-grok-pwa-subsystem` is based on `main` at `fec9e6342487dfe2cbf54d5bebe2bc5a39d7dc41`. The implementation removes the PWA Vite plugin, Nitro middleware, shared platform PWA/head injector, virtual OG identity declaration, install page, PWA assets under `public/__grok/`, root manifest/icon references, and its PWA-specific test file.
- Generic root-page metadata (title, description, Open Graph website tags and Twitter card) remains. The general share-card check remains, decoupled from the removed platform helpers. Grok authentication, connector/host detection and preview-host bridge code remains because it is a distinct runtime integration whose removal would affect login/host behavior without a replacement plan.
- Focused verification: `node --test scripts/brand-check.test.mjs` passed 8/8. `node --check` passed for `scripts/brand-check.mjs`, `scripts/brand-check.test.mjs` and `scripts/run-tests.mjs`; `git diff --check` passed. Static search found no active-source references to the removed PWA plugin, `/__grok` routes, manifest endpoint or install page.
- `npm`, installed dependencies, typecheck, application test suite and build were unavailable/not run. No database, secrets, provider settings, Vercel, Production or deployment were touched. No history rewrite was performed; old PR/archive evidence and prior commits remain.
- Issue #36 remains open: PR/merge and acceptance verification are pending, as are the approved distribution posture, formal SBOM and third-party package/font obligation review. The owner's rights statement does not resolve third-party license obligations.

### Oil Guide acceptance follow-up — PR #46
Ranking requires a selected category and, when supplied, a selected concern. Only active concern relationships enter the candidate projection. Published snapshots require a source version, record reference and review note. Optional questions follow the selected categories and topics. Verification covers context-only rejection, active concern filtering and provenance constraints. The isolated v3.2 import and human approval of customer content remain open in #37.


## 16. Agent governance, quota discipline and context handoff — 2026-11-28

This policy update is tracked by [Issue #47](https://github.com/shahoo-workspace/shahoo/issues/47) and is defined operationally in [AGENTS.md](../AGENTS.md). It applies to the owner, maintainers and all AI coding agents.

### Issue-first work and closure

- Material bugs, security/reliability/performance findings, architectural concerns, technical debt and substantial implementation tasks must be duplicate-checked and represented by a GitHub Issue before implementation.
- Each Issue records evidence/context, impact, scope/non-goals, acceptance criteria, dependencies/risks and expected verification. The corresponding existing technical docs/runbooks retain the durable technical explanation; the Issue remains the canonical task tracker.
- When resolved, update the Issue with the linked PR/commit, checks actually run, acceptance results and remaining risk. Close only after merge and verification. Unresolved or blocked findings remain open with an explicit reason. Trivial changes may be included in an existing Issue/PR.

### Quota-aware execution

- Perform investigation, reproduction and proportionate tests in the agent's local/sandbox environment first. Batch coherent changes and push when a reviewable checkpoint is ready.
- Avoid unnecessary deployments, repeated Preview deployments, manual workflow reruns, duplicate branches/PRs, repeated push cycles and noisy status activity. Use hosted Preview only when the behavior under test requires it.
- Run focused local checks first and use one appropriate CI checkpoint for the PR. Never weaken or bypass required checks, release controls or security gates to save quota. No live provider or Production operations are authorized by this process rule.

### Fast onboarding and continuity

- Replacement agents receive a progressive reading path: AGENTS.md, PROJECT_HANDOFF.md, relevant portions of this report, docs/README.md only as an index, then the specific Issue/PR and task-related source/tests. Archived Batch reports and unrelated code are not mandatory onboarding material.
- ZIP-only agents start from the same compact context files and package.json, inspect the top-level tree, and then trace only task-specific paths. They must not bulk-read the repository. Lack of live GitHub access must be reported as an unknown, not guessed.
- PROJECT_HANDOFF.md is the concise shared start point; this report remains the single implementation/verification record; GitHub Issues remain the task tracker. Do not create a new report/handoff for each agent switch.

### Scope and verification of this update

This is a documentation/governance change only. It does not alter application code, CI workflows, deployment configuration, environment variables, database state, provider credentials or Production. No deployment or manual workflow run is part of this change. Acceptance is verified by reviewing consistency across AGENTS.md, PROJECT_HANDOFF.md and this section; runtime/build tests are not applicable to the documentation-only change.


### Local verification of S3 signing correction

On application source `549e108eff7d0080e7afea1573de902170fcfbc3`, Linux / Node 24.22.3:

- `node --experimental-strip-types --test --test-name-pattern="canonical alphabetically" src/server/media/disk.test.ts` failed before the correction, reproducing the PUT signature discrepancy.
- `node --experimental-strip-types --test src/server/media/disk.test.ts` passed all seven tests after correction.
- `npm run typecheck` passed, including its Vite/Nitro pretypecheck build.
- `npm run lint` passed with zero errors and eleven existing warnings.
- `env -u DATABASE_URL -u RESTORE_DATABASE_URL NODE_ENV=test npm run test:project` passed 160 script, 244 application and 148 integration tests, 552 total with zero failures. npm's completion record reported exit 0. The outer shell's later result-printing command had a quotation error after the test runner finished; the suite was not repeated for that logging error.
- `git diff --check` passed. Newly added relative documentation links resolve. A full-file link scan still sees the pre-existing release-guide TEST_REPORT link; its canonical-link correction is already in PR #62 and is not duplicated here.

No Windows host, Production operation, real payment/SMS/shipping provider call or global configuration change was performed. PostgreSQL/PGlite and provider-mock evidence retain their existing environment boundaries.


### Staging media acceptance after credential repair — 2026-12-01

The owner approved an independent credential on `shahoo-staging/staging`, limited to storage:read/storage:write and expiring 2027-03-01 00:00 UTC. Only the existing branch-specific sensitive Preview S3 credential variables were updated. Deployment `dpl_7gfCqhdcZ8V4cMCSgucUghdzDUFt` reached READY at application source `7770aaf`.

Executed Chromium/Playwright checks passed: panel JPEG upload, application read HTTP 200/595 bytes, existing private-object unsigned GET 403, panel retirement, zero matching active objects in a prefix-limited Neon lookup and fresh application read 404. Anonymous and authenticated-but-unprivileged upload attempts returned 401 and 403 respectively. Two synthetic administrators were disabled, password hashes cleared, sessions revoked and private local credentials/browser state removed. The retired media audit row remains. The existing public media cache can retain earlier responses for 3,600 seconds.

No application code changed in this credential/hosted-verification checkpoint. The prior 552-test local run and typecheck/build/lint evidence remain tied to the application source identified above. Documentation whitespace and newly added relative links were checked. #15 was subsequently closed after PR #64 merge and acceptance verification. See [media verification](MEDIA_STORAGE.md) and [release verification](RELEASE_VERIFICATION.md). No Production operation occurred.


### OTP abuse controls checkpoint — 2026-12-01

[Issue #30](https://github.com/shahoo-workspace/shahoo/issues/30), branch `codex/issue30-otp-abuse-controls` from main `70d37ff`: six-digit codes replace the previous five-digit policy. Existing per-mobile/IP send and cross-challenge verification limits remain. Shared atomic 50/15-minute and 500/24-hour send-attempt budgets bound simultaneous identity rotation; 80%/100% crossings create bounded redacted audit signals. Public non-preview responses acknowledge requests uniformly across account states and delivery outcomes; failed challenges remain invalidated and unknown-delivery challenges stay redeemable. No template, live provider, schema, Production setting or credential was changed.

EXECUTED — PASS on Linux / Node 24.22.3: 22 focused OTP tests, typecheck including Vite/Nitro prebuild, and lint (zero errors/11 existing warnings). Real PostgreSQL 16 Alpine multi-connection execution passed the new shared-budget contention scenario plus existing checkout/expiry/payment/cancellation and scratch dump/restore checks, preserving all 19 migrations. The existing PostgreSQL harness was reused; its local client image tag resolved to the same official 16 Alpine image for this run. A first Debian-image attempt hit local Docker filesystem capacity before database startup; that newly pulled image was removed and the smaller already available image reused. No database or application assertion failed in that attempt. The first new response-parity test omitted the required mock-enable flag; it failed closed, the fixture was corrected and the focused suite passed. The first full run reported six worker-fixture ENOSPC failures during image extraction; the clean frozen-source rerun passed all 162 script, 248 application and 157 integration tests (567 total, zero failures/skips) after local capacity recovery. Final `tsc --noEmit` and focused ESLint passed. A headless Chromium/Playwright check on an ephemeral loopback dev server passed the auth invariant, six-digit generation, five-digit form rejection, session creation, profile and settings access. It used only in-memory PGlite and synthetic data; external browser requests were blocked by policy and none were attempted. Three provisional browser assertions targeted a logout control outside its settings section; the final source-informed navigation check passed. The new JSONB alert test was also corrected to compare exact fields independently of key ordering; no application gate or required assertion was removed.

See [the security threat model](SECURITY_HARDENING.md#otp-threat-model-and-bounded-send-budget--2026-12-01) for rate assumptions, rollout effects and residual timing/availability risks. #30 remains open for review/integration, owner capacity/pricing decisions, provider billing caps and actual monitoring delivery. Audit-row creation and mocks do not establish external acceptance. PR #66 separately covers #25 and is not included in this branch's diff. No live SMS, provider activation, Production database operation, deployment or manual workflow run occurred.


### Guest reservation policy evidence — 2026-12-01

For [#31](https://github.com/shahoo-workspace/shahoo/issues/31), the limiter/pricing/checkout/expiry files match main `70d37ff`. A local PGlite limiter probe admitted 30 distinct synthetic IP/cart pairs. A separate application probe used all 19 root migrations: two guests held both available units and blocked a third checkout; synthetic expiry released both holds once and allowed the third checkout. No oversell or outbound request occurred. This is sequential application/limiter evidence, not 30 orders, real PostgreSQL concurrency, provider acceptance or an applied policy fix. The 24-hour policy remains unchanged. The Issue explicitly reserves duration/login decisions for the owner; that decision is pending. Keep #31 open and preserve the existing expiry/heartbeat safeguards.


At the pre-approval checkpoint, PR #66's final head `0604501bdc9af77296d056b476aad932eb1dd282` passed all eight executable CI jobs in [46696143276](https://github.com/shahoo-workspace/shahoo/actions/runs/46696143276), with optional Manus skipped. It remains open pending owner authorization for a possible automatic Production deployment from its merge. No live role conversion is included in that approval request. Main remains `70d37ff`; a fresh Vercel query using the verified project ID returned no deployment record for that SHA.

### Native Windows environment separation — 2026-12-01

[Issue #24](https://github.com/shahoo-workspace/shahoo/issues/24), branch `codex/issue24-windows-env-separation` based on PR #66 head `0604501`: dedicated runtime/operator Windows templates replace the combined Docker-template onboarding. Administrative readers require a protected SYSTEM/Administrators-only owner/ACL, valid explicit runtime/admin URLs for the same destination and distinct roles. Runtime readers reject operator fields. DB tools default to `.env.admin`, the monitor uses its own protected `.env.monitor` without DB credentials, and app/worker/Caddy/local media use `.env`. Native media tools reject Docker/relative paths. No existing host configuration or credential was read, copied or changed.

The existing Windows CI harness now separates its synthetic files, tests missing/unprotected/mixed-target rejection and a LOCAL SERVICE file-open denial, inspects the actual NSSM environment for forbidden fields, then runs the existing fresh role/migration, HTTPS, worker and DB/media restore flow. The probe opens no credential content and emits only SID/denial state. It cleans its temporary task, and the runner fixture removes its own services/tasks/files. These Windows assertions were pending at the initial Linux checkpoint. Native CI [46703766341](https://github.com/shahoo-workspace/shahoo/actions/runs/46703766341) subsequently passed on exact code head `50c05bff1447da9906060e7f41a6722c6f421a7a`, independently rechecked on 2026-12-02: all eight executable jobs succeeded; optional Manus skipped. The Windows job executed `scripts/windows/test-host.ps1`, including the unconditional LOCAL SERVICE denial, protected-file rejection, NSSM environment and restore assertions. This is CI-real Windows evidence, not execution on this Linux computer or the owner VPS. EXECUTED — PASS on Linux / Node 24.22.3: `node --test scripts/windows-worker.test.mjs scripts/linux-safety.test.mjs` (11 tests); `npm run test:project` (163 script + 247 application + 152 integration = 562 tests, zero failures/skips); `npm run typecheck` including Vite/Nitro prebuild; `npm run lint` (zero errors/11 existing warnings); `git diff --check`; and all 42 relative Markdown references. Drive/UNC versus Docker/relative-path pattern review is STATIC REVIEW ONLY, not Windows execution. No new system/package dependency was installed.

This does not change SYSTEM service/task identities; that identity can still read the operator file. #23 remains a release gate, as do target-host/reboot criteria. Do not claim that environment filtering or a LOCAL SERVICE probe secures an application still running as SYSTEM. #24 remains open pending integration and acceptance; native CI is now verified. PR #67 separately implements #30; its exact head `6908826` passed all eight executable CI jobs in [46700030886](https://github.com/shahoo-workspace/shahoo/actions/runs/46700030886), optional Manus skipped. PR #66 also passed all eight jobs. Both await owner merge/possible-Production-deployment decisions; #31's owner policy decision remains pending. No manual workflow, live DB/provider/Production operation or target-VPS change occurred.


### Live continuation verification before owner approval — 2026-12-02

Main remains `70d37ff4e15df76c7feeed9cf967732d1c7e1577`. Issues #24/#25/#30/#31 remain open. PR #66 (`0604501`) and #67 (`6908826`) are open against main with successful CI and both CodeQL analyses; PR #68 (`50c05bf`) remains stacked on #66's branch with successful native Windows and all other executable CI jobs. No merge or retarget was performed. Owner permission for possible automatic Production deployment of these new PRs and #31's guest policy decision have not been received. Earlier permission covered the seven previous PRs, not these three. A documentation-only follow-up records these results; application, scripts, templates and workflow code are unchanged from the verified #68 code head. Only documentation whitespace/link checks apply to that follow-up; automatic workflows are left unchanged and are not manually rerun.

Safe implementation remains on the existing backlog, including #23's limited Windows service/task identities and #28's controlled recovery procedure. These are not completed by #24's file ACLs or by passing CI. Keep all partially verified Issues open and preserve the separate Production/provider/target-host approval boundaries. No new Issue, deployment, live migration, credential operation, provider activation or owner-host operation occurred during this continuation.
