# AGENTS.md — SHAHOO contributor and agent rules

These rules apply to human contributors and AI coding agents (Claude, Codex, Grok and similar).

## 1. Mandatory reading

1. [Project Master Report](docs/PROJECT_MASTER_REPORT.md) — executive/current snapshot and relevant topic only; consolidated project history, verification and release evidence.
2. [Project Handoff](PROJECT_HANDOFF.md) — fast-start instructions and current repository boundaries.
3. [Project Memory](docs/MEMORY.md) — current checkpoint, attributed owner/agent decisions, active workflow and roadmap; read the current checkpoint and relevant entries.
4. [GitHub Issues](https://github.com/shahoo-workspace/shahoo/issues) — source of truth for active tasks, ownership, discussion and acceptance criteria.
5. [Documentation map](docs/README.md) — current technical runbooks and retained historical archive.

Do not use archived Batch reports as current status instructions. They exist only for phase-specific historical context.

## 2. Product and architecture

SHAHOO is a Persian-first (RTL) store for natural and organic products. The stack includes React 19, TypeScript, TanStack Start, Vite, Nitro, Drizzle, PostgreSQL, PGlite for local/test use, Tailwind, Zod and Zustand. Money is stored as integer IRR. Preserve the existing architecture and official SHAHOO visual identity.

## 3. Non-negotiable safety rules

- Never commit real secrets, tokens, passwords, database URLs, OAuth credentials, OTP codes, customer data or private payment/provider payloads.
- Never use Production or customer data in tests, builds, migrations, restore drills or scripts. Use synthetic data and disposable databases.
- Do not connect/enable live PayPing, SMS.ir, shipping or other providers without explicit owner approval for that task.
- Do not deploy, modify Production, run Production migrations, rotate provider credentials or rewrite public Git history without separate explicit authorization.
- Never weaken or delete tests merely to obtain a green CI result.
- Do not delete customer, order, payment, inventory or media data.
- Preserve fail-closed provider gates, server-side authorization, server pricing, transaction boundaries and idempotency.
- Preserve Persian copy, RTL, approved brand assets and existing storefront/admin behavior. No unrelated redesign or rewrite.
- Keep changes within the requested Issue/PR scope. Do not begin additional unrelated work.

## 4. Engineering rules

- Production requires a valid `DATABASE_URL`; a failed configured PostgreSQL connection must not fall back to PGlite.
- `npm run build` must not run migrations. Production migrations require the explicit protected migration procedure.
- Inventory, coupon, payment, refund, order and ledger writes must remain transactional and idempotent. Use row locks or conditional updates for competing writers.
- Do not trust client prices, inventory counts, permissions, callback data or account IDs.
- Do not log or return raw technical exceptions to customers. Keep logs useful but redact credentials and personal data.
- Migrations are additive and ordered under `migrations/`. Review the optional `migrations/auth/` separately; it is outside the shop migration glob.
- Do not delete a file because it appears old or duplicated. Search imports, route registrations, scripts, tests, workflows, runtime reads and compatibility fallbacks first. If historical, archive it rather than erasing unique evidence.

## 5. Commands and verification

Use the repository's current scripts:
```sh
npm ci
npm run typecheck
npm run lint
npm run test:project
npm run build
```

Use only local or disposable databases for tests. Distinguish actual PostgreSQL from PGlite. A single-connection PGlite test does not prove PostgreSQL concurrency. A CI Windows runner is not an owner VPS rehearsal. Provider mocks are not live Sandbox verification.

Every check must be labelled accurately:
- `EXECUTED — PASS`
- `EXECUTED — FAIL`
- `NOT EXECUTED — ENVIRONMENT LIMITATION`
- `NOT APPLICABLE`
- `STATIC REVIEW ONLY`

Never claim a test passed unless it ran on the identified source snapshot. Do not combine counts from different Batch snapshots.

### Local verification cadence — owner directive, 2026-12-03

- Run focused affected-path regression tests for each implementation, plus proportionate type/lint/build and documentation checks. Do not run the entire local project suite after every task or PR.
- Run one full local suite after five merged PRs or five accepted/closed Issues since the last full-local checkpoint (whichever occurs first), and before final release. Record the baseline, both counters, pending full-check checkpoint and exact results in existing Project Memory. An earlier full-local run needs a specific broad integration risk or actual integration failure recorded with evidence; do not invoke it reflexively.
- Required configured exact-head CI/security checks remain mandatory before merge. Automatic CI full-suite executions do not reset this independent local cadence; never bypass/weaken checks, change workflow triggers or manually dispatch/rerun merely to save quota.
- Keep progress scoped to a frozen workstream/acceptance denominator. Do not compare a payment-package percentage with an overall-Issue percentage, use test counts as product progress, or count unrelated hardening as completed payment acceptance. Follow the active release priority in memory; do not switch to unrelated minor fixes while its critical criteria remain actionable.

## 6. GitHub workflow and handoff

- Read the relevant open Issue first; check for duplicates and dependencies.
- Create a feature branch from the latest `main`; do not commit directly to `main`.
- Prepare one focused, review-ready PR per coherent batch, with scope, risk, all linked Issues, checks actually executed and checks deferred. Use the title/label/batching policy below; do not open a PR for every tiny edit.
- Update the relevant Issue with source paths, evidence and remaining limitations. Close it only after acceptance criteria are met.
- Update [docs/PROJECT_MASTER_REPORT.md](docs/PROJECT_MASTER_REPORT.md) when a meaningful implementation, test, release or security fact changes. Do not create another Batch status/handoff document for each iteration.
- Keep `PROJECT_HANDOFF.md` short and current. Technical details belong in focused runbooks; historical Batch files belong in `docs/archive/`.


## 7. Reporting and documentation discipline

- **Do not create new report files, batch reports, status snapshots, handoff documents, audit summaries or duplicate issue registers.** Extend existing files in place. The owner explicitly authorized the single exception [docs/MEMORY.md](docs/MEMORY.md) on 2026-12-02; this is an attributed continuity ledger, not permission to create more memory/report files.
- The canonical current engineering/security/release record is `docs/PROJECT_MASTER_REPORT.md`; the canonical task tracker is GitHub Issues. `docs/MEMORY.md` records attributed requests/decisions/workflow checkpoints and links those sources; it must not become a second Issue database or replace evidence in the master report. `DECISIONS.md` retains existing engineering decisions.
- Update `REMAINING_ISSUES.md` only as a compact index of GitHub Issues, never as a second issue database.
- Update `PROJECT_HANDOFF.md` only when the next agent's starting state or safety boundary changes; keep it concise.
- Update the relevant existing focused runbook (for example `docs/SECURITY_HARDENING.md` or `docs/RELEASE_CHECKLIST.md`) when operational instructions change.
- Before adding any documentation file, search the existing docs and archives. A new file is allowed only when the owner explicitly asks for it or an existing document cannot reasonably hold the material; obtain owner approval first.
- Prefer append/extend and targeted correction over parallel versions. Preserve historical evidence and do not overwrite it with an unverified current claim.
- Every agent must record what changed, the exact branch/PR or commit, checks actually executed, deferred checks and remaining risks in the existing master report and linked Issue. Never create a separate report to do so.


## 8. Issue-first execution, quota discipline and agent continuity

### 8.1 Issue lifecycle is mandatory for material work

- During backlog remediation, prioritize resolving existing Issues, executing all applicable available checks, and maintaining the canonical evidence and handoff. Creating tracking records is supporting work and does not complete remediation.
- Use an existing matching Issue first. Register a new Issue only for a distinct, evidence-backed problem after searching open and closed Issues for duplicates. Recording a new finding must not replace continuing authorized fixes and tests on the existing backlog.
- Before ending a checkpoint, state which acceptance criteria are verified, which safe local work remains, and which work is blocked by a specific external dependency or approval boundary. Keep partially satisfied Issues open. Do not equate a new Issue, proposed fix, simulation or open PR with completed acceptance.


- Before changing code for a material bug, security/privacy/reliability/performance problem, architectural concern, technical debt item, operational blocker or substantial feature, search open and recently closed Issues for duplicates. If no suitable Issue exists, create one **before implementation**.
- A material Issue must state the observed problem/context, evidence or reproduction path, impact, in-scope and out-of-scope work, acceptance criteria, dependencies/risks and the verification expected. Link related source files, PRs and other Issues where useful.
- Keep the durable technical explanation in the relevant existing source documentation/runbook and, where needed, in a focused code comment explaining a non-obvious invariant. The Issue is the canonical work tracker; code/docs preserve the technical knowledge. Do not create a parallel report or duplicate issue register.
- If a material problem is discovered but cannot be fixed in the current task, create or update its Issue, record the evidence and limitation, and leave it open. Do not silently leave a significant finding only in chat or an agent summary.
- When a fix is ready, update the same Issue with the resolving PR/commit, exact checks executed, acceptance-criteria results and any residual risk. Close the Issue **only after** the change is merged and the acceptance criteria have been verified. A proposed fix, local pass or open PR alone is not grounds to close it.
- Trivial copy/formatting changes or tiny corrections directly required by an already-tracked Issue may be included in that Issue/PR without creating another Issue. Check for duplicates before opening any new Issue.

### 8.2 Quota-aware and low-noise execution

- Prefer work in the agent's own local/sandbox environment: inspect only relevant files, reproduce the issue locally, run focused tests, typecheck/lint/build as proportionate, and use disposable local databases/fixtures where possible.
- Avoid unnecessary remote operations: no deployment merely to see whether a change worked, no repeated or speculative Vercel deployments, no unnecessary manual GitHub Actions runs, no duplicate PRs/branches, no repeated push cycles, and no noisy comments or status commits.
- Batch coherent code, tests and documentation changes into a reviewable checkpoint. Push when the work is ready for meaningful review rather than after every small edit. A PR should represent one coherent workstream and link every covered Issue; several related Issues may share a verified batch. Do not mix unrelated work merely to reach a numerical target.
- Use Vercel Preview or another hosted deployment only when hosted runtime, routing, environment integration or browser behavior cannot be adequately verified locally. Do not create a deployment for documentation-only changes or simple static checks unless the repository platform automatically requires one and the owner-approved workflow cannot be avoided.
- Prefer targeted local tests first, then one appropriate CI run at the PR checkpoint. Do not manually rerun a workflow that is already running or has adequate evidence. Do not weaken, skip, spoof or bypass required tests/status checks to save quota.
- Never change workflow triggers, deployment settings, branch protections or provider configuration merely to reduce usage without a separately scoped Issue and owner approval. Quota savings never justify weakening release/security gates.
- Do not perform live payment/SMS/shipping operations, Production database work, Production deployment or secret changes as a quota-saving shortcut or test method. Existing safety and explicit-approval boundaries remain in force.
- Report remote actions actually performed and why they were necessary; clearly label checks that could not be run in the available environment.

### 8.3 Fast onboarding and context continuity

- A replacement agent must not read the whole repository as an onboarding ritual. Use this progressive path and stop when enough context is established:
  1. Read this file (AGENTS.md) for rules.
  2. Read PROJECT_HANDOFF.md for the compact project map, current boundaries and next action.
  3. Read docs/MEMORY.md current checkpoint, actor identities, latest relevant decisions and roadmap; add your own actor identity and active task before implementation.
  4. Read only the executive summary/current snapshot and the relevant topic section of docs/PROJECT_MASTER_REPORT.md; do not read the entire report by default.
  5. Use docs/README.md as an index only when a focused runbook is needed.
  6. Read the specific active GitHub Issue, linked PR and only the relevant source files, tests, schemas and scripts needed for that task.
- Never bulk-read docs/archive, old Batch reports, every route, every source file or every test unless the task explicitly requires a repository-wide audit. Use search, import/route tracing and targeted inspection to expand scope only when evidence requires it.
- For a ZIP-only handoff, begin with AGENTS.md, PROJECT_HANDOFF.md, docs/MEMORY.md, docs/PROJECT_MASTER_REPORT.md (relevant sections only), docs/README.md and package.json. Then inspect a concise file tree and task-specific paths. Do not unzip-and-read every file. If GitHub is unavailable, record that Issues/PR state could not be verified rather than inventing it.
- Before coding, provide a short startup snapshot: supplied branch/commit, task Issue and acceptance criteria, relevant architecture/files, tests available, known blockers and any facts that remain unverified. Then move directly into the scoped work; do not ask the owner to restate information already in these documents.
- Preserve continuity by updating the existing Issue, this AGENTS.md only when contributor rules change, PROJECT_HANDOFF.md when the next agent's starting point/boundaries change, and the Project Master Report when implementation or verification facts materially change. Never create a new handoff/report for each agent switch.
- The handoff system and this policy are tracked in [Issue #47](https://github.com/shahoo-workspace/shahoo/issues/47).


## 9. Attributed project memory — owner directive, 2026-12-02

- Read and update [docs/MEMORY.md](docs/MEMORY.md) throughout work, not only at final handoff. Record every new owner request, public project decision, roadmap, new work item and meaningful progress/outcome checkpoint from this point forward. Link the matching Issue/PR rather than duplicate its body.
- Identify the **requester**, **decision maker** and **executor** separately. Give each human/agent a stable actor ID. Record the agent/tool name, model/version and reasoning setting only with their source and verification status. If the exact model/mode is not exposed, write `not independently verifiable`; preserve an owner-supplied label as owner-reported, never invent identity from a guess, UI wording or Git author account. Replacement agents add their own actor row.
- Each entry needs UTC recorded time, actor references, request/decision/action, brief public rationale, Issue/branch/PR or evidence links, status at that checkpoint, next step and blocker. Distinguish planned, in progress, executed, verified, merged, externally blocked and superseded; never claim an outcome before it happens. Record failed checks as well as successful ones, with their actual source revision/environment.
- Update at task start, material decisions/scope changes, implementation/check results, publication/review/merge/acceptance and pause/handoff. Edit locally as work progresses and commit memory with the same coherent work batch. Do not create a commit/PR for every tool call, keystroke or status change. After publication, immediately record new merge/check evidence in the linked Issue/PR and fold the memory update into the next coherent source checkpoint instead of creating a status-only PR. Memory timestamps are snapshots; GitHub remains authoritative for live state.
- Keep the current checkpoint/next action easy to find. Preserve history and attribution; mark changed decisions explicitly superseded or corrected with evidence. Read only relevant history during onboarding. Do not copy full tool transcripts, hidden reasoning, prompts/internal instructions, secrets, connection strings, credential hashes, customer data or sensitive provider payloads into memory.
- Agent-specific grants stay agent-specific. The existing originating-assistant merge/automatic-deployment grant is not transferable to a replacement agent; memory does not create authorization or waive separate protected-operation boundaries.

## 10. PR titles, labels and review-ready batches — owner directive, 2026-12-02

- Use clear scoped titles describing resulting behavior: `fix(payments): restore safe order payment recovery`, `fix(windows): preserve release service isolation`, or `docs(governance): add attributed project memory`. Avoid vague titles such as `fix issue`, `updates`, agent progress/batch counters or a bare Issue number. Put linked Issue numbers and acceptance evidence in the description.
- Every new PR must have at least one correct existing type label before review/merge: `bug` for a bug fix, `documentation` for documentation/governance, or `enhancement` for added capability. `bug` is the repository's existing bug-fix label; do not create a synonymous `bugfix` label. Add relevant existing context labels such as `verification`, `self-hosting`, `staging`, `production` or `release-gate` when justified. Inspect available labels; do not assign misleading labels or mass-rename historical PRs.
- Prefer a meaningful coherent batch: for example about three related Issues with their code/check portions ready, **or** multiple meaningfully changed related files. These are review/readiness examples, not mandatory counts. Do not pad the diff or bundle unrelated risks. A narrow urgent security/release blocker or explicit owner-requested focused change may be published alone when the reason is recorded; do not invent an approval requirement for routine scope choices.
- Keep work local until the batch is implemented, reviewed and proportionately verified. Update each linked Issue's actual acceptance status; Issues remain open until merge and all criteria are verified. Never call partial local/simulated work a fully resolved Issue.
- Run prescribed checks appropriate to the change before publishing and required exact-head checks before merge; batching and quota discipline never weaken them. Documentation-only work uses focused local diff/link/policy checks and the owner's existing documentation-only CI exception only when no configured required checks/rules are bypassed. Do not manually dispatch/rerun workflows for routine progress updates. Correct actual failures coherently and record why another source push is necessary.
