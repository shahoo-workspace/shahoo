# معماری استقرار مستقل شاهو (SHAHOO Self-Hosting Architecture)

این سند نقشه جامع فنی، مرزهای امنیتی و معماری کانتینری فروشگاه شاهو را در حالت Self-Hosted مستقل از Vercel و Neon تشریح می‌کند.

---

## ۱. دیاگرام جریان ترافیک و مرزهای شبکه (System Topology)

```mermaid
flowchart TD
    subgraph PublicInternet["اینترنت عمومی / کاربران"]
        UserBrowser["مرورگر کاربر / اپراتور\n(HTTPS - organicshahoo.ir)"]
    end

    subgraph HostServer["سرور میزبان VPS (Ubuntu LTS)"]
        subgraph PublicNetwork["شبکه بیرونی: shahoo_public"]
            Caddy["پروکسی معکوس و صدور SSL (Caddy 2)\nپورت‌های 80 و 443 و HTTP/3"]
        end

        subgraph PrivateNetwork["شبکه داخلی امن و ایزوله: shahoo_internal"]
            App["اپلیکیشن اصلی شاهو (Node 22 + Nitro)\nپورت داخلی 3000\nکاربر غیر روت: shahoouser"]
            Worker["ورکر پس‌زمینه و نگهداری دوره‌ای\n(آزادسازی رزروهای منقضی شده)"]
            Postgres["پایگاه داده اصلی (PostgreSQL 16)\nپورت داخلی 5432\nبدون دسترسی بیرونی"]
        end

        subgraph StorageVolumes["فضای ذخیره‌سازی پایدار (Docker Volumes)"]
            PGData[("داده‌های دیتابیس\nshahoo_postgres_data")]
            MediaData[("فایل‌ها و تصاویر\nshahoo_media_data")]
            CaddyData[("گواهی‌های SSL\nshahoo_caddy_data")]
        end
    end

    subgraph ExternalBackups["پشتیبان‌گیری خارج از سرور"]
        S3Storage[("باکت ابری S3 / فضای امن بکاپ\n(ارسال خودکار WAL و Dump)")]
    end

    UserBrowser -->|HTTPS 443| Caddy
    Caddy -->|Reverse Proxy :3000| App
    App -->|SQL Queries :5432| Postgres
    Worker -->|Maintenance Tasks :5432| Postgres
    Postgres --> PGData
    App --> MediaData
    Caddy --> CaddyData
    PGData -.->|Daily Scheduled Sync| S3Storage
```

---

## ۲. اصول و مرزهای امنیتی (Zero-Trust Security Principles)

1. **جداسازی کامل دیتابیس از وب:** پورت ۵۴۳۲ هیچ‌گاه به شبکه عمومی Bind نشده و صرفاً در شبکه داخلی `shahoo_internal` در دسترس اپلیکیشن است.
2. **اجرا با کاربر بدون دسترسی روت (`shahoouser` - UID 1001):** در ایمیج داکر، برنامه با کاربری کاملاً محدود اجرا می‌شود تا امکان فرار از کانتینر (Container Escape) به حداقل برسد.
3. **تفکیک کامل سکرت‌ها:** هیچ کلید یا رمزی در سورس گیت‌هاب یا ایمیج نهایی ذخیره نشده و صرفاً در لحظه اجرا از فایل `.env` بارگذاری می‌شود.
4. **ثبت لاگ ساختاریافته JSON:** تمام لاگ‌های دسترسی، تغییرات ادمین و تراکنش‌های بانکی دارای شناسه ردیابی (Correlation ID) بوده و اطلاعات کارت، پسورد یا OTP در لاگ‌ها ماسک می‌شوند.

---

## ۳. لایه انتزاع سرویس‌ها (Provider Neutrality)

فروشگاه شاهو طوری معماری شده که به هیچ سرویس ابری خاصی قفل نشود (No Vendor Lock-in):

