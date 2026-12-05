# SHAHOO — Current issue index

**Last reconciled:** 2026-12-05 (19 open Issues; fresh list includes existing release findings #98/#99; Windows host work paused)

GitHub Issues are the sole live issue tracker. This file is only a compact navigation index; do not copy full descriptions, status discussions or test results here. Update the GitHub Issue and [Project Master Report](docs/PROJECT_MASTER_REPORT.md) when the release posture or verified evidence materially changes.

## Release and environment verification

- [#13 — Production schema backup and upgrade 0016 → 0019](https://github.com/shahoo-workspace/shahoo/issues/13)
- [#16 — Target VPS recovery/reboot rehearsal](https://github.com/shahoo-workspace/shahoo/issues/16)
- [#18 — Provider account, templates, Sandbox and activation decision](https://github.com/shahoo-workspace/shahoo/issues/18)
- [#99 — Correct maintenance, record-preservation and hold-expiry release instructions](https://github.com/shahoo-workspace/shahoo/issues/99)

## Payment and provider correctness

- [#20 — PayPing terminal states and customer payment-again flow](https://github.com/shahoo-workspace/shahoo/issues/20)
- [#21 — PayPing browser return/callback contract](https://github.com/shahoo-workspace/shahoo/issues/21)
- [#22 — Payment reconciliation, alerting and refund recovery](https://github.com/shahoo-workspace/shahoo/issues/22)

## Windows, database and security hardening

- [#23 — Windows least-privilege service account and ACLs](https://github.com/shahoo-workspace/shahoo/issues/23)
- [#26 — Windows worker task schedule and heartbeat](https://github.com/shahoo-workspace/shahoo/issues/26)
- [#27 — Windows release, upgrade and rollback runbook](https://github.com/shahoo-workspace/shahoo/issues/27)
- [#28 — Safe database restore with snapshot/scratch restore](https://github.com/shahoo-workspace/shahoo/issues/28)
- [#30 — OTP hardening and SMS-pumping controls](https://github.com/shahoo-workspace/shahoo/issues/30)
- [#31 — Guest stock-hold abuse review](https://github.com/shahoo-workspace/shahoo/issues/31)
- [#32 — Lower-priority hardening review](https://github.com/shahoo-workspace/shahoo/issues/32)
- [#35 — DDoS, bot-abuse, WAF/edge protection and bounded Staging verification](https://github.com/shahoo-workspace/shahoo/issues/35)
- [#36 — Repository licensing, third-party notices and asset-rights evidence](https://github.com/shahoo-workspace/shahoo/issues/36)


- [#94 — Guarded browser smoke output on Windows](https://github.com/shahoo-workspace/shahoo/issues/94)

## Storefront release correctness

- [#98 — Match custom CMS sitemap URLs to registered routes](https://github.com/shahoo-workspace/shahoo/issues/98)

## Product knowledge integration

- [#37 — Connect Oil Encyclopedia v3.2 only to the oil recommendation engine](https://github.com/shahoo-workspace/shahoo/issues/37)

## Rules

- Search before creating a new Issue to avoid duplicates.
- Every Issue should include source evidence, impact, acceptance criteria and a verification plan.
- Keep actual secrets, passwords, connection strings, OTPs and customer data out of public Issues and PRs.
- Do not close an Issue merely because source code changed; attach successful test or operational evidence first.
