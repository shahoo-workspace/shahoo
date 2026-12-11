# AGENTS.md — SHAHOO rules for agents and contributors

Applies to every human contributor and AI agent (Claude, Codex, Grok, …), whether you received a ZIP or work on GitHub. Rules were consolidated on 2026-12-06: the goal is **shipping working, safe code**; documentation exists to serve that, not the other way around.

## 1. Start (read three things, then work)

1. This file.
2. [docs/STATUS.md](docs/STATUS.md): the single living status report (current state, work queue, owner-only items, what must stay disabled, next step).
3. The focused guide for your task, found through [docs/README.md](docs/README.md), plus the source/tests you are changing.

That is the whole onboarding. Do not read every doc, every source file or git history as a ritual. In a ZIP with no GitHub access, state that live Issue/PR status is unverified and continue with the STATUS work queue. Do not ask the owner to repeat what these files already say.

## 2. Product and architecture

Persian-first (RTL) store for natural/organic products. React 19, TypeScript, TanStack Start (file routes, `createServerFn`), Vite, Nitro, Drizzle, PostgreSQL (PGlite for local/tests), Tailwind, Zod, Zustand. Money is integer IRR. Target hosting: a Windows VPS (NSSM + Caddy); Linux/Docker is the alternative. Preserve the architecture and the official SHAHOO visual identity.

## 3. Safety rules (non-negotiable)

- Never commit secrets, tokens, passwords, database URLs, OTPs, customer data or private provider payloads.
- Never use Production data or credentials in tests, builds, migrations or restore drills. Use synthetic data and disposable databases.
- **Needs explicit owner approval for that specific task:** connecting/enabling any live payment, SMS or shipping provider; deploying; touching Production or the owner's server (migrations, restores, env, DNS); rotating credentials; rewriting public Git history; merging to `main`. An approval given to one agent or task is not inherited by another unless the owner says so (record standing grants in [docs/MEMORY.md](docs/MEMORY.md)).
- Never weaken, skip or delete tests to make CI green.
- Never delete customer, order, payment, inventory or media data.
- Keep fail-closed provider gates, server-side authorization and pricing, transaction boundaries and idempotency.
- Keep Persian copy, RTL, brand assets and existing behaviour; no unrelated redesigns or rewrites.

## 4. Engineering rules

- Production requires a valid `DATABASE_URL`; a configured PostgreSQL that fails must never fall back to PGlite. `npm run build` never runs migrations.
- Inventory, coupon, payment, refund, order and ledger writes are transactional and idempotent; competing writers use row locks (taken in a consistent order) or conditional updates.
- Never trust client prices, stock, permissions, callback data or account IDs. Never return raw exceptions to customers; redact secrets and personal data in logs.
- Migrations are additive and ordered under `migrations/` (root `*.sql` only; subdirectories are not applied). New tables/constraints are mirrored in `src/server/db/schema.ts`.
- New test files must be registered in `scripts/run-tests.mjs` (the list is manual).
- Before deleting a file, search imports, routes, scripts, tests, workflows and runtime reads. Git keeps history, so obsolete files and docs may be deleted rather than archived.

## 5. Checks

```sh
npm ci
npm run typecheck
npm run lint
npm run test:project   # full suite, ~4 minutes
npm run build
```

- During work: run the focused tests for what you touch.
- Before handing work over (opening a PR, delivering a ZIP, ending a session): run the full `npm run test:project`, `typecheck` and `lint` once.
- Report checks honestly: what ran and its result, what did not run and why. PGlite does not prove PostgreSQL concurrency; provider mocks are not a provider sandbox; a CI Windows runner is not the owner's VPS. Never present a check you did not run as passed.

## 6. Where things are written (one place each)

| What | Where | When |
| --- | --- | --- |
| Current state, work queue, next step | [docs/STATUS.md](docs/STATUS.md) — edit in place | once at the end of a work session |
| What changed, for people | [CHANGELOG.md](CHANGELOG.md) — a few lines per batch | with the batch |
| Engineering decision that later work must not silently reverse | [DECISIONS.md](DECISIONS.md) | when you make one |
| Owner instructions/approvals and a one-line session log | [docs/MEMORY.md](docs/MEMORY.md) | when the owner decides something; one line per session |
| How to operate/configure something | the focused guide in `docs/` | when the procedure changes |
| Task details, discussion, acceptance (GitHub) | the GitHub Issue and the PR description | with the PR |

Rules that follow from this table:
- **No new report, status, handoff, audit or "batch" files.** No per-step logs, test transcripts, actor/model provenance tables or copies of Issue text in docs. Evidence of a specific run belongs in the PR description or Issue comment, not in Markdown files.
- A new guide file is fine only when no existing guide covers the topic; add it to `docs/README.md`.
- When a fact changes, correct it where it lives; do not append "superseded" notes or keep two versions.

## 7. Working with GitHub

- GitHub Issues are the task tracker when you have access. Reuse an existing Issue; open a new one only for a distinct, significant problem you are not fixing in the same PR. Small fixes need no Issue; reference the STATUS queue row instead.
- Branch from the latest `main`; never commit to `main` directly. One coherent PR per related batch (not one per tiny edit, not unrelated work bundled together).
- PR title describes the result: `fix(payments): …`, `feat(sms): …`, `docs: …`. Add one type label (`bug`, `enhancement` or `documentation`) and relevant context labels that already exist.
- PR description: summary, linked Issues/queue rows, checks run, risks and anything left for the owner. Update the Issue once when the PR opens and once when it merges. Close an Issue only after merge and verified acceptance criteria.
- Do not dispatch or re-run CI just to see status, do not deploy to check a change, do not change workflow triggers or branch protection to save quota.

## 8. Working from a ZIP (no GitHub)

- Use the STATUS work queue as the task list. You may `git init` locally to commit per fix; never push unless the owner asks.
- At the end, update STATUS (queue rows and summary), add a CHANGELOG entry, add one line to MEMORY's session log, run the full checks, and give the owner the result.
