# SHAHOO — Project Memory

Owner-authorized continuity ledger, established 2026-12-02. **Recorded checkpoint: 2026-12-02 (W-008; UTC evidence in linked Issues/PRs).** Related governance: [Issue #47](https://github.com/shahoo-workspace/shahoo/issues/47). This is the one approved memory file; future work updates it in place.

## Current checkpoint

- **Baseline:** main f42a7ea3ea15feba30c460877217ccddb3bc636e, #79 merged; #78 repository acceptance verified/closed. Tested PR head/tree and configured checks passed; new main checks are independently pending.
- **Owner request / actors:** O-OWNER requests continuation; A-ORIGIN-73 performs W-008 on existing #81/#80 branch.
- **Active work:** five genuine integration conflicts resolved; auth/media source and both regression groups preserved. Combined local suite passed 592 tests (zero failed/two Windows-only skips), focused 27 passed; typecheck/build/lint and docs checks passed. One coherent push follows.
- **Pending:** original #81 checks passed, new integrated head must be checked; #83/#82 aggregate CodeQL queued at recheck; #77 no checks. No bypass or workflow dispatch/rerun.
- **Boundary / next:** no live credential/schema/provider/host operation. Existing originating-only grant permits reviewed merge-triggered automatic deployment; actual deployment outcome remains unverified. Complete combined local verification, push once, await exact-head checks and then accept only fully merged source-scoped work.

## Sources of truth and reading boundaries

| Source | Responsibility |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | Mandatory rules, safety and contributor workflow |
| [GitHub Issues](https://github.com/shahoo-workspace/shahoo/issues) | Live tasks, ownership, acceptance and closure; not duplicated here |
| [Project Master Report](PROJECT_MASTER_REPORT.md) | Consolidated engineering, checks, security/release evidence |
| [Project Handoff](../PROJECT_HANDOFF.md) | Compact starting map and immediate boundaries |
| This memory | Attributed owner requests, public decisions, roadmap and active workflow checkpoints with links |
| [DECISIONS.md](../DECISIONS.md) | Existing engineering decisions; link relevant entries instead of rewriting their history here |
| [Documentation map](README.md) | Focused technical/operational runbooks and historical archives |

Read AGENTS, handoff, this **current checkpoint/actors/relevant entries**, then the relevant master topic/Issue/source. Do not read all memory/archive/source files as a ritual. A dated entry is a snapshot, not a live Issue database. After a later merge, GitHub evidence is updated immediately and this ledger is refreshed in the next coherent source batch, avoiding endless status-only PRs.

## Actors and identity provenance

| Actor ID | Identity / role | Model/version | Reasoning setting | Source / limits |
| --- | --- | --- | --- | --- |
| `O-OWNER` | Project owner, the human requester in this conversation | Not applicable | Not applicable | Owner instructions; do not infer a real name from a Git author/login |
| `A-ORIGIN-73` | ChatGPT / Codex, originating assistant that prepared/merged PR #73 | Exact deployed model variant not independently verifiable | Not independently verifiable | Conversation/execution role is known. Owner described the agent as “چت جی پی تی سولانا ۶.۱، حالت مدیوم”; preserve this as **owner-reported/unverified**, not a self-verified identity. The authenticated GitHub account is a publication mechanism, not proof of who made a decision. |

Future agents add a stable actor row with evidence for their actual identity/model/mode; unknown fields stay unknown. Do not overwrite another actor's historical records or inherit a grant just because you are also called Codex.

## Decisions and owner instructions

All times below are **recorded-at** times unless evidence supplies the actual event time. The bootstrap imports only verified relevant context, not a reconstructed full conversation.

| ID / recorded date | Requester | Decision maker | Executor / status | Decision and evidence |
| --- | --- | --- | --- | --- |
| `D-001` · 2026-12-02 | O-OWNER | O-OWNER | A-ORIGIN-73 · merged via #74; #47 accepted | Establish this single memory file; log future owner/agent decisions, roadmaps, active work and progress with separate actor attribution. Explicit owner authorization is the exception to the no-new-report-file rule. #47 |
| `D-002` · 2026-12-02 | O-OWNER | O-OWNER | A-ORIGIN-73 · merged via #74; #47 accepted | PR titles must clearly describe changes, every new PR gets meaningful type/context labels, and publishing waits for a coherent meaningful batch (examples: several related Issues or related files), with normal verification. No filler diffs or unrelated mega-PRs. #47 |
| `D-003` · 2026-12-02 | O-OWNER | O-OWNER (conditional closure request); A-ORIGIN-73 (evidence assessment) | A-ORIGIN-73 · read-only verification executed | Check #13/#23 and close only if independently complete. Both remain open for the reasons and evidence in the checkpoint above; completion was not invented. |
| `D-004` · 2026-12-02 | O-OWNER | O-OWNER | A-ORIGIN-73 only · standing scoped grant | Reviewed Issue-backed PR merges and resulting automatic Production deployment are approved for **this originating assistant only**, without repeated requests. Not transferable to a replacement agent/conversation/operator. Live DB migrations/restores, secrets, provider activation, DNS and owner-VPS operations retain separate authorization boundaries. [Scope](../PROJECT_HANDOFF.md#originating-assistant-authorization--2026-12-02) |
| `D-005` · 2026-12-02 | O-OWNER | A-ORIGIN-73 (routine implementation choice) | A-ORIGIN-73 · selected | Reuse existing #47 after checking open/closed Issues and open PRs; no duplicate governance Issue. Use existing `bug` (bug-fix), `documentation`, `enhancement` and relevant context labels rather than create synonyms or bulk-retitle old PRs. |
| `D-006` · 2026-12-02 | O-OWNER | A-ORIGIN-73 (routine implementation choice) | A-ORIGIN-73 · selected | Keep memory about attributed continuity and reference Issues/master for live status/evidence; keep DECISIONS for its existing engineering decisions. Update at meaningful checkpoints and batch commits, not every keystroke/tool call. Public rationale only; never hidden reasoning or sensitive data. |
| `D-007` · 2026-12-02 | O-OWNER | O-OWNER | A-ORIGIN-73 · adopted | Reduce token/quota use: reuse recorded context, inspect only changed/relevant paths, group necessary checks, avoid duplicate scans/status polling and keep reports concise. Preserve required verification and safety gates. |

## Activity and progress ledger

### `W-001` — owner request, read-only recheck and governance implementation

- **Recorded:** 2026-12-02 12:03 UTC; requester/owner decision maker `O-OWNER`; executor and routine implementation decision maker `A-ORIGIN-73`.
- **Requested work:** check #13/#23, then introduce memory/read/update rules and better PR naming/labels/batching. User requested this before further backlog implementation.
- **Plan / work item:** #47 follow-up, branch `codex/issue47-attributed-project-memory`; several related documentation files form one meaningful batch. No application, dependency, migration, workflow or provider configuration edit is planned.
- **Executed:** refreshed main/open PRs/Issue bodies/comments and labels; duplicate memory search found none and related governance #47 already existed; reopened #47 for explicit follow-up acceptance. Read AGENTS/contributor/canonical references. Verified #69/#73 merges and current main CI. Used Neon/Postgres guidance only for read-only inspection; no tool installation, connection-string retrieval or schema operation.
- **Database scope/result:** project `billowing-queen-40432154`, branch `br-curly-dust-ba1kq0xb`, database `shahoo`; `SET TRANSACTION READ ONLY`, five-second local statement timeout, identity/ledger-only SELECTs, `transaction_read_only=on`, 15 names ending `0016`. No customer rows, secrets or provider dashboards read. #13/#23 evidence comments posted; neither closed.
- **Current progress:** eight related Markdown files implemented and full diff reviewed. EXECUTED — PASS: `git diff --check`; local validation of 104 Markdown links/fragments, entry-point references, actor/model provenance, attribution, PR-batch/label/check rules, numbered headings and Markdown-only scope/conflict markers. Main has no branch protection, required status contexts or branch rules at this checkpoint. Non-Markdown files are unchanged. Latest merged #73 is labelled `bug`, `verification`, `self-hosting`; this governance PR will use `documentation`, `verification`. Runtime tests/builds are NOT APPLICABLE to this documentation-only batch. Use the existing owner documentation-only CI exception without bypassing any required check; no manual workflow dispatch/rerun.
- **Next:** publish this reviewed batch in one scoped labeled PR and record the actual commit/PR/review/merge evidence in #47. After merge, verify acceptance before closing the follow-up in #47. #13/#23 stay open unless new complete evidence appears.

- **Later verified outcome for W-001:** #74 merged as `ef53bc9f164436fbefcdf9c22824d3ac2de9dbbc`; exact-head/main CodeQL passed and #47 accepted/closed. [Acceptance evidence](https://github.com/shahoo-workspace/shahoo/issues/47#issuecomment-7344860971). This completes the earlier pre-publication next action; #13/#23 remain open.

### `W-002` — continue safe customer payment recovery (#20)

- **Recorded:** 2026-12-02; requester O-OWNER; executor/routine implementation decision maker A-ORIGIN-73.
- **Request / plan:** continue backlog after #74; use existing open #20, no duplicate PR. Inspect ownership/callers/schema/expiry/provider adapter and existing mocks. Add authenticated owner recovery and stale-hold/attempt guards with regression evidence; keep unknown financial outcomes blocked.
- **Progress:** owner recovery UI/DTO, owned-order row lock, valid hold/amount guards, same-intent resume, one creation audit and conditional unknown-outcome persistence implemented. EXECUTED — PASS: 18 focused lifecycle tests; disposable PostgreSQL 16.16 four independent connections produced exactly one intent/audit and replay resumed it; existing checkout/capture/hold/OTP/backup-restore probes passed. First container socket probe failed; switched the temporary invocation to explicit TCP and passed. EXECUTED — PASS: `npm run test:project` — scripts 166 passed/2 Windows-only skipped; application 248 passed; migration-integration 165 passed (579 passed, 0 failed, 2 skipped overall). `npm run typecheck` (including pretypecheck build), final `tsc --noEmit`, `npm run lint` (0 errors/11 existing warnings), changed-file ESLint, final `npm run build`, script syntax and `git diff --check` passed. Documentation validation: 55 local links/fragments and master headings 1–16 passed. Exact-head CI/publication is pending; no claim that local mocks establish provider/Sandbox or hosted browser acceptance. No live service action.
- **External gap:** provider-confirmed terminal rejection/cancellation/expiry contract and actual Sandbox are not established. Do not invent terminal transitions or mark all #20 complete from mocks.
- **Next:** local full verification/review complete; publish one meaningfully titled/labeled multifile PR, wait for configured exact-head checks and merge under the existing originating-assistant grant. Keep #20 open for terminal/abandoned-attempt policy and provider evidence.

- **Later verified W-002 outcome:** #75 merged as `d253c08a95b15e8b9dca87e6176a47f603cf0a8d`; main CI 46882602899 and CodeQL 46882601677 passed. #20 remains open; its prior publication next action is complete and #22 is now active.

### `W-003` — reconciliation operations (#22)

- **Recorded:** 2026-12-02 UTC; requester O-OWNER; executor/routine decision maker A-ORIGIN-73.
- **Evidence / plan:** #75 main CI and CodeQL passed; #22 live criteria read, #21/#18 provider acceptance remains open. Existing order desk has no cross-order financial exception queue; existing maintenance and ops_diagnostics support bounded internal alerting without a new service.
- **Decision:** add a safe paginated search queue only for orders.read + orders.write; reuse ops_diagnostics for one new/one aged-attempt diagnostic, no raw provider errors/payloads. Thirty-minute age is an operational queue threshold, not proof of provider expiry or continuous reconciliation duration. No provider refund endpoint invented; real refund execution remains blocked.
- **Progress:** thirteen-file source/test/docs implementation and full diff review complete. EXECUTED — PASS: `npm run test:project` — scripts 166 passed/2 Windows-only skips, application 248 passed, migration-integration 169 passed (583 passed, zero failed, two skipped overall). All four new reconciliation cases passed; initial focused admin desk command passed eight tests before adding the final age/lease case. `npm run typecheck` (including build), full lint (zero errors/11 existing warnings), changed-file lint, final build, script syntax, `git diff --check` and 57 local Markdown links/fragments/master headings 1–16 passed. Disposable PostgreSQL 16.16 four-worker alert deduplication and existing concurrency/backup-restore probes passed; temporary DBs/container/dump/image alias cleaned. Actual CI/publication is pending, not claimed passed. Initial SQL alias typing error and request-context denial fixture failure were corrected without weakening guards. No live service action.
- **Next:** publish the reviewed batch, verify exact-head CI, and record merge/acceptance in #22/the PR. Keep #22 open for actual delivery/scheduling/provider-refund acceptance.

### `W-004` — callback work awaiting CI (#21 / PR #77)

- **Recorded:** 2026-12-02 UTC; requester O-OWNER; executor A-ORIGIN-73. #77 head 4500eb2 is published, not merged. Actual code/test/recovery evidence and incomplete local runner/native V8 limitation are recorded in [#21](https://github.com/shahoo-workspace/shahoo/issues/21#issuecomment-7353427670). No automatic CI/checks were created at recheck; cause unverified, Actions-permission read returned 403. No manual dispatch/rerun or empty push. Preserve #77 and its source history; callback/Sandbox acceptance remains open.

### `W-005` — versioned admin password policy (#32 / #78)

- **Recorded:** 2026-12-02 UTC; requester O-OWNER; executor/routine decision maker A-ORIGIN-73.
- **Evidence:** main generates admin s2 with N=16384,r=8,p=1 and shares that helper with OTP. Official OWASP raw source was read after rendered site returned 403; it lists N=32768,r=8,p=3 as a 32 MiB alternative. Existing #32 requires focused tracking after confirming a distinct defect; duplicate searches found no other matching Issue, so #78 was created before implementation.
- **Decision:** admin-only async versioned format and bounded parser; legacy verification supported, OTP policy unchanged. Compare both formats with comparable fixed KDF work and timing-safe digest comparison; do not trust stored cost parameters. Share policy with bootstrap/CLI; stdin option avoids argument/history exposure for operator use. No automatic hash rewrite, reset, forced rotation or live credential access. Gradual operator migration and pre-versioned-binary rollback limitation must be documented.
- **Progress:** shared policy/CLI/bootstrap/admin verification and bounded admission implemented. Focused unit/OTP 16 tests and bootstrap/authenticated-login 12 tests passed; typecheck/build/lint passed before final verification. Full prescribed project runner completed independently with a recorded exit 0. EXECUTED — PASS: node scripts/run-tests.mjs (the prescribed npm run test:project entrypoint), clean exit 0: scripts 166 PASS/2 Windows-only skips, application 253 PASS, migration-integration 171 PASS; total 590 PASS, zero FAIL, two SKIP. Focused policy/OTP 16 and bootstrap/login 12 tests passed separately (not added again to the full-suite count). npm run typecheck (including build), final tsc, full lint (0 errors/11 existing warnings), changed-file lint, npm run build, script syntax, git diff --check and 67 local Markdown links/fragments/master headings passed. No new dependency/schema or actual credential/configuration value change. No new dependencies/global/service settings. #77 remains independently blocked, not retargeted or modified. Keep #78 open until merge/repository acceptance; parent #32 remains open for its other topics.
- **Related review outcome:** #32's S3-adapter review criterion verified from closed #58/merged #59, closed #15/merged #64, unchanged current endpoint/path/signature/deadline guards and passing application contract tests. Parent checkbox updated with [evidence](https://github.com/shahoo-workspace/shahoo/issues/32#issuecomment-7353862973), without repeating hosted tests or claiming current live availability/provider-switch migration.
- **Next:** local implementation, review and full verification complete; publish one focused titled/labeled PR and record exact-head CI/review/merge status. Preserve actual failures/environment gaps and do not claim live hashes migrated.

### `W-006` — recorded-provider media reads (#80 / #32)

- **Recorded:** 2026-12-02 UTC; requester O-OWNER; executor/routine decision maker A-ORIGIN-73 (exact model/mode unverified).
- **Decision / scope:** continue safe backlog work while #77 has no checks and #79 has eight successful CI jobs but a queued aggregate CodeQL check. Do not bypass either gate. #32 requires a focused child for a confirmed independent defect; open/closed duplicate searches found no existing recorded-provider read correction. Created #80 before source implementation, on `codex/issue32-recorded-media-provider` from main `ba69d3b0cc2cc696ecedd92e9029adffc9923cce`.
- **Reproduction — EXECUTED — FAIL (expected):** actual registered media GET with synthetic same-name disk/S3 objects returned S3 bytes for a local: record when uploads selected S3; focused desk suite nine passed/one failed. No live storage/provider/credential operation. Preserve upload selection, Production local opt-in, deletion guards and exact ownership cleanup; never fall back on missing/error.
- **Verification:** EXECUTED — PASS: `node scripts/run-tests.mjs` exited 0 — scripts 166 passed/two Windows-only skips, application 249 passed, migration-integration 170 passed (585 passed, zero failed, two skipped overall). `npm run typecheck` (including pretypecheck Vite/Nitro build), `npm run lint` (zero errors/11 existing warnings), `node --check scripts/run-tests.mjs`, full patch/scope review and `git diff --check` passed. Changed Markdown links/local fragments, the freshly fetched 18-Issue index and unique master numbered headings passed a temporary local validator; external URL availability was not tested. No standalone application build beyond the successful pretypecheck build, no local real-PostgreSQL/Windows/hosted test or new service operation is claimed. Actual-route temporary media files were removed and environment/fetch restored.
- **Next:** local correction, full verification and ten-file review complete. Publish one coherent titled/labeled PR, verify exact-head checks and merge only after applicable gates complete. Physical migration and same-provider namespace changes remain operator work.
- **Other pending source:** callback #77 / #21 head `4500eb2` ([verification](https://github.com/shahoo-workspace/shahoo/issues/21#issuecomment-7353427670)); password policy #79 / #78 head `841e24c` ([590 local passes and CI boundary](https://github.com/shahoo-workspace/shahoo/issues/78#issuecomment-7353998662)). Neither implementation is in this branch's main baseline. #32 S3 adapter review is already checked with [existing acceptance evidence](https://github.com/shahoo-workspace/shahoo/issues/32#issuecomment-7353862973); do not repeat hosted tests.

### `W-008` — reviewed merges and coherent #81 integration

- **Recorded:** 2026-12-02 UTC; requester O-OWNER; executor/routine decision maker A-ORIGIN-73 (exact model/mode unverified); continue under existing originating-only merge/automatic-deployment grant, no permission re-request.
- **Verified outcome:** #79 all eight executable CI jobs, both CodeQL analyses and final aggregate passed on 841e24c. Reviewed full published/local patch and latest comments (none outstanding), non-comment env values unchanged; merged as f42a7ea3ea15feba30c460877217ccddb3bc636e and main tree equalled tested head. [#78 acceptance/closure](https://github.com/shahoo-workspace/shahoo/issues/78#issuecomment-7356406624); #32 password-review checkbox checked. Existing live credentials are unchanged and legacy risk remains operator-controlled.
- **Context:** #81 original 116aa29 also has eight executable CI successes and final CodeQL success. #83/#82 a3c7277 has eight CI successes but aggregate queued at recheck; [database source/local verification](https://github.com/shahoo-workspace/shahoo/issues/82#issuecomment-7355772373) retains W-007's unmerged implementation. #77 still has no checks; do not merge it on the basis of other PRs.
- **Necessary update:** merge current main into existing codex/issue32-recorded-media-provider; resolve five genuine handoff/index/memory/master/desk-test conflicts, preserve both test groups and histories, refresh exact live Issue index. No new branch/PR or invented source change. Run focused combined tests and final local verification, then one coherent push; prior checks cannot certify the new head.
- **Deployment boundary:** read-only Vercel project/Git context verified; legacy arefbrh/shahoo alias resolves in GitHub to the same repository ID 1465003705 as shahoo-workspace/shahoo. No service-setting change for the alias. Owner grant covers resulting automatic Production deployment; actual outcome not yet verified. No manual deployment, live migration/credential/provider/host operation or workflow rerun/dispatch.
- **Correction/check:** initial combined desk regression and typecheck exposed a missing hashSecret import in manual conflict resolution; restored the exact merged-main crypto import. Stopped the just-started full-runner group and do not claim that incomplete attempt passed; focused combined verification is rerun before a fresh final full suite. No guard/test removed. Read-only Vercel query for f42a7ea returned zero deployment records; this is not proof of deployment success/failure.
- **Verified integration:** EXECUTED — PASS: integrated `node scripts/run-tests.mjs` exited 0 — scripts 166 passed/two Windows-only skips, application 254 passed, migration-integration 172 passed (592 passed, zero failed, two skipped overall). All 27 focused auth/media/desk cases passed. Final typecheck (including Vite/Nitro build) and lint (zero errors/11 existing warnings) passed; whitespace, exact live Issue index, changed Markdown links/fragments and full patch/source-preservation checks passed. The incomplete first full-runner attempt is not included in these counts; its missing test import was corrected before the successful final run. No provider/credential/database/service operation or workflow rerun/dispatch.
- **Owner continuation:** O-OWNER requests sustained remediation/merges/acceptance closure without repeated chat reports; A-ORIGIN-73 prioritizes integrating existing reviewed work, keeps unsupported external criteria open and creates no placeholder work.
- **Next:** reviewed integration ready for one push; require completed exact-head checks before #81 merge/acceptance. Record later outcomes immediately in linked Issues and reconcile canonical docs in the next meaningful source batch.

## Roadmap at this checkpoint

This sequence is an **agent-proposed implementation plan responding to owner priorities**, not authorization for protected operations. Decision maker `A-ORIGIN-73`; owner priority/order for the first step is explicit.

| Order | Work / actor | Evidence boundary / next step |
| --- | --- | --- |
| 1 | Owner request; A-ORIGIN-73 executes #13/#23 recheck and #47 memory/PR governance | Rechecks executed, neither complete; governance #74 merged and #47 accepted/closed |
| 2 | A-ORIGIN-73 actively implements existing #20 | Customer order-page recovery, safe hold/active-attempt checks and deterministic mocks; never turn unknown provider outcomes into failure/success without evidence |
| 3 | #21 pending PR #77 CI; #22 local operations merged in #76; coordinate #18 | Contract/Sandbox/provider and operational acceptance remain explicit external gaps; simulations do not close them |
| 4 | A-ORIGIN-73 reviews #32 and implements focused #78 | Versioned admin KDF/legacy compatibility; no live credential migration, keep CI gates |
| Parallel external gates | Owner/authorized host operator: #16/#23/#26/#27/#28; authorized release operator: #13 | Real target host/reboot/recovery and approved recoverable Production upgrade, not CI substitutes |
| Remaining backlog | Refer to [live Issues](https://github.com/shahoo-workspace/shahoo/issues) / [compact index](../REMAINING_ISSUES.md) / master roadmap | #30/#31/#32/#35/#37 remain tracked; #31 policy choice remains unresolved; #36 excluded by owner; #29/#33 closed and not reopened |

## Required entry format and update cadence

For every subsequent owner request/public decision/roadmap/work item, record:

1. Stable entry ID, UTC recorded time and type (request / decision / active work / check / review / merge / handoff / correction).
2. Requester, decision maker and executor actor IDs separately; model/mode provenance or explicit unknown.
3. Short request/action/decision, brief public rationale and scope; planned/in-progress/executed/verified/merged/blocked/superseded status **as observed**.
4. Issue/branch/PR/source revision, relevant evidence and checks actually run (including failures/skips/environment limits); link detailed evidence instead of copying it.
5. Next action, responsible actor, blocker and any separate approval boundary. An agent-scoped approval must never become a grant to everyone.

Update locally at task start, scope/roadmap decisions, meaningful implementation/check outcomes, publication/review/merge/acceptance and pause/handoff. Commit with the coherent work batch; post later merge/check evidence immediately in GitHub and reconcile memory in the next meaningful source batch. Preserve older attribution, mark supersession/corrections explicitly and keep the current checkpoint concise. Never store credentials, connection strings, OTPs, customer data, credential hashes, private provider payloads, full raw logs, hidden reasoning or internal instructions. Do not infer completion from an old report, a migration file, CI alone or a model label supplied without verification.
