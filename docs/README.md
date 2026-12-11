# SHAHOO documentation map

Start with [AGENTS.md](../AGENTS.md) (rules) and [STATUS.md](STATUS.md) (current state and work queue). Then open only the guide for your task.

| File | Use it for |
| --- | --- |
| [STATUS.md](STATUS.md) | The single living report: state, verification level, work queue, owner-only items, what must stay disabled, next step |
| [MEMORY.md](MEMORY.md) | Owner decisions/approvals and the one-line session log |
| [WINDOWS_SERVER_DEPLOYMENT.md](WINDOWS_SERVER_DEPLOYMENT.md) | **Main deployment path**: Windows VPS with NSSM + Caddy, fast-path install order, identities, env files, migrations, upgrade/rollback |
| [VPS_DEPLOYMENT.md](VPS_DEPLOYMENT.md) | Alternative: Linux VPS with Docker Compose |
| [SELF_HOSTING_ARCHITECTURE.md](SELF_HOSTING_ARCHITECTURE.md) | Architecture of the self-hosted stack and the full environment-variable reference |
| [BACKUP_RESTORE_RUNBOOK.md](BACKUP_RESTORE_RUNBOOK.md) | Backups, restore, database roles/grants, post-restore checks |
| [SECURITY_HARDENING.md](SECURITY_HARDENING.md) | Security controls by area and the open security gaps |
| [PAYMENT_AND_SMS_INTEGRATION.md](PAYMENT_AND_SMS_INTEGRATION.md) | Payment gateways (PayPing, Zarinpal, Zibal, sandbox), payment state machine, SMS panels and order SMS, activation checklists |
| [MEDIA_STORAGE.md](MEDIA_STORAGE.md) | Media upload/storage (local disk, S3-compatible), CMS media |
| [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) | Go-live checklist and release verdict criteria |
| [OIL_GUIDE_PRODUCT_AND_DESIGN_HANDOFF.md](OIL_GUIDE_PRODUCT_AND_DESIGN_HANDOFF.md) | Oil Guide product/design specification |

Root files: [README.md](../README.md) (overview, quick start), [CHANGELOG.md](../CHANGELOG.md), [DECISIONS.md](../DECISIONS.md), [SECURITY.md](../SECURITY.md), [CONTRIBUTING.md](../CONTRIBUTING.md). Brand assets: [public/assets/brand/README_BRAND_ASSETS.md](../public/assets/brand/README_BRAND_ASSETS.md).

Older reports, batch histories, handoffs and the long-form master report were removed on 2026-12-06; they remain in git history (GitHub `main` before the consolidation). Do not recreate them — update the files above in place.
