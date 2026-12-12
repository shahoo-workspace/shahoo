# SHAHOO — Project Memory

Owner-authorized single memory file (since 2026-12-02). It holds only two things:

1. **Owner decisions and approvals** that later agents must respect.
2. **A session log** — one line per work session: date, who asked, who did it, what, where the details are.

Current state and the work queue live in [STATUS.md](STATUS.md); engineering decisions in [DECISIONS.md](../DECISIONS.md); change history in [CHANGELOG.md](../CHANGELOG.md) and git. Do not put evidence logs, test transcripts or Issue copies here. Entries written before 2026-12-06 in the long attributed format are in git history.

## Actors

| ID | Who |
| --- | --- |
| `O-OWNER` | Project owner, the human requester. |
| `A-ORIGIN-73` | ChatGPT/Codex originating agent continuing GitHub integration on 2026-12-11 (exact model not verifiable). |
| `A-CLAUDE-CODE` | Claude Code agent, offline ZIP sessions from 2026-12-05. |
| `A-CODEX-HOST-VERIFY` | Separate private-VPS verification agent, 2026-12-11–12; no inherited D-004 permission. |

New agents add one row. A name or model label never grants permissions.

## Owner decisions and approvals

| ID · date | Decision | Status |
| --- | --- | --- |
| D-001 · 2026-12-02 | Keep exactly one memory file (this one). | Active; format simplified by D-011 |
| D-002 · 2026-12-02 | Clear PR titles, a correct type label on every PR, publish coherent batches instead of tiny PRs. | Active (AGENTS.md §7) |
| D-003 · 2026-12-02 | Close Issues #13/#23 only if independently complete; both stayed open. | Done |
| D-004 · 2026-12-02 | Standing approval for reviewed Issue-backed PR merges and the resulting automatic deployment — **for A-ORIGIN-73 only**. Not transferable. Live DB migrations/restores, secrets, provider activation, DNS and owner-VPS work always need separate approval. | Active for A-ORIGIN-73 only |
| D-007 · 2026-12-02 | Save tokens/quota: reuse recorded context, inspect only relevant paths, avoid duplicate scans, polling and noisy reports; never at the cost of required checks or safety. | Active |
| D-008 · 2026-12-05 | Payment gateway and SMS panel stay unconnected, but their infrastructure is built completely now (multi-provider, fail-closed, sandbox path, outbox). Real activation is a separate owner step. | Done (infrastructure); activation pending |
| D-009 · 2026-12-05 | Deployment target is a VPS, preferably Windows (NSSM + Caddy). Review findings are tracked row by row and fixed in order. | Active |
| D-010 · 2026-12-05 | HSTS without `includeSubDomains`/`preload` until the owner confirms all subdomains use HTTPS. | Active, owner may change |
| D-011 · 2026-12-06 | Consolidate documentation: delete useless/duplicated docs, merge overlapping guides, one comprehensive living report (`docs/STATUS.md`), and rules that do not make agents write the same report several times. Old rules that blocked progress were replaced (see AGENTS.md). | Done |
| D-012 · 2026-12-07 | No CAPTCHA for OTP (T02) and no admin MFA (T10) for now; Issue #33 stays owner-closed; rotation/revocation is owner-reported, not independent provider confirmation or a complete historical exposure assessment. | Active, owner may change |
| D-013 · 2026-12-07 | Guest checkout stays on; default guest stock hold 60 min, signed-in 24 h (T11, GH #31). | Active |
| D-014 · 2026-12-11 | Prioritize the six-package local code/release roadmap; exclude VPS, real Sandbox and external API acceptance from this round's progress denominator. Keep actual release gates and required CI intact; reuse unchanged evidence and run focused checks during work. Owner cadence: one full local checkpoint after five merged PRs/five accepted Issues or before release; preserve required PR CI. | Active for this round |

Superseded: D-005/D-006 (routine choices about this file's old format), replaced by D-011.

## Session log

| Session | Asked by → done by | What | Details |
| --- | --- | --- | --- |
| W-001 · 2026-12-02 | O-OWNER → A-ORIGIN-73 | Recheck #13/#23; create memory/PR governance | PR #74, Issue #47 |
| W-002 · 2026-12-02 | O-OWNER → A-ORIGIN-73 | Safe customer payment recovery | PR #75, #20 |
| W-003 · 2026-12-02 | O-OWNER → A-ORIGIN-73 | Payment reconciliation queue | PR #76, #22 |
| W-004 · 2026-12-02 | O-OWNER → A-ORIGIN-73 | PayPing callback return | PR #77, #21 |
| W-005 · 2026-12-02 | O-OWNER → A-ORIGIN-73 | Versioned admin password KDF | PR #79, #78 |
| W-006 · 2026-12-02 | O-OWNER → A-ORIGIN-73 | Media read from the recorded provider | PR #81, #80 |
| W-007 · 2026-12-02 | O-OWNER → A-ORIGIN-73 | Database scalar invariants (migration 0021) | PR #83, #82 |
| W-008–W-010 · 2026-12-02 | O-OWNER → A-ORIGIN-73 | Integrate and merge #79/#81/#83/#77 | Issues #78/#80/#82/#21 |
| W-011 · 2026-12-02 | O-OWNER → A-ORIGIN-73 | Proxy/IP canonicalisation, IIS forwarding | #35 |
| W-012–W-014 · 2026-12-03 | O-OWNER → A-ORIGIN-73 | Guest hold policy, bounded readiness/log privacy, SMS budget | #31, #35, #30 |
| W-015–W-018 · 2026-12-03 | O-OWNER → A-ORIGIN-73 | Candidate safety, error-log privacy, bounded media reads, payment release gates | #37, #32, #18 |
| W-019–W-020 · 2026-12-04 | O-OWNER → A-ORIGIN-73 | Provider reversal provenance, operational alert delivery | #22 |
| W-021–W-024 · 2026-12-04 | O-OWNER → A-ORIGIN-73 | Windows host diagnosis and compatibility; owner-host work paused | #16, #94 |
| W-025–W-026 · 2026-12-05 | O-OWNER → A-ORIGIN-73 | Preview WAF canary; CMS route correctness | #35, #99 |
| W-027–W-028 · 2026-12-05 | O-OWNER → A-ORIGIN-73 | Oil Guide taxonomy and mobile flow | #37, PR #100–#102 |
| W-029 · 2026-12-05 | O-OWNER → A-CLAUDE-CODE | Offline code review (≈6.6/10); full payment/SMS infrastructure; fixed queue rows 1–19; migrations 0023–0025; Windows DB/migrate scripts (not executed). Local commits only. | STATUS §7, CHANGELOG |
| W-030 · 2026-12-06 | O-OWNER → A-CLAUDE-CODE | Read and consolidated all docs (≈37 active files → 17, archive removed); rewrote agent rules to one report + one-place-per-fact. Local commits only. | STATUS, AGENTS.md, CHANGELOG |
| W-031 · 2026-12-06 | O-OWNER → A-CLAUDE-CODE | Merged GitHub Issues + review into one prioritized queue T01–T36 in STATUS; fixed T01, T03, T05–T09, T22, T23, main parts of T02/T10, part of T13; migration 0026; Docker image now ships security middleware. Local commits only, not pushed | STATUS §7 |
| W-032 · 2026-12-07 | O-OWNER → A-CLAUDE-CODE | Applied owner decisions (D-012, D-013); fixed T11, T12, T14 (scripts), T16 (app side), T17–T21, T27–T31; on owner request ran Prettier repo-wide (T33) and split content-desk (T32). Local commits only, not pushed | STATUS §7, CHANGELOG |

| W-033 · 2026-12-11 | O-OWNER → A-ORIGIN-73 | Owner requested careful new-ZIP integration, verified Issue updates/closures and tests before the next VPS campaign; reviewed input, corrected payment/SMS/coupon/worker defects, preserved PR #104 install fix and consolidated governance. No owner-host or live DB work. | STATUS §9; integration PR and linked Issues |

| W-034 · 2026-12-11 | O-OWNER → A-ORIGIN-73 | Started the local roadmap with read-only schema-compatible readiness, preserving bounded probes/liveness; current source evidence and the remaining five packages are tracked in STATUS and the Issue #13 PR. | STATUS §2; #13 |

| W-035 · 2026-12-11 | O-OWNER → A-CODEX-HOST-VERIFY | Reported Server 2025 lab setup, PostgreSQL roles/migrations, private app and synthetic restore evidence; retained Windows full-suite failure and external/operational limits. | #16; Windows guide §0 |
| W-036 · 2026-12-12 | O-OWNER → A-CODEX-HOST-VERIFY | Verified symlink creation in the elevated child; reported 1 pass / 10 Linux-fixture failures and Edge launch, without reclassifying the full suite. | #16 |
| W-037 · 2026-12-12 | O-OWNER → A-CODEX-HOST-VERIFY | Reported private browser guest-checkout, inventory/media and Oil Guide flows; cleaned lab resources and returned four local doc edits; roadmap unchanged. | #16; STATUS host checkpoint |
| W-038 · 2026-12-12 | O-OWNER → A-ORIGIN-73 | Reviewed the returned four-file VPS diff against #16; condensed duplicated results, preserved attribution/unverified limits and reusable procedures; no host test rerun. | #16; documentation PR |

| W-039 · 2026-12-12 | O-OWNER → A-ORIGIN-73 | Continued T26/#94 with a portable private browser-output root and stronger path/collision guards; focused Linux checks and synthetic PNG/verdict smoke passed; native Windows verification runs in the same PR CI, no owner-VPS/provider action. | #94; STATUS §2 |

| W-040 · 2026-12-12 | O-OWNER → A-ORIGIN-73 | Continued T38/#37: shared bounded read-only transactions, failed-connection disposal and focused/disposable PostgreSQL verification; preserved mapping/safety gates and external acceptance. | #37; STATUS §2 |

| W-041 · 2026-12-12 | O-OWNER → A-ORIGIN-73 | Continued T39 with a reusable isolated browser commerce/admin campaign, synthetic fixture boundaries; Linux Node 22/24 passed; Windows module-load failures led to a private cold-cache/explicit-vendor fixture correction in PR #110, with the zero-error gate retained; keep provider/VPS criteria separate. | STATUS §2; #20/#22/#16 |

| W-042 · 2026-12-12 | O-OWNER → A-ORIGIN-73 | Continued T25/#37: synthetic JSON import through the shared importer body, generated views, real PostgreSQL view-only login, publication/provenance/safety gates and inventory-independent recommendations with actual storefront lookup; local checkpoint 683/0/3 and focused checks passed; PR #111 merged as 809ceb0 after all eight CI jobs and both CodeQL analyses; real dataset approval and external acceptance unchanged. | #37; STATUS §2 |

| W-043 · 2026-12-12 | O-OWNER → A-ORIGIN-73 | Continued final local package T40: authenticated-account coupon preview/status feedback, private PNG/XLSX and keyboard/receipt checks; shared the existing cold-cache/hydration/network fixture with Oil Guide mobile QA. Preserve atomic placement and all external gates; use focused local checks after the PR #111 full checkpoint, with required exact-head CI intact. | STATUS §2; T40 PR |

| W-044 · 2026-12-12 | O-OWNER → A-ORIGIN-73 | Verified main 751cd768 and all final #112 checks; local roadmap 6/6 complete. Continued #16/T41 with fresh-only Windows DB creation, typed confirmation, collision non-mutation, operator-secret cleanup and a native disposable-CI matrix; actual owner-host criteria stay open. | #16; Windows guide; STATUS §2 |
