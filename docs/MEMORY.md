# SHAHOO — Project Memory

Owner-authorized continuity ledger, established 2026-12-02. **Recorded checkpoint: 2026-12-02 12:03 UTC.** Related governance: [Issue #47](https://github.com/shahoo-workspace/shahoo/issues/47). This is the one approved memory file; future work updates it in place.

## Current checkpoint

- **Baseline independently verified:** main `3dcd64667ba90dd54fbb419696cb9d83970aa411`, merged [PR #73](https://github.com/shahoo-workspace/shahoo/pull/73); [eight executable CI jobs](https://github.com/shahoo-workspace/shahoo/actions/runs/46872500143) and [CodeQL](https://github.com/shahoo-workspace/shahoo/actions/runs/46872499162) passed. Optional Manus skipped. No open PR existed at the start of this checkpoint.
- **Current owner request:** before continuing payment work, recheck #13/#23 and close only if complete; establish attributed memory and require better PR titles/labels and meaningful review-ready batches.
- **Active executor:** `A-ORIGIN-73`; branch `codex/issue47-attributed-project-memory`; governance follow-up reuses/reopens #47 after duplicate checks, rather than creating a duplicate Issue. Work is documentation/governance only; source publication/merge state must be verified via #47 and its linked PR.
- **#13 outcome:** remains open. Neon read-only metadata query at 2026-12-02 11:53 UTC on verified `shahoo-production` / `production` / database `shahoo` returned 15 ledger entries (`0002`–`0016`), none for `0017`–`0019`. Recoverable Production backup/approved upgrade/post-upgrade CMS/order evidence is not established. This is ledger evidence, not a proof of every physical schema object. Source inventory through `0020` and Staging/CI results do not prove Production upgrade and do not change #13's `0019` target. [Evidence](https://github.com/shahoo-workspace/shahoo/issues/13#issuecomment-7344568126).
- **#23 outcome:** remains open. Five repository/native-CI criteria checked; real owner-host installation/reboot/access acceptance remains unverified. #69 and later #72/#73 preserve virtual/S4U accounts, ACLs and isolated access. [Evidence](https://github.com/shahoo-workspace/shahoo/issues/23#issuecomment-7344568589). Do not close from CI alone.
- **Next action:** finish this multi-file governance batch and validate policy consistency, links and full diff; publish one clearly titled/labeled PR, verify merge/acceptance and record its live result in #47. Then resume #20's customer order-payment recovery with deterministic mocks, preserving unknown financial outcomes. No payment code changed in this checkpoint.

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
| `D-001` · 2026-12-02 | O-OWNER | O-OWNER | A-ORIGIN-73 · implemented locally; publication pending | Establish this single memory file; log future owner/agent decisions, roadmaps, active work and progress with separate actor attribution. Explicit owner authorization is the exception to the no-new-report-file rule. #47 |
| `D-002` · 2026-12-02 | O-OWNER | O-OWNER | A-ORIGIN-73 · implemented locally; publication pending | PR titles must clearly describe changes, every new PR gets meaningful type/context labels, and publishing waits for a coherent meaningful batch (examples: several related Issues or related files), with normal verification. No filler diffs or unrelated mega-PRs. #47 |
| `D-003` · 2026-12-02 | O-OWNER | O-OWNER (conditional closure request); A-ORIGIN-73 (evidence assessment) | A-ORIGIN-73 · read-only verification executed | Check #13/#23 and close only if independently complete. Both remain open for the reasons and evidence in the checkpoint above; completion was not invented. |
| `D-004` · 2026-12-02 | O-OWNER | O-OWNER | A-ORIGIN-73 only · standing scoped grant | Reviewed Issue-backed PR merges and resulting automatic Production deployment are approved for **this originating assistant only**, without repeated requests. Not transferable to a replacement agent/conversation/operator. Live DB migrations/restores, secrets, provider activation, DNS and owner-VPS operations retain separate authorization boundaries. [Scope](../PROJECT_HANDOFF.md#originating-assistant-authorization--2026-12-02) |
| `D-005` · 2026-12-02 | O-OWNER | A-ORIGIN-73 (routine implementation choice) | A-ORIGIN-73 · selected | Reuse existing #47 after checking open/closed Issues and open PRs; no duplicate governance Issue. Use existing `bug` (bug-fix), `documentation`, `enhancement` and relevant context labels rather than create synonyms or bulk-retitle old PRs. |
| `D-006` · 2026-12-02 | O-OWNER | A-ORIGIN-73 (routine implementation choice) | A-ORIGIN-73 · selected | Keep memory about attributed continuity and reference Issues/master for live status/evidence; keep DECISIONS for its existing engineering decisions. Update at meaningful checkpoints and batch commits, not every keystroke/tool call. Public rationale only; never hidden reasoning or sensitive data. |

## Activity and progress ledger

### `W-001` — owner request, read-only recheck and governance implementation

- **Recorded:** 2026-12-02 12:03 UTC; requester/owner decision maker `O-OWNER`; executor and routine implementation decision maker `A-ORIGIN-73`.
- **Requested work:** check #13/#23, then introduce memory/read/update rules and better PR naming/labels/batching. User requested this before further backlog implementation.
- **Plan / work item:** #47 follow-up, branch `codex/issue47-attributed-project-memory`; several related documentation files form one meaningful batch. No application, dependency, migration, workflow or provider configuration edit is planned.
- **Executed:** refreshed main/open PRs/Issue bodies/comments and labels; duplicate memory search found none and related governance #47 already existed; reopened #47 for explicit follow-up acceptance. Read AGENTS/contributor/canonical references. Verified #69/#73 merges and current main CI. Used Neon/Postgres guidance only for read-only inspection; no tool installation, connection-string retrieval or schema operation.
- **Database scope/result:** project `billowing-queen-40432154`, branch `br-curly-dust-ba1kq0xb`, database `shahoo`; `SET TRANSACTION READ ONLY`, five-second local statement timeout, identity/ledger-only SELECTs, `transaction_read_only=on`, 15 names ending `0016`. No customer rows, secrets or provider dashboards read. #13/#23 evidence comments posted; neither closed.
- **Current progress:** eight related Markdown files implemented and full diff reviewed. EXECUTED — PASS: `git diff --check`; local validation of 104 Markdown links/fragments, entry-point references, actor/model provenance, attribution, PR-batch/label/check rules, numbered headings and Markdown-only scope/conflict markers. Main has no branch protection, required status contexts or branch rules at this checkpoint. Non-Markdown files are unchanged. Latest merged #73 is labelled `bug`, `verification`, `self-hosting`; this governance PR will use `documentation`, `verification`. Runtime tests/builds are NOT APPLICABLE to this documentation-only batch. Use the existing owner documentation-only CI exception without bypassing any required check; no manual workflow dispatch/rerun.
- **Next:** publish this reviewed batch in one scoped labeled PR and record the actual commit/PR/review/merge evidence in #47. After merge, verify acceptance before closing the follow-up in #47. #13/#23 stay open unless new complete evidence appears.

## Roadmap at this checkpoint

This sequence is an **agent-proposed implementation plan responding to owner priorities**, not authorization for protected operations. Decision maker `A-ORIGIN-73`; owner priority/order for the first step is explicit.

| Order | Work / actor | Evidence boundary / next step |
| --- | --- | --- |
| 1 | Owner request; A-ORIGIN-73 executes #13/#23 recheck and #47 memory/PR governance | Rechecks executed, neither complete; finish and verify this documentation batch |
| 2 | A-ORIGIN-73 resumes existing #20 | Customer order-page recovery, safe hold/active-attempt checks and deterministic mocks; never turn unknown provider outcomes into failure/success without evidence |
| 3 | Relevant executor handles #21/#22 with #18 | Contract/Sandbox/provider and operational acceptance remain explicit external gaps; simulations do not close them |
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