* **فضای ذخیره‌سازی رسانه (Media Storage):** از طریق اینترفیس ماژولار `src/server/media/storage.ts`، سیستم هم با فایل‌سیستم محلی سرور (`disk`) و هم با باکت‌های سازگار با S3 (مانند آروان‌کلود، پارس‌پک، MinIO یا AWS) بدون تغییر در کد کار می‌کند.
* **دیتابیس:** از طریق Drizzle ORM و درایور استاندارد `pg`، برنامه مستقیماً با PostgreSQL 16 استاندارد بدون وابستگی به Neon ارتباط برقرار می‌کند.
* **درگاه پرداخت و پیامک:** از طریق ماشین حالت بادوام (Durable State Machine) برای PayPing و SMS.ir، فرآیندها در لایه دیتابیس با Idempotency Key ذخیره شده و از تراکنش تکراری یا ناهماهنگ جلوگیری می‌شود.


## 4. Implementation and verification boundary

This document describes the intended topology, not an already-running server. The Dockerfile/Compose files are source scaffolding. They still require `docker compose config`, an image build, a disposable PostgreSQL migration run, application/worker health checks, HTTPS issuance, and a restore drill before any Production cutover. The PostgreSQL port is intentionally not published to the host.


## 5. Database role separation

On a fresh Docker volume, `POSTGRES_USER` authenticates the bootstrap administrator. `MIGRATION_DB_USER` (default `shahoo_migrator`) is a separate, unprivileged **NOLOGIN** database/public-schema owner. Only the operator's administrative process switches to it with `MIGRATION_DB_ROLE`. `APP_DB_USER` connects the application and worker with table SELECT/INSERT/UPDATE/DELETE and sequence USAGE/SELECT. It cannot create temporary objects, change schema, truncate tables, switch to the owner, or write the migration ledger; `_migrations` is read-only to runtime. No migration-owner password is needed.

Build the image, start the database, and apply the approved migration plan before starting writers. The maintenance service is profile-only; it does not run on a normal `compose up` and administrative credentials are not passed to app/worker:

```sh
docker compose build app
docker compose up -d db
# Only after approval of the exact destination and migration plan:
SHAHOO_ALLOW_PRODUCTION_MIGRATE=1 docker compose --profile maintenance run --rm -T migrate
docker compose up -d app worker
```

The production-mode guard applies to this container even during disposable CI. It is not evidence that CI targets Production. Never execute the approval-gated command against a real environment without the owner's separate authorization. Protect the Compose environment file because it contains bootstrap credentials.

For an existing volume, first take and validate a backup, quiesce writers, review ownership/memberships and extension/custom-schema dependencies, and record the selected database and role identifiers. Do not delete the volume. Recreate only the db container with the reviewed environment/mounted SQL if necessary (preserving its volume), then execute `scripts/init-db.sql` as the administrator against that exact database. The shared SQL performs an atomic, advisory-locked ownership/grant conversion and preserves data and migration records. It rejects custom runtime-owned schemas/functions/extensions/standalone types and inherited memberships for explicit DBA review. It does not use cluster-wide `REASSIGN OWNED`; unrelated database ownership is preserved. Roles are cluster-wide, so use distinct runtime/owner identifiers for independent installations and review other grants separately. PUBLIC grants in this application's public schema are revoked deliberately; review any additional consumers first.

[Issue #25](https://github.com/shahoo-workspace/shahoo/issues/25) is verified locally with disposable PostgreSQL 16 fresh install, legacy-owner conversion, scratch restore, retained data/ledger, DML/identity access and rejected DDL/ledger writes. Target-host execution and any real-environment rollout remain separate operations. See the [backup/restore runbook](BACKUP_RESTORE_RUNBOOK.md).

Native Windows has separate [runtime](../.env.windows.example) and [administrator](../.env.windows.admin.example) templates; do not use the Docker environment template as the Windows runtime file. The operator ACL procedure and compatibility changes are in [the Windows guide](WINDOWS_SERVER_DEPLOYMENT.md). #24's file/environment separation does not complete #23's service-account isolation.
