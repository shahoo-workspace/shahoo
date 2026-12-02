# SHAHOO — Project Memory

Owner-authorized continuity ledger, established 2026-12-02. **Recorded checkpoint: 2026-12-02 (W-005; UTC evidence in linked Issues/PRs).** Related governance: [Issue #47](https://github.com/shahoo-workspace/shahoo/issues/47). This is the one approved memory file; future work updates it in place.

## Current checkpoint

- **Baseline:** main `ba69d3b0cc2cc696ecedd92e9029adffc9923cce`; #76 merged/main checks passed. #77 (head 4500eb2) is OPEN for #21 with no automatic CI/checks recorded at recheck; do not merge/bypass it. See #21 evidence for the callback work/recovery.
- **Request / actors:** O-OWNER requests the next safe backlog step; A-ORIGIN-73 executes #32 review and narrowly tracked #78 on `codex/issue32-versioned-admin-password` from main, independent of #77.
- **Decision:** #32 requires confirmed independent defects to be separately tracked. Open/closed scrypt/password searches found only #32; #78 records the source-confirmed admin KDF gap. Use versioned async admin scrypt with an official 32 MiB OWASP alternative, keep OTP/legacy cost unchanged, support old hashes and plan operator-controlled migration. No automatic credential rewrite or live rotation.
- **Progress / next:** sixteen-file shared runtime/bootstrap/offline policy and source/test/docs review complete; clean full local suite passed 590 tests (two Windows-only skips), with no failures. Publish one coherent labeled PR for #78/#32 and require exact-head CI before merge; missing CI is not bypassed. Protected operations and originating-only grants remain unchanged.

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
