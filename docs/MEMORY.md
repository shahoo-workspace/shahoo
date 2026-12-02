# SHAHOO — Project Memory

Owner-authorized continuity ledger, established 2026-12-02. **Recorded checkpoint: 2026-12-02 (W-007; UTC check times in linked evidence).** Related governance: [Issue #47](https://github.com/shahoo-workspace/shahoo/issues/47). This is the one approved memory file; future work updates it in place.

## Current checkpoint

- **Baseline:** main `ba69d3b0cc2cc696ecedd92e9029adffc9923cce`, #76 merged; its main CI/CodeQL passed. #20/#21/#22 retain external acceptance gaps.
- **Owner request / actors:** O-OWNER requests continuation; A-ORIGIN-73 executes #82 under #32, branch `codex/issue32-database-invariants`.
- **Active work:** additive 0021 scalar order/payment constraints and safe atomic legacy preflight, matching schema, shared PGlite/disposable-PostgreSQL regressions, exact bootstrap ledger inventory and existing canonical/DB guidance. Candidate has 20 root migrations; verified main 19. No live migration, data repair or service/credential change.
- **Pending review:** #77 no checks; #79 eight CI successes but aggregate CodeQL queued; #81 two CodeQL analysis successes but aggregate queued/no executable CI listed. Heads/evidence are in W-007; do not bypass or manually rerun workflows. Unmerged source is not part of this main baseline.
- **Next:** full local verification passed (590 passed, zero failed/three explained skips; separate real PostgreSQL eight passed). Publish one coherent #82 PR, then require applicable exact-head checks. Preserve #13's 0019 upgrade target; provider/owner-host/Production acceptance is still external.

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

- **Later verified W-003 outcome:** #76 merged as `ba69d3b0cc2cc696ecedd92e9029adffc9923cce`; main CI 46888463755 and CodeQL 46888461779 passed. #22 remains open for external scheduling/delivery/refund acceptance; the earlier publication action is complete.

### `W-007` — database scalar invariants (#82 / #32)

- **Recorded:** 2026-12-02 UTC; requester O-OWNER; executor/routine decision maker A-ORIGIN-73 (exact model/mode unverified).
- **Start / decision:** continue safe backlog while #77 has no checks and #79/#81 aggregate CodeQL results remain queued. Do not bypass checks or repeat provider/hosted/credential tests. Main remains `ba69d3b0cc2cc696ecedd92e9029adffc9923cce`. Branch `codex/issue32-database-invariants`; duplicate searches found no matching scalar order/payment correction; created #82 before implementation, as #32 requires a child for a confirmed independent defect.
- **Executed preflight:** fresh private PGlite, all 19 root migrations through 0020; a negative order, zero-quantity negative-price order line and negative payment were accepted. Existing product price/cart quantity/inventory nonnegative CHECKs are present; do not report all constraints missing. No live data or service read/write.
- **Plan / boundary:** additive 0021 and matching Drizzle declarations, safe legacy preflight and atomic failure, direct-write/upgrade/rollback/privacy regressions on PGlite and disposable loopback PostgreSQL. Preserve zero/NULL and refund semantics; no cross-row accounting rule invented, historical migration edited, legacy data repaired or Production migration performed. Keep #13's existing 0016→0019 scope unchanged.
- **Prior pending source:** #77/#21 head `4500eb2`; #79/#78 head `841e24c` (590 local passes/eight CI jobs successful, queued aggregate CodeQL); #81/#80 head `116aa29` (585 local passes, two CodeQL analysis jobs successful but aggregate queued, executable CI not listed at publication). [Media verification/publication](https://github.com/shahoo-workspace/shahoo/issues/80#issuecomment-7355164750). These unmerged implementations are not part of this main baseline; preserve their independent memory/source changes when eventually integrating.
- **Progress:** additive migration/schema and test infrastructure implemented. Initial focused PGlite seven cases and final real PostgreSQL eight cases passed, including fail-fast independent-reader locking. Actual 20-file migration/idempotence/smoke/concurrency/backup-restore and role bootstrap passed; bootstrap now compares exact ledger names. Initial port guard, historical-count assertion and fixture type/lint failures were corrected without weakening checks. See the existing PostgreSQL guide for safe operator boundaries; full local runner and final static/docs checks passed.
- **Final verification:** EXECUTED — PASS: final `node scripts/run-tests.mjs` exited 0 — scripts 166 passed/two Windows-only skips; application 248 passed; migration-integration 176 passed/one independent-PostgreSQL-only skip (590 passed, zero failed, three skipped overall). The separate final real-PostgreSQL suite passed all eight cases, including that lock-contention case. Final `npm run typecheck` (including build), `npm run build`, post-build `tsc --noEmit`, lint (zero errors/11 existing warnings), JS/Bash syntax and whitespace checks passed. Thirteen changed Markdown links/local fragments, the exact freshly fetched 19-Issue index and unique master numbered headings passed a temporary local validator; external URL availability was not tested. Full eleven-file diff/scope reviewed; historical migrations unchanged. Scratch databases/dumps, both private PostgreSQL containers and temporary image/aliases were removed; a count-only check found no leftover scratch databases before removal.
- **Next:** publish the reviewed eleven-file batch once and require applicable completed exact-head checks before merge; keep #82 open until merged/accepted. No new workflow dispatch/rerun or live operation.

## Roadmap at this checkpoint

This sequence is an **agent-proposed implementation plan responding to owner priorities**, not authorization for protected operations. Decision maker `A-ORIGIN-73`; owner priority/order for the first step is explicit.

| Order | Work / actor | Evidence boundary / next step |
| --- | --- | --- |
| 1 | Owner request; A-ORIGIN-73 executes #13/#23 recheck and #47 memory/PR governance | Rechecks executed, neither complete; governance #74 merged and #47 accepted/closed |
| 2 | A-ORIGIN-73 completed safe #20/#22 source batches | #75/#76 merged; terminal/provider/Sandbox and delivery/refund acceptance remains external |
| 3 | A-ORIGIN-73 has #77/#79/#81 pending checks; actively corrects #82 under #32 | Complete scalar-bound regressions/operator guidance and final verification, publish once, respect exact-head gates; no simulated evidence closes external criteria |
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
