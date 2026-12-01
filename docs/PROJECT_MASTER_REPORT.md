# SHAHOO — Project Master Report

**Original report date:** 2026-11-27\
**Original repository snapshot:** `main` at `f6d2183e9dd54d33c49463300234a813efe2e599`\
**Repository:** `shahoo-workspace/shahoo` (public)  
**Purpose:** Single current engineering, implementation, verification and release-status reference for maintainers and AI agents.

> **Current decision: NOT APPROVED FOR PRODUCTION RELEASE.** The application has a substantial implementation and CI evidence, but payment-recovery work, security hardening, Production schema upgrade, real target-host operations, authenticated Preview testing and external provider verification remain open. A green historical CI run is not a launch approval.

## 1. Executive summary

SHAHOO is a Persian-first (RTL) e-commerce application for natural and organic products. Its current implementation includes a customer storefront, customer accounts, catalog and inventory management, CMS and magazine content, operational order management, payment/SMS adapters, PostgreSQL migrations, and both Vercel and self-hosted deployment paths.

The codebase is worth continuing. The work to date has been incremental and has retained the existing React/TanStack/Drizzle architecture; **a rewrite is not indicated by the evidence reviewed**.

The repository contains 508 tracked files at the reviewed `main` snapshot. Most application files, migrations, tests, scripts and brand assets are functional project material. The main maintainability problem is the number of parallel historical batch reports, project-state snapshots, and handoff documents at the repository root. Those documents frequently preserve old “current” statuses that were later superseded. This cleanup makes this file the sole current progress/evidence summary and moves old reports into clearly marked archives without discarding their historical record.



### Windows worker verification — 2026-12-01

[Issue #26](https://github.com/shahoo-workspace/shahoo/issues/26), branch `codex/issue26-worker-schedule` from `e964d6b`: the registration script now gives the five-minute trigger the same 3,650-day repetition period as the monitor. A successful worker run refreshes a file in the logs directory. The monitor flags a missing or stale file. `node --test scripts/windows-worker.test.mjs` passed two source-level checks on Linux. The Windows runner test now inspects the registered task and successful heartbeat. Reboot, missed starts, overlap, timeout and alert behavior still require Windows evidence. See [the Windows guide](WINDOWS_SERVER_DEPLOYMENT.md) and [the target-host rehearsal](https://github.com/shahoo-workspace/shahoo/issues/16).
