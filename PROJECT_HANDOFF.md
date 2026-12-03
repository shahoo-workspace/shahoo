# SHAHOO — Agent Handoff

**Last consolidated:** 2026-12-02\
**Repository:** `shahoo-workspace/shahoo`  
**Default / production branch:** `main`  
**Current master report:** [docs/PROJECT_MASTER_REPORT.md](docs/PROJECT_MASTER_REPORT.md)  
**Active work:** [GitHub Issues](https://github.com/shahoo-workspace/shahoo/issues) · [Release milestone](https://github.com/shahoo-workspace/shahoo/milestone/1)

## Start here

1. Read [AGENTS.md](AGENTS.md) for mandatory constraints and the issue/PR, quota and handoff rules.
2. Read this handoff for the project map, current boundaries and immediate next steps.
3. Read [Project Memory](docs/MEMORY.md) current checkpoint, actors, latest relevant decisions and roadmap; add your own actor row and active work at task start.
4. Read only the executive summary/current snapshot and the relevant topic section of [the Project Master Report](docs/PROJECT_MASTER_REPORT.md). Do **not** read the entire report or archived Batch history by default.
5. Check the live GitHub Issues and the specific PR/branch related to the task; Issues are the source of truth for ownership, status and acceptance criteria.
6. Inspect only the source files, routes, schema, tests and scripts relevant to that Issue. Expand the inspection only when code references or test evidence require it.
7. Work on a focused branch, update memory as work progresses and publish one meaningfully titled/labeled PR only when a coherent verified batch is ready; link every covered Issue. Do not push directly to `main`.

## Fast start for a replacement agent (ZIP or GitHub)

**Minimum context set:** `AGENTS.md` → `PROJECT_HANDOFF.md` → `docs/MEMORY.md` (current/actors/relevant entries) → relevant sections of `docs/PROJECT_MASTER_REPORT.md` → relevant GitHub Issue/PR → task-specific source/tests. Use `docs/README.md` only to locate a focused runbook. This is enough to establish the normal project context; a full repository read is not the expected starting point.

- **With GitHub access:** verify the current default branch and commit, fetch open Issues and relevant PRs, read the linked acceptance criteria, then inspect only the affected paths.
- **With a ZIP only:** read the compact context set above (the master report selectively), inspect the top-level tree and `package.json`, then trace only the task-specific routes/imports/schema/tests. Do not bulk-read `docs/archive`, old Batch reports, every component or every test. Live Issue/PR status cannot be confirmed from a ZIP and must be marked unverified until GitHub is available.
- **Before implementation:** summarize the branch/commit or ZIP snapshot, Issue and acceptance criteria, relevant architecture/files, locally available checks, blockers and unknowns in a few lines. Then proceed without asking the owner to repeat documented project context.
- **On agent replacement:** the current Issue, this handoff, Project Memory and the Project Master Report provide continuity with distinct roles. Update them in place when the task materially changes; do not create a new handoff/report for each agent switch.

## Current sources of truth

- GitHub Issues: active tasks, owners, evidence, acceptance criteria and closure state.
- `AGENTS.md`: non-negotiable engineering, security, collaboration and quota rules.
- This handoff: compact current start state and boundaries.
- `docs/MEMORY.md`: actor-attributed owner requests, public decisions, active workflow and roadmap checkpoints; update at meaningful steps, not as a second Issue database.
- `docs/PROJECT_MASTER_REPORT.md`: consolidated implementation and verification evidence.
- Focused runbooks: detailed operational procedures; `docs/README.md` is their index.

Historical sections below may describe the state at the date shown in their heading. Verify current PR/Issue/deployment/database state before acting; do not treat an older dated snapshot as live status.

## Bounded readiness checkpoint — 2026-12-03 (W-013)

A-ORIGIN-73 continues O-OWNER's existing #35 work from main c0bbfa3647c7aa86a2c68424b39e74944ff35217 on codex/issue35-bounded-readiness. #85 and merged-main CI/CodeQL passed; [postpublication evidence](https://github.com/shahoo-workspace/shahoo/issues/35#issuecomment-7371145235) supersedes its older pending snapshots. #31/#26 stay open for external criteria; native scheduled missing/stale/recovered heartbeat tests passed. [Fresh Preview proof](https://github.com/shahoo-workspace/shahoo/issues/35#issuecomment-7371067931) independently verified Staging target/readiness, not capacity/provider acceptance. Production READ ONLY ledger still ends0016; Staging ends0020;20 source migrations do not prove applied state.

Candidate fixes health-probe fan-out/raw diagnostics, preserving liveness/status/JSON/no-store. Six focused synthetic/registered-route regressions, final canonical application group and actual disposable PostgreSQL timeout/slot/recovery proof passed; preparatory full runner621 passed before the final timing edge fix, then final application262/focused6 passed (counts not summed). Final typecheck/build/lint passed; exact-head CI/publication results belong in memory W-013/#35. See [operational deadline/rollback and edge boundary](docs/SECURITY_HARDENING.md#readiness-resource-and-log-boundary--issue-35-2026-12-03). No pool/schema/provider/live settings change. Owner approvals persist; unavailable browser startup is a tool limitation, not missing permission. Publish once after full review; require exact-head checks before merge. Do not replay old credential scans/hosted tests or close externally blocked parents.

## Guest reservation policy checkpoint — 2026-12-03 (W-012)

A-ORIGIN-73 continues O-OWNER's existing #31 work on codex/issue31-guest-hold-policy from main aa96bb5e976b35024ff8794aa1a7f5b0480d07f6. #84 merged after all eight exact-head executable jobs/CodeQL passed; native Windows XML/Caddy loopback checks passed. [#35 source acceptance](https://github.com/shahoo-workspace/shahoo/issues/35#issuecomment-7370573461) and [#32 IIS source review](https://github.com/shahoo-workspace/shahoo/issues/32#issuecomment-7370573985) are recorded; external WAF/Staging/host/alert gaps keep both open. No manual deployment/live service operation; automatic deployment outcome unverified.

Candidate for existing #31/#26 prepares opt-in server guest login/1–1,440-minute holds without changing current guest-enabled/24-hour defaults or live settings. Bound same-buyer replays/customer holds/financial recovery are preserved; malformed explicit guest configuration fails closed for new orders. See [policy activation, rollback and evidence boundary](docs/SECURITY_HARDENING.md#opt-in-guest-reservation-policy--issue-31-2026-12-03). Same batch adds native Windows scheduled missing/stale/recovered heartbeat probes; isolated Linux PowerShell classifier/syntax checks passed, native execution pending CI. Owner activation and real external monitoring remain unverified; #31/#26 stay open. Do not repeat completed historical scans/hosted tests or infer live target from source. Full local runner passed 616 tests (zero failures/three explained skips), focused checkout 16 and actual PostgreSQL deep/backup-restore passed; typecheck/build/lint and targeted PowerShell checks passed. Verification/publication outcomes belong in #31/#26 and memory W-012; exact-head required checks must pass before merge.

## Proxy/IP source checkpoint — 2026-12-03 (W-011)

A-ORIGIN-73 continues O-OWNER's sustained-remediation request under existing #35/#32; no new Issue. #77 merged as f6640aa91d7cdcdf5a5a3c6b70fc4f3a88630eb3 after all eight exact-head jobs/final CodeQL passed; merged main tree matched 91f59f8. [#21 source acceptance](https://github.com/shahoo-workspace/shahoo/issues/21#issuecomment-7369974684) records verified HTTP/JSON/browser-separation/server-verification tests; keep #21 open for real Sandbox/method/payload/browser acceptance. #78/#80/#82 are accepted/closed; main has 20 root migration files, not proof of live schema. #13's 0019 target is unchanged.

Candidate codex/issue35-proxy-trust strictly canonicalizes server IP identity, preserves explicit proxy opt-in, corrects legacy IIS forwarding/scheme and discards untrusted Forwarded in both Caddy templates. See [the existing security guide](docs/SECURITY_HARDENING.md#proxy-trust-and-ip-identity--2026-12-03) for rollback/old-IP-bucket caveat, operator prerequisites, local-real tests and external limits. Fifteen IP/durable PGlite cases, three source config cases, actual loopback Caddy probes, both Caddy validations and real PostgreSQL deep/alias-budget harness passed; full integrated runner passed 611 tests (zero failed/three explained skips), typecheck/build/lint passed. Native XML/Windows driver result is pending CI; actual IIS/ARR, active WAF/DNS ownership and bounded hosted Staging proof remain unverified. API Preview DATABASE_URL is redacted despite owner authorization; no new approval request or secret/provider operation. Do not infer deployment/target readiness from source or old evidence.

## Callback integration preparation — 2026-12-02 (W-010)

A-ORIGIN-73 continues O-OWNER's sustained-remediation request on existing #77/#21 branch. #83 merged/accepted as 19371917d69dcddf96dd508d6b5af3756a4bf6e7 after all eight exact-head CI jobs/final CodeQL passed; main tree matched tested abc4099. [#82 accepted/closed](https://github.com/shahoo-workspace/shahoo/issues/82#issuecomment-7361191127), and #32 database review checked. Current main source inventory is 20 root files through 0021; no live schema claim or change to #13's 0019 target. Callback candidate already includes that parent, preserving all auth/media/database regressions/history. Combined local runner passed 605 tests (zero failures/three explained skips), focused 58 passed/one skip and typecheck/build/lint passed. Publish once after scoped full diff/merge-base review; no retarget, duplicate PR or artificial source push. #21 stays open for real Sandbox/method/payload/browser acceptance. No live provider/database/credential/host operation or manual deployment.

## Historical callback-return recovery checkpoint — 2026-12-02

Baseline main `ba69d3b0cc2cc696ecedd92e9029adffc9923cce` (#76 merged); final main CI 46888463755 and CodeQL 46888461779 passed. O-OWNER requests continuation; A-ORIGIN-73 executes existing #21 on `codex/issue21-safe-callback-return`. The official guide confirms documented form-encoded POST, not real Sandbox acceptance. Explicit HTML callbacks can receive a bound internal 303 after normal processing; API/default requests keep JSON. Invalid callbacks never redirect; redirect grants no session/receipt or success claim. See [contract/test boundary](docs/PAYPING_CONFIGURATION_CHECKLIST.md#callback-response-and-browser-return--issue-21-2026-12-02) and memory W-004.

The workspace disappeared after an interrupted wait. Published #75/#76 remain safe on GitHub; unpublished #21 source/tests were reconstructed from recorded changes in a fresh checkout. Previous 24 focused tests passed, but completion of the lost full-suite run is UNKNOWN, not passed. Restored verification covers 589 distinct passing cases (two Windows-only skips), with an explicitly retained native V8 crash in the unchanged CMS file and a successful 17-case isolated retry; no clean single full-runner exit is claimed. Typecheck/build/lint and links passed. Exact-head full CI/publication is recorded in #21/the PR and must pass before merge. Keep #21 open for merchant Sandbox/full browser-origin/HTTPS-proxy acceptance; #20 terminal/expiry and #22 external delivery/refund gaps remain. No live provider/DB/credential/host operation.

## Database integration preparation — 2026-12-02 (W-009)

A-ORIGIN-73 continues O-OWNER's sustained-remediation request on existing #83/#82 branch. #81 merged as 6ee6e454daddafe783d254e5647c4fafab9eaef9 after all eight exact-head CI jobs and final CodeQL success; main tree matched tested 2e4e14c. [#80 accepted/closed](https://github.com/shahoo-workspace/shahoo/issues/80#issuecomment-7360916582), and #32 storage review checked. This local database candidate already contains that parent source, preserving auth/media regressions and independent memory history; no second source integration is needed. Publish once after combined local verification and full diff/merge-base review confirms only scoped database changes. Main has 19 root migrations; candidate 20 through 0021. No live migration or service operation. Prior #83 a3c7277 checks passed but cannot certify the new combined head; combined local runner passed 599 tests (zero failures/three explained skips), focused 34 passed/one skip, current-source real PostgreSQL harness/bootstrap and typecheck/build/lint passed. Publication/exact-head results belong in #82/the PR; earlier checks cannot certify the new head.

## Historical pre-integration database checkpoint — 2026-12-02

A-ORIGIN-73 continues O-OWNER's backlog request on `codex/issue32-database-invariants` for [#82](https://github.com/shahoo-workspace/shahoo/issues/82) under #32. Starting main `ba69d3b` still has 19 root migrations; the candidate has 20 through additive 0021. Existing product/cart/inventory CHECKs were verified; missing order-line and order/payment scalar bounds were reproduced and corrected without changing runtime flows. Safe generic legacy preflight and NOWAIT table locks fail atomically without repair/row disclosure. See [operator rollout/rollback and executed disposable PostgreSQL evidence](docs/POSTGRESQL_VERIFICATION.md#orderpayment-scalar-bounds--issue-82-2026-12-02), memory W-007 and #82 for final checks. Source inventory is not live schema evidence; #13's 0019 upgrade target remains unchanged. Final local runner: 590 passed, zero failed/three skips (two Windows-only, one real-PostgreSQL contention case separately passed). Eight real PostgreSQL cases, role/backup-restore harnesses, typecheck/build/lint and docs checks passed. Publication/exact-head checks remain pending; actual outcomes go in #82/the PR immediately and the next meaningful canonical update.

#77 head `4500eb2` has no checks; #79 head `841e24c` has eight successful CI jobs and successful CodeQL workflow analyses but a queued aggregate; #81 head `116aa29` has successful CodeQL workflow analyses, a queued aggregate and no executable CI run listed at this checkpoint. Keep pending PRs unmerged without completed applicable checks; do not dispatch/rerun or bypass checks. [Media source/publication evidence](https://github.com/shahoo-workspace/shahoo/issues/80#issuecomment-7355164750) and [password evidence](https://github.com/shahoo-workspace/shahoo/issues/78#issuecomment-7353998662) preserve completed work; their source is not in this main baseline. Integrate their independent memory/docs changes carefully after eventual merges, rather than replaying hosted/provider tests. No live database/storage/provider/credential/host operation; #36 excluded, #29/#33 closed.

## Integration checkpoint — 2026-12-02 (W-008)

Originating executor A-ORIGIN-73 continues O-OWNER's request. PR #79 merged as `f42a7ea3ea15feba30c460877217ccddb3bc636e`; its exact-head eight CI jobs, both analyses and aggregate CodeQL passed, merged main tree matched tested `841e24c`. [#78 accepted/closed](https://github.com/shahoo-workspace/shahoo/issues/78#issuecomment-7356406624); #32 password review checked, existing legacy credentials remain unchanged and require operator-controlled migration. No live credential/database operation.

PR #81 / #80 is being integrated with this main on its existing branch, preserving both auth and media regression tests plus independent documentation/memory history. Its prior `116aa29` checks all passed; they do not prove this new integrated head. Five genuine merge conflicts were resolved; integrated local runner passed 592 tests (zero failed/two Windows-only skips), 27 focused cases and typecheck/build/lint passed. One coherent update/push and new exact-head checks are required. #83 / #82 remains open; its eight CI jobs passed but aggregate CodeQL was queued at recheck. #77 has no checks and remains unmerged. Do not replay completed hosted/provider/credential tests or bypass checks. #13's 0019 target is unchanged; #36 excluded, #29/#33 closed.

Vercel project shahoo remains linked through legacy alias arefbrh/shahoo; GitHub resolves that alias and shahoo-workspace/shahoo to repository ID 1465003705. Existing originating-only owner grant covers reviewed merges and resulting automatic deployment; actual deployment outcome is not inferred. No service/configuration change is needed merely for the alias. See memory W-008 and the linked Issues for actual later checks/acceptance; older topic snapshots below are historical.

## Recorded-provider media checkpoint — 2026-12-02

Main baseline `ba69d3b0cc2cc696ecedd92e9029adffc9923cce` (#76 merged; its CI/CodeQL passed). A-ORIGIN-73 continues O-OWNER's backlog request on `codex/issue32-recorded-media-provider` for [#80](https://github.com/shahoo-workspace/shahoo/issues/80), a source-confirmed #32 follow-up. Live media reads use their recorded local/S3 provider; new upload selection, Production local opt-in and exact retirement ownership remain intact. Missing/error responses never cross stores. See [controlled operator copy/cutover/rollback and namespace limits](docs/MEDIA_STORAGE.md#controlled-provider-switch-and-rollback--issue-80-2026-12-02) and memory W-006. No real migration, provider/configuration/credential change or live storage verification. Full local runner exited 0: 585 passed, zero failures/two Windows-only skips; typecheck/build/lint and focused documentation checks passed. Publication/exact-head CI remain pending; actual outcomes belong in #80/the PR and the next meaningful source batch.

Historical pre-integration check (superseded by the checkpoint above): open #77/#21 head `4500eb2` has no checks at this checkpoint. Open #79/#78 head `841e24c` has eight successful CI jobs and both CodeQL workflow analyses successful, but the aggregate CodeQL check remains queued after a processing timeout; analysis API access returns 403. Neither is merge-ready. Do not rerun/dispatch workflows or bypass pending security checks. Their detailed local evidence is in the linked Issues; those unmerged implementations are not part of this main baseline. Keep externally blocked parent Issues open; #36 remains excluded and #29/#33 closed.


## Admin password policy checkpoint — 2026-12-02

A-ORIGIN-73 executes O-OWNER's next-step request from main `ba69d3b0cc2cc696ecedd92e9029adffc9923cce` on `codex/issue32-versioned-admin-password`. Existing #32 requires focused tracking of confirmed independent defects; duplicate searches found no match beyond #32, so #78 tracks the admin KDF policy fix. It adds a shared bounded/versioned async scrypt admin policy using existing node:crypto, legacy verification, per-process KDF admission and private stdin generation. OTP/session hashing and stored credentials remain unchanged. See [migration/rollback boundary](docs/SECURITY_HARDENING.md#versioned-admin-passwords--issue-78).

PR #77 for #21 remains independently open at 4500eb2 with no CI/checks recorded at recheck; do not retarget/bypass/merge it without exact-head verification. Auth work is based on main, not stacked on #77. Focused unit/OTP and bootstrap/login checks passed; the full prescribed runner exited 0 with 590 passed/zero failed/two Windows-only skips. Typecheck/build/lint and focused documentation checks passed; exact-head CI/publication remains pending. Final results/publication go in memory/master and #78/the PR. No live credential access/rotation, database migration, provider/host operation or deployment performed. Existing legacy hashes remain a protected operator migration task; older binaries cannot read s3. #32's other topics remain open; #36 excluded and #29/#33 closed.

## Reconciliation queue checkpoint — 2026-12-02

Starting main `d253c08a95b15e8b9dca87e6176a47f603cf0a8d` (#75 merged); final main CI 46882602899 and CodeQL 46882601677 passed. A-ORIGIN-73 executes O-OWNER's continuation request on `codex/issue22-reconciliation-queue` for existing #22. It adds a safe paginated search queue to the existing order desk (orders.read + orders.write), deduplicated bounded internal diagnostics in existing maintenance and stock-shortfall/idempotent local-settlement regression evidence. No schema, provider refund API, external alert service or Vercel schedule is introduced. See [operator procedure](docs/PAYPING_CONFIGURATION_CHECKLIST.md#reconciliation-operations--issue-22-2026-12-02) and memory W-003.

Keep #20/#21/#22 open for remaining contract/Sandbox, terminal/expiry, hosted browser, real alert delivery/scheduling and provider-refund acceptance. Queue age is attempt age, not proof of provider expiry or time continuously unresolved; internal diagnostics/ledger entries do not prove external delivery/refund. No live provider/database/credential/owner-host action. Full local suite passed 583 tests (zero failures/two Windows-only skips); typecheck/build/lint and focused documentation checks passed. Exact-head CI/publication/merge status is recorded in the linked Issue/PR as completed; preserve quota discipline and the originating-only authorization boundary.

## Customer payment recovery — 2026-12-02

Verified starting main `ef53bc9f164436fbefcdf9c22824d3ac2de9dbbc`; #74 merged, PR/main CodeQL passed and #47 accepted/closed. Originating executor A-ORIGIN-73 continues the owner's request on `codex/issue20-safe-payment-retry` for existing #20; no new Issue. This batch adds an authenticated owner order-page start/resume action, locks the order before claiming an attempt, checks hold/amount server-side, persists one creation audit and retains unknown outcomes for reconciliation. Never redirect a verified/settlement attempt or replace an ambiguous one. See [recovery boundaries/evidence](docs/PAYPING_CONFIGURATION_CHECKLIST.md#customer-payment-recovery--issue-20-2026-12-02) and [memory W-002](docs/MEMORY.md#w-002--continue-safe-customer-payment-recovery-20).

Eighteen focused lifecycle tests and real disposable PostgreSQL 16.16 four-connection creation/resume checks passed. Full local suite passed 579 tests (0 failures, 2 Windows-only skips); typecheck, lint (0 errors/11 existing warnings), build and focused documentation checks passed. Exact-head CI/publication/merge results are recorded in the linked PR/Issue as they complete. Keep #20 open: definitive provider terminal classification and safe abandoned-attempt expiry/reconciliation remain unresolved; mocks cannot establish Sandbox or browser/payment acceptance. No provider activation, live DB operation, credential change or owner-host operation. #13/#23 operational gaps, #36 exclusion and #29/#33 closed state remain unchanged. Preserve quota discipline: reuse recorded context, read only changed/relevant files, group necessary checks and keep summaries concise.

## Owner memory/workflow update — 2026-12-02

The owner requested [Project Memory](docs/MEMORY.md), attributed decisions/workflow/roadmaps and better PR titles, labels and meaningful batch publication. Related governance [#47](https://github.com/shahoo-workspace/shahoo/issues/47) is reused for this follow-up; no duplicate Issue. Every new agent must read the memory checkpoint/actor register, record their own verifiable identity/model/mode (unknown when unavailable), and update requests/decisions/work at meaningful checkpoints. Use existing type labels (`bug`, `documentation`, `enhancement`) and relevant context labels. Group related Issues or meaningfully related file changes; do not create trivial/status-only PRs, pad diffs, mix unrelated work or bypass required checks. See AGENTS/CONTRIBUTING for complete rules.

Verified baseline: main `3dcd64667ba90dd54fbb419696cb9d83970aa411`; #73 is merged and final main CI/CodeQL passed. At the owner's request, #13 was checked through read-only Neon ledger metadata: Production records only 0002–0016 (15 entries), not 0017–0019; backup/approved upgrade/post-upgrade acceptance remains unverified. #23 has five repository/CI criteria verified but owner-host/reboot acceptance remains missing. Both stay open; no Production migration or owner-host action was performed. The memory contains evidence and the next work sequence (#20 after this governance batch), with the originating-assistant-only grant explicitly nontransferable.

## Originating-assistant authorization — 2026-12-02

The owner explicitly approved reviewed Issue-backed PR merges and their resulting automatic Production deployments **only for the originating Codex assistant in the conversation that prepared PR #73**. That assistant must not repeatedly request the same merge/deployment approval. This is not a transferable grant to a replacement agent, another conversation or another operator; they must establish their own authorization. Required checks/review and Issue acceptance remain mandatory. This grant does not broaden authorization for live database migrations/restores, secrets, provider activation, DNS, owner-VPS or other separately protected operations.

At this merge checkpoint [PR #73](https://github.com/shahoo-workspace/shahoo/pull/73) code head `93913be8dd2bdac1d576f1957116a073fcc9842a` passed all eight executable [CI jobs](https://github.com/shahoo-workspace/shahoo/actions/runs/46869965180) and both [CodeQL analyses](https://github.com/shahoo-workspace/shahoo/actions/runs/46869957958). Native Windows independently confirmed twelve controls, A→B app/proxy binding changes, invalid-config rejection preserving B, explicit rollback after unhealthy readiness and original store binding/readiness isolation. The final authorization/evidence edit changes Markdown only; all non-Markdown files match that tested head. It uses the owner's existing documentation-only CI exception after verifying no configured required branch checks/rules. Merge commits must use a normal message so main's automatic checks run. Verify subsequent merge/main/deployment state in #27/PR #73; keep #27 open for owner-VPS criteria. No live database/provider/credential/owner-host operation or manual deployment was performed.

## Windows release bindings checkpoint — 2026-12-02

*Historical publication/review record; #73 is merged and the verified current baseline is recorded above.*

Current verified main is `297fe9a143e405260ce12e0bebb439b35a216a00`: the owner approved [#72](https://github.com/shahoo-workspace/shahoo/pull/72) and its possible automatic Production deployment; it is merged and its complete tree equals tested `3962e1d`. [Main CI](https://github.com/shahoo-workspace/shahoo/actions/runs/46826733365) passed eight executable jobs (optional Manus skipped); [main CodeQL](https://github.com/shahoo-workspace/shahoo/actions/runs/46826731546) passed. #28's first five repository/CI criteria are verified; its owner-VPS criterion remains open in #16. No project deployment since the merge window was returned by the final Vercel query; no manual deployment or live database/credential/provider/owner-host operation occurred.

[Issue #27](https://github.com/shahoo-workspace/shahoo/issues/27), branch `codex/issue27-service-release-bindings` from that main: existing-service installation left the application's previous `AppParameters` and proxy executable binding unchanged. The candidate stops the service before changing settings, rewrites and reads back all three NSSM release fields with literal quoted arguments, and preserves virtual identities/registry ACLs. The initial seven local synthetic boundary checks passed; the existing native harness includes spaced-path A/B releases, invalid-proxy rejection and explicit rollback after unhealthy fixture readiness. Initial native CI failed on `2a4f7cb`: a shared default display name caused NSSM to canonicalize subsequent commands to the original disposable service. The follow-up gives custom service names unique default labels, rejects ambiguous desired/current names before NSSM, sets labels through exact-key SCM and adds original-service binding/readiness checks. Twelve controls passed locally and in native Windows; on `cdb93db` the real spaced-path A→B app/proxy upgrade passed, but the negative fixture failed because a bare supposed-invalid line was accepted as a Caddy site address. The follow-up retains loopback/admin-off/automatic-HTTPS-off and injects an unknown global option. Matching official Caddy 2.11.9 locally accepted the valid config and rejected that exact invalid option; no local server was started. Final exact-head native evidence remains pending in #27/the same PR. This fixture is not a full application/schema or owner-VPS upgrade. The [release procedure](docs/WINDOWS_SERVER_DEPLOYMENT.md#versioned-upgrades-and-rollback-on-a-rehearsal-host) still requires task-action checks, paired backups, compatibility decisions and authorized target-host acceptance.

#26's explicit 3,650-day trigger and four-minute/IgnoreNew/missed-start policy already exist; current native CI verifies registered settings and successful heartbeat, not actual reboot/missed-run/timeout/overlap recovery on the owner host. Keep #26/#27/#16 open. There are 16 open Issues; #36 excluded and #29/#33 closed. Approval for #72 does not authorize a new Production deployment, live migration/restore, credentials or owner-host operations.

## Safe Windows database restore — 2026-12-02

*Historical local-publication checkpoint; superseded by the verified merge/native-CI evidence above and in #28.*

[Issue #28](https://github.com/shahoo-workspace/shahoo/issues/28), branch `codex/issue28-safe-restore`, starts at main `f27d9f79b913c4f63a2aa1ab90244227cd25de35`. Both #71/#69 are merged; that main passed all eight executable [CI jobs](https://github.com/shahoo-workspace/shahoo/actions/runs/46820896136) and [CodeQL](https://github.com/shahoo-workspace/shahoo/actions/runs/46820895016). #70 is closed; #23 remains open for owner-host acceptance. There are 16 open Issues and no duplicate restore PR at branch creation.

The Windows restore candidate uses explicit destination matching, a protected independent dump, scratch restore/validation and transactional rename while retaining the original database. Ambiguous cutover fails closed; no automatic deletion/rollback of a possibly committed target. See the [controlled recovery procedure](docs/BACKUP_RESTORE_RUNBOOK.md#windows-controlled-database-recovery-issue-28). Local-real isolated PostgreSQL passed eleven scenarios plus independent snapshot recovery; Windows lifecycle is simulated locally and exact-head native CI remains pending. Keep #28 open for merge/native evidence and #16's owner-VPS rehearsal. Linux destructive restore is unchanged. Current approval does not authorize live restore, migration, credentials, owner-host operations or a new Production deployment. #36 remains excluded and #29/#33 closed.

## Authorized integration — 2026-12-02

The owner approved merging [#71](https://github.com/shahoo-workspace/shahoo/pull/71), then [#69](https://github.com/shahoo-workspace/shahoo/pull/69), including their possible automatic Production deployments. #71 merged as `222125ea0035760c59d536f5730e6c22d39a914f`; its tree equals tested `20825ea`. #70 is closed after repository acceptance verification. Cross-spawn 7.1.2 and both native Windows regressions are retained in this integration alongside #69's actual virtual/S4U identity, ACL and recovery checks. Private Dependabot-alert state remains unverified (403).

The shared test-host header retains the clean-runner/account guards, eight monitor-evidence controls and both command-argument regressions. Documentation conflicts preserved both topic histories; original numbered master sections 1–16 remain intact. Combined local checks and exact-head CI evidence are recorded in #23/PR #69; code integration commits must not inherit the earlier documentation-only CI-skip marker. The fresh [Issue index](REMAINING_ISSUES.md) contains 16 open Issues. #23 remains open for owner-host/reboot and other operational acceptance. The 15% monitor alarm remains a release constraint; a correctly reported low-disk CI condition is not healthy-host approval.

This authorization does not cover live database migration/role conversion, provider activation, secrets, DNS or owner-VPS operations. No such operation or manual deployment was performed. Verify live merge/main CI/deployment state from GitHub/Vercel before the next task. Safe implementation remains for #28; #30 external acceptance, #31 policy choice and target-host work remain unresolved. #36 is excluded; #29/#33 remain closed.

## Current review checkpoint — 2026-12-02

*Historical snapshot before the new owner approval; superseded by the authorized integration above.*

At that pre-approval checkpoint, main was `c6ca7cc`; no new merge/deployment had been performed. [PR #69](https://github.com/shahoo-workspace/shahoo/pull/69), branch `codex/issue23-windows-least-privilege`, passed all eight executable [CI jobs](https://github.com/shahoo-workspace/shahoo/actions/runs/46815421132) and both [CodeQL analyses](https://github.com/shahoo-workspace/shahoo/actions/runs/46815414445) on code head `39e92e7`. Native Windows verified virtual service/S4U identities, scoped writes and denied unrelated-secret/code/registry/backup access, scheduled jobs and DB/media recovery. The runner correctly raised the unchanged low-disk alarm; this is not healthy-host or owner-VPS/reboot acceptance. #23 remains open. See the [Windows identity guide](docs/WINDOWS_SERVER_DEPLOYMENT.md#dedicated-identities-and-acl-preparation-issue-23), including the original provisioning administrator's DPAPI registration-store requirement.

[PR #71](https://github.com/shahoo-workspace/shahoo/pull/71), head `20825ea`, fixes development-only cross-spawn in [#70](https://github.com/shahoo-workspace/shahoo/issues/70); all eight CI jobs and both CodeQL analyses passed, including both actual Windows command-argument regressions. Full/production-only npm audits are zero on that branch. Main and PR #69 still retain the old dependency until #71 is integrated; do not describe them as dependency-remediated. There are 17 [open Issues](REMAINING_ISSUES.md). Keep #70 open until merge/acceptance; private Dependabot-alert state is unverified (403).

The final #69 checkpoint changes Markdown only; code/config/test trees equal the verified `39e92e7` snapshot. Its documentation commit deliberately skips redundant CI under the owner's Markdown-only quota instruction; no required main branch rules were configured at verification. Review both PR diffs and preserve both documentation/test-host additions when integrating. The earlier automatic-Production authorization covered #66/#67/#68; no new Production effect is inferred for #69/#71. #30 external acceptance, #31 policy choice, #28 safe restore implementation and target-host work remain unresolved. #36 is excluded; #29/#33 stay closed.
## Development-tool security follow-up — 2026-12-02

*Historical publication snapshot; #71 is now merged and #70 closed as recorded above.*

[Issue #70](https://github.com/shahoo-workspace/shahoo/issues/70), branch `codex/issue70-cross-spawn-security`, starts from main `c6ca7cc`. Official advisory GHSA-ghv9-86vm-4v8m affects locked development-only `cross-spawn` 7.0.6 through ESLint. The lock-only update selects compatible fixed 7.1.2 with verified npm integrity; direct dependencies and all other lock entries are unchanged. Both full and production-only audits now report zero findings locally. Full local suite passed 568 tests, with two Windows-only regressions deferred to native CI; typecheck, lint (0 errors/11 existing warnings) and build passed. Keep #70 open until its PR is merged and acceptance verified; private Dependabot-alert state is inaccessible to this integration (403). There are 17 live open Issues. Separate [PR #69](https://github.com/shahoo-workspace/shahoo/pull/69) still owns #23's native identity verification; do not infer host acceptance or merge approval for either change.

## Current integration — 2026-12-02

The owner explicitly approved PRs #66/#67/#68 and their possible automatic Production deployments. #66 merged as `703363b`; #68 was retargeted only afterwards, its full diff verified, then merged as `0d00a09`. Both merge trees match their CI-verified heads. #25 and #24 are closed after their repository acceptance criteria were verified; SYSTEM identity isolation remains open in #23. The fresh [Issue index](REMAINING_ISSUES.md) contains 16 open Issues, including excluded #36.

PR #67's OTP source is preserved while integrating the merged role/Windows baseline. Its master-report conflict was resolved by retaining both topic sections, using a line-based resolver with content/heading checks. Only canonical documentation is adjusted beyond the previously verified source. #30 remains open for billing/template/actual alert acceptance; #31's guest-policy choice is still pending. No live bootstrap/migration, provider activation, credential or owner-VPS operation is authorized by the merge approval. Automatic deployment status must be checked independently; do not infer it from a Git merge.

## Merge checkpoint — 2026-12-01

PRs #56, #57, #59, #60, #62, #63 and #64 are merged. Verified application baseline: main `3efefa00bd523822020f280983b45260702b1c08`. Issues #14, #15, #58 and #61 are closed with acceptance evidence. The [live index](REMAINING_ISSUES.md) contains 18 open Issues, including owner-excluded #36. #26 and #27 remain open for target-host criteria.

Post-merge focused checks passed 11 checkout, 10 media and two worker tests. Final main CI passed all eight executable jobs; the optional Manus harness was skipped. No workflow was manually dispatched or rerun. No Vercel deployment record for the integrated main SHA was returned by the query. No Production migration or manual Production deployment was performed. Continue #25's runtime/migration-role separation, followed by #30 and #31.

## Active database-role checkpoint — 2026-12-01

Branch `codex/issue25-db-role-separation` starts at main `70d37ff`. #25 separates a NOLOGIN database/schema owner from runtime DML, adds an operator-only Compose migration profile and aligns Linux/Windows restore. Local-real disposable PostgreSQL fresh/legacy/restore and denied-DDL checks passed; 562 project tests, typecheck/build, lint and focused safety checks passed. See [the master checkpoint](docs/PROJECT_MASTER_REPORT.md#runtimemigration-role-separation--2026-12-01) for exact evidence and full-suite status. PR #66 initial Windows/PostgreSQL CI passed; its maintenance-network failure was corrected and reproduced successfully with local Compose. Final code head `0604501` passed CI and both CodeQL analyses. Owner merge/deployment approval, integration and acceptance remain pending. Do not apply the role conversion to any live database without separate approval. Continue #30/#31 after this focused PR; #23/#24/#28 remain distinct.

## Native Windows configuration checkpoint — 2026-12-01

#24 branch `codex/issue24-windows-env-separation` depends on PR #66 head `0604501`. It adds Windows-only runtime/operator templates, protected administrator-file reads, explicit task configuration and absolute media-path checks. All 562 local project tests, 11 focused tests and typecheck/build/lint passed; details are in [the master checkpoint](docs/PROJECT_MASTER_REPORT.md#native-windows-environment-separation--2026-12-01); native ACL/service assertions passed on code head `50c05bf` in CI [46703766341](https://github.com/shahoo-workspace/shahoo/actions/runs/46703766341), independently rechecked on 2026-12-02. SYSTEM identities remain #23's unresolved release gate. Do not apply any of these scripts to the owner host without the separate host authorization/rehearsal.

PRs #66 (#25) and #67 (#30, head `6908826`) passed all eight executable CI jobs. Both remain open pending owner merge/deployment decisions; #30's billing/template/monitoring acceptance and #31's duration/login policy are still pending. Preserve all three focused branches' handoff/master additions. Retarget this stacked branch only after #66 merges and the full diff/merge base are rechecked.

## Latest hosted verification — 2026-12-01

#14 produced exactly one synthetic unpaid order, then application cancellation released its inventory hold. The shipping fixture was deactivated. See [release verification](docs/RELEASE_VERIFICATION.md).

#15's hosted upload/read/retire, private-object denial and anonymous/unprivileged upload rejection passed on deployment `dpl_7gfCqhdcZ8V4cMCSgucUghdzDUFt`, application source `7770aaf`. The owner approved an independent Staging read/write credential after the previous key returned InvalidAccessKeyId. It is installed only in the existing branch-specific Preview variables and expires **2027-03-01 00:00 UTC**. Both synthetic accounts are disabled and their sessions revoked. See the [media guide](docs/MEDIA_STORAGE.md) for credential scope, cleanup and cache behavior. #14 and #15 are closed after merge and acceptance verification.

Continue existing-Issue remediation, applicable tests and canonical evidence. The explicit AGENTS.md priority clarification is merged in PR #63.

## Owner priority — 2026-12-01

Continue resolving existing Issues, running applicable available tests and updating canonical evidence. New Issues are supporting records for distinct verified findings after duplicate checks. They do not replace implementation or acceptance verification. Preserve the external and Production approval boundaries. This clarification extends the governance tracked in [#47](https://github.com/shahoo-workspace/shahoo/issues/47).

## Current state

- PR #45 (database-driven Oil Guide taxonomy/discovery) and PR #46 (guided 41-oil recommender) are merged to main. The current main snapshot must still be verified before assuming their code is deployed or their data integration is active.
- PR #12 merged on 2026-11-29; its verification task #17 is closed.
- Governance/agent-continuity policy update is tracked by [Issue #47](https://github.com/shahoo-workspace/shahoo/issues/47).
- The root migration inventory ends at [`0020`](migrations/0020_oil_product_links.sql), which adds the explicit product-to-oil mapping. The [master report](docs/PROJECT_MASTER_REPORT.md) records environment verification separately.
- PayPing and SMS.ir are implemented as adapters but not verified against real merchant accounts or Sandbox. Keep Live disabled.
- Native Windows and Docker self-hosting code is present. A real owner VPS restore/reboot/production rehearsal is still outstanding.
- The owner authorized the seven reviewed merges and their possible automatic Production deployments. Production schema, target-host and provider activation gates remain tracked in #13, #16 and #18.

## OTP remediation checkpoint — 2026-12-01

Branch `codex/issue30-otp-abuse-controls` (main `70d37ff`) implements #30's six-digit policy, atomic shared send-attempt ceilings, redacted budget audit signals and public request-acknowledgement parity. Focused OTP, typecheck/build/lint, real PostgreSQL multi-connection/restore and loopback Chromium sign-in checks passed; all 567 project tests passed; publication status is in [the master checkpoint](docs/PROJECT_MASTER_REPORT.md#otp-abuse-controls-checkpoint--2026-12-01). Owner pricing/capacity decisions, actual alert delivery and provider/template verification remain external. SMS stays disabled. #25 passed all eight executable CI jobs and awaits the owner merge/deployment decision in [PR #66](https://github.com/shahoo-workspace/shahoo/pull/66); preserve both branches' documentation when integrating. Local #31 probes confirmed simultaneous IP/cart rotation and two guests exhausting two units until fixture expiry; the owner decision on guest duration/login/remaining-stock protection is pending. Do not treat this reproduced limitation as fixed.

## Newly tracked work

- [#35](https://github.com/shahoo-workspace/shahoo/issues/35): DDoS/WAF/bot protection and bounded Staging verification.
- [#36](https://github.com/shahoo-workspace/shahoo/issues/36): repository license, SBOM/third-party notices and asset-rights review.
- [#37](https://github.com/shahoo-workspace/shahoo/issues/37): connect the Oil Encyclopedia v3.2 only to the oil recommendation engine; no public encyclopedia or broad site integration.

All agents must extend the existing Project Master Report and focused runbooks; do not create new report/status/handoff files unless the owner explicitly approves.

## Safety boundaries

Never use Production data/credentials in tests, migrations, restore drills or local builds. Use synthetic fixtures and disposable PostgreSQL. Do not modify Production environment settings, deploy, enable live providers, rotate secrets, rewrite public Git history or delete production data without a separate explicit owner authorization.

The previous Batch reports and point-in-time handoffs are retained under [docs/archive](docs/archive/README.md). They are historical evidence, not competing instructions. For current status, this file, the master report and GitHub Issues supersede any older status banner.

 
## Current active integration work — 2026-11-27

- Security/legal documentation and the no-new-report-file policy were merged in PR #38. Issues #35 (DDoS/WAF/bot), #36 (licensing/third-party rights) and #37 (oil recommendation integration) are open.
- PR #42 was merged into `main` as squash commit `b51be73505b4e43c1e61b0a877d153d3de483b61`; CI passed. Issue #37 was reopened because the Neon data import, dedicated login reader, and staging verification remain incomplete. The scope remains limited to the existing oil guide; no public encyclopedia section is being added.
- The importer now qualifies cross-view dependencies, inserts active JSON tables in topological foreign-key order (and refuses dependency cycles), and requires exact target host/database allowlists in addition to the non-production branch confirmation. These safeguards are covered by the PR test suite; full Neon import is still pending.
- Neon integration branch: `oil-encyclopedia-v32-integration` (`br-raspy-river-b9kyn1t1`). Migration #0020 exists there and the mapping table is empty. `pg_trgm` and the NOLOGIN group role `shahoo_oil_encyclopedia_reader` are provisioned there; the `oil_encyclopedia` schema and full v3.2 bank import have not run. The dedicated LOGIN reader is not created.
- No Vercel `OIL_ENCYCLOPEDIA_DATABASE_URL` or enable flag was added, and no deployment for the merge commit was found. Keep the integration disabled until import, grants, a read-only login, explicit product mappings and data signoff are complete.
- Continue updating [docs/PROJECT_MASTER_REPORT.md](docs/PROJECT_MASTER_REPORT.md) and the relevant GitHub Issues. Do not create new report/status/handoff files.
## Oil Guide taxonomy and discovery implementation — 2026-11-27

- PR #45 (`feat/oil-guide-taxonomy-discovery`) was subsequently merged to main. The dated notes in this section describe the implementation and original review context; verify current code/deployment state before acting.
- New nested routes cover area, category, concern, search and canonical oil profile. Data is fetched server-side through validated TanStack Start server functions; the browser never connects to Neon.
- The v3.2 importer now creates `guide_areas`, `guide_categories`, `guide_concerns` and `oil_guide_mappings` inside the isolated `oil_encyclopedia` schema. It derives three areas and five categories from the actual `Applications.category` values and creates hidden/pending links from `Problem_Oil_Map` rows.
- The actual v3.2 category values are `ساقه مو`, `ریشه مو و پوست سر`, `پوست`, `سنتی و موضعی` and `ماساژ`. Roots/scalp remain combined because that is how the source classifies them. No unsupported hair-ends/feet categories or inferred oil/product mappings are created.
- Only `public_guide_*` views are granted to the separate read-only role. A guide mapping must be manually approved/published and must join to the existing signed-off `public_problem_oils` and `public_oil_profiles` views before it can appear to customers.
- Current v3.2 import and Vercel reader configuration are still absent. Therefore the new pages intentionally show a disabled/unavailable/empty state; they do not fabricate categories, oil counts or approved content. No Neon import, Vercel secret, Production migration or feature activation is part of PR #45.
- Latest Vercel Staging deployment for PR #45: `dpl_BBvx9Qsi7p4HCi1gsfBLctpQX1Y7` is READY at commit `9b31e20af170158324ad1cedb7ced19a06cba118`: https://shahoo-1hhyw2nyh-shahoo.vercel.app/oil-guide. The deployment has no encyclopedia DB connection; its disabled-source state is expected.
- PR #44 was merged as `97fc3db151394beb50cc92f8043b96f232cd2336`; its guarded Windows importer helper remains unexecuted because the owner currently has only an iPhone and no network-capable Windows/VPS environment.


## Owner's clarified Oil Guide product/design brief — 2026-11-27

- The current PR #45 design is a preserved technical baseline, **not the owner's desired final customer experience**. Keep it in GitHub; the next agent should redesign the customer journey rather than discard the taxonomy/data work.
- The primary outcome is a guided, Persian RTL questionnaire that returns **three unique, ranked oil recommendations** (best match, second, third) with a transparent 0–100 compatibility score and reasons.
- The candidate pool is the full **41 canonical oils** in Encyclopedia v3.2, independent of whether an oil has a storefront SKU, explicit product mapping, active product, or inventory. Store availability affects only the purchase CTA/status, never candidate eligibility or rank.
- Keep recommendation eligibility, customer-content publication approval, canonical oil identity, and commerce availability as separate concepts. Never bypass source publication/safety gates. The 41 source profiles and 793 problem-oil mappings are not customer-approved in the current snapshot; review/approval remains a real dependency.
- Use source-backed areas/categories/concerns and progressively ask relevant customer questions. Do not invent concerns, unsupported subcategories, benefits, safety statements or protocols. Roots/scalp are one source category in v3.2.
- The score is a compatibility score, not a clinically proven efficacy percentage or probability. Safety exclusions are hard gates; missing data is not a positive match. Return exactly three only when at least three eligible oils exist; never fabricate or pad results.
- Full product/design, data, API, UX and acceptance criteria are in [Oil Guide Product & Design Handoff](docs/OIL_GUIDE_PRODUCT_AND_DESIGN_HANDOFF.md). This owner-requested focused handoff is an explicit exception to the general no-new-handoff-file rule in AGENTS.md.


## Oil Guide guided recommender follow-up — 2026-11-27

- Follow-up branch: `feat/oil-guide-guided-recommendations`, created from the earlier PR #45 head `bc726036d3e185d02113dc10dc4e8c91ba2ed80f`. PR #45 and PR #46 were subsequently merged; this paragraph records the original branch lineage.
- The primary `/oil-guide` flow is now a Persian RTL, mobile-first staged questionnaire with three ranked compatibility results when at least three eligible oils exist. The taxonomy browser is secondary.
- Candidate data starts from every canonical encyclopedia oil, not storefront products. A separate pending-by-default review controls a narrow name/attribute snapshot that reviewers must transcribe and approve; it is never auto-filled. Recommendation eligibility, safety decision and limited customer-display approval are distinct fields/gates. Each scored relationship still requires human mapping approval, an approved questionnaire concern and source `public_problem_oils` final signoff. Full profile publication remains separate.
- Storefront mapping/availability is looked up only after ranking and cannot affect candidate eligibility, score or rank.
- New focused tests cover the 41-oil pool with only three mapped shop products, unlisted recommendations, safety, missing data, deduplication and deterministic scoring. CI run #280 on the latest code/documentation head passed: 147 project tests, quality/build, PostgreSQL integration/migrations, migration inventory, security, Windows native build/recovery, Docker/Compose and payment/SMS mocks. The optional Manus private platform harness was skipped.
- The v3.2 import and all recommendation/concern/mapping approvals remain outstanding. The customer questionnaire must remain closed and show the insufficient-approved-data readiness notice until at least three candidates are legitimately recommendation-eligible, safety-cleared and display-approved. No Neon import, Vercel configuration, Staging activation, merge or Production action was performed.
- Detailed implementation and review-gate notes are in [Oil Guide Product & Design Handoff](docs/OIL_GUIDE_PRODUCT_AND_DESIGN_HANDOFF.md) and section 14 of [Project Master Report](docs/PROJECT_MASTER_REPORT.md).


## Agent governance update — 2026-11-28

- Material technical problems and substantial tasks must be tracked in GitHub Issues before implementation (after duplicate search), with evidence, scope, acceptance criteria, risks and verification expectations. Update the Issue with the resolving PR/commit and executed checks; close only after merge and acceptance verification.
- Agents must prefer local/sandbox work, batch coherent changes and avoid unnecessary deployments, repeated pushes, redundant PRs and manual workflow runs. Hosted Preview is reserved for checks that genuinely require hosted runtime. Required gates must never be bypassed to save quota.
- New agents must use the fast-start path above and targeted file inspection, not full-repository reading. These rules are defined in [AGENTS.md](AGENTS.md) and tracked in [Issue #47](https://github.com/shahoo-workspace/shahoo/issues/47).
