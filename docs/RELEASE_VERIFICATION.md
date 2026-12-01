# بررسی نسخه پس از ادغام PR #11

این صفحه برنامهٔ آزمون نسخه است. وضعیت فعلی هر مورد در [گزارش اصلی پروژه](PROJECT_MASTER_REPORT.md) و ایشوی مربوط به آن ثبت می‌شود.

## آزمون‌های خودکار

| بررسی | محیط و معیار قبولی |
| --- | --- |
| `npm run test:project` | آزمون ارتقا، نمونهٔ سفارش و ارسال را در PGlite از طرح `0016` به `0019` می‌رساند. رکورد قدیمی، داده‌های JSONB و محدودیت یکتایی پس از ارتقا و اجرای دوباره بررسی می‌شوند. |
| `node scripts/test-postgres-smoke.mjs` | job PostgreSQL در GitHub Actions، پس از اعمال مهاجرت‌ها. تاریخچهٔ ثبت‌شده باید دقیقاً با فایل‌های نسخه مطابق باشد و هر دو ستون snapshot از نوع JSONB باشند. اسکریپت فقط دیتابیس محلی و موقت `shahoo_test` را می‌پذیرد. |
| بازیابی Windows و Linux | CI، روی منابع موقت. تاریخچهٔ مهاجرت، سلامت برنامه و دادهٔ بازیابی‌شده باید بعد از بازیابی قابل بررسی باشند. |

## آزمون‌های عملیاتی

| بررسی | آنچه باید ثبت شود |
| --- | --- |
| خرید در Preview | شناسهٔ استقرار، نسخهٔ کد و اتصال تأییدشده به Staging. پس از فعال‌کردن یک روش ارسال آزمایشی مجاز، ثبت یک سفارش پرداخت‌نشده و بازشدن رسید را بررسی کنید. |
| مدیریت و رسانه در Preview | با حساب آزمایشی مجاز وارد شوید. یک تصویر ساختگی را بارگذاری و از مسیر برنامه دریافت کنید. حذف همان فایل و رد دسترسی مستقیم ناشناس به باکت را بررسی کنید. |
| بازیابی روی میزبان هدف | نسخهٔ سیستم و Node، شناسهٔ پشتیبان، زمان بازیابی و شواهد سلامت برنامه، worker و دسترسی به رسانه را ثبت کنید. |
| مهاجرت Production | مسیر جداگانهٔ عملیاتی بعد از تأیید مالک. قبل از تغییر، مقصد، پشتیبان قابل‌بازیابی، زمان توقف احتمالی و راه بازگشت را مستند کنید. پس از تغییر، نام مهاجرت‌های ثبت‌شده و صحت سرویس را تأیید کنید. [راهنمای انتشار](PRODUCTION.md) |


## Preview/Staging refresh — 2026-12-01

Tracked in [Issue #61](https://github.com/shahoo-workspace/shahoo/issues/61), related to [#14](https://github.com/shahoo-workspace/shahoo/issues/14), [#15](https://github.com/shahoo-workspace/shahoo/issues/15) and [#37](https://github.com/shahoo-workspace/shahoo/issues/37). The owner authorized updating stale Preview/Staging state.

Before the refresh, Vercel's latest listed Preview used source `fec9e6342487dfe2cbf54d5bebe2bc5a39d7dc41`. Neon project `shahoo-staging` (`morning-voice-81212343`), branch `staging` (`br-young-heart-b96c797x`), database `shahoo`, had 18 root migrations through 0019 and no `oil_product_links` table.

Migration 0020's existing SQL was applied through Neon in a single transaction with `pg_advisory_xact_lock(814774531042)`, matching the repository migration lock key. Table creation, both secondary indexes and the `_migrations` entry committed together. A follow-up read verified 19 root migrations through `0020_oil_product_links.sql`, three table indexes including the primary key, and zero product mappings. No knowledge source import, mapping approval or feature activation occurred. The repository migration files were unchanged.

One Vercel deployment was requested from the existing Git connection, pinned to main SHA `e964d6b907847ca959c872fe36d05f1b5e5d3246`. Deployment `dpl_9y1aKpBGQkk5sA4eAqifTysKMPQR` uses Vercel API target `staging`, its Preview target. The first request using target `preview` was rejected before creation; the corrected request created the deployment.

Final verification: the new deployment reached `READY` with the pinned SHA and target `staging`. Authenticated requests to its root page and `/api/health?type=ready` both returned HTTP 200; readiness reported `status=ok` and `db=connected`. The current Git-to-Vercel deployment path therefore worked for this explicit build. This does not identify the database branch or verify automatic merge triggers.

The Vercel connector exposes general Preview and branch-specific `DATABASE_URL` metadata, but returns `decrypted=false`. Its Git integration and trigger settings are absent from the returned project fields. No conclusion that a main merge is deployment-free follows from these limited fields. Existing connection values were preserved. Establish the exact deployed database identity before synthetic application writes.

No Production migration, deployment, secret rotation, DNS or owner-host operation was performed. Hosted guest checkout and authenticated administrator/media acceptance remain open. Local synthetic checkout evidence is tracked separately in PR #60.


### Preview database identity verified — 2026-12-01

The earlier connection-identity limitation above was resolved for a newly created Preview using the general Preview environment and Git ref `main`.

Both Preview database variables are Vercel type `sensitive`. Metadata and direct variable reads returned `decrypted=false`. A deployment-scoped build-command override therefore checked the environment value in place. It emitted only `STAGING_TARGET_MATCH true`, matching the exact Neon Staging endpoint (direct or pooled hostname), optional port 5432, and database `shahoo`. No connection value was printed or changed, and the check itself made no database connection.

Diagnostic deployment: `dpl_Arrna6B1CyBwr59n1zd1jQ8ghznW`, source `e964d6b907847ca959c872fe36d05f1b5e5d3246`, Vercel API target `staging` (Preview). It reached READY. Its build event is the evidence for the loaded target. This verifies the newly built general Preview environment; it does not retroactively inspect previous deployment snapshots or the override for `feat/self-hosted-infra-remediation`.

The connector rejected the initial longer build command before deployment creation because its build-command field permits at most 256 characters. The shorter boolean check created one diagnostic deployment. The existing healthy Preview remains available.

## Preview/Staging verification checkpoint — 2026-12-01

Owner authorization now covers Preview/Staging inspection and synthetic testing. Production operations still require separate approval.

- Verified Neon project `shahoo-staging` (`morning-voice-81212343`), branch `staging` (`br-young-heart-b96c797x`), database `shahoo`. A bounded read-only query found 18 applied root migrations, ending at `0019_shipping_address_snapshots.sql`, and zero active shipping methods. This observation applies only to that branch.
- Vercel's latest listed Preview deployment was `dpl_8GipmBrMfjM4cpVxsqqoLANBjkEs`, READY, source `fec9e6342487dfe2cbf54d5bebe2bc5a39d7dc41`. Its source predates the current main baseline.
- Vercel exposes both general Preview database configuration and a branch-specific override for `feat/self-hosted-infra-remediation`. The connector returned variable metadata without a connection value. The actual Preview-to-Neon target therefore remains unverified. Confirm the deployment's database hostname against the Staging endpoint before writes or authenticated tests. Never paste connection strings into evidence.
- Using Vercel's authenticated deployment fetch, `/api/health?type=ready` returned HTTP 200 with `status=ok` and `db=connected`. Direct unauthenticated access redirects to Vercel login. Health alone does not identify the database target.
- The checkout safety suite now uses the real `commitCheckout` function with an isolated PGlite database and synthetic shipping. It checks guest totals, unpaid state, idempotent replay, stock reservation and fail-closed behavior when shipping is inactive. This fixture requires no hosted database, real payment or carrier request.
- [Issue #14](https://github.com/shahoo-workspace/shahoo/issues/14) remains open for hosted catalog/cart/checkout evidence and a deployment-linked synthetic receipt. [Issue #15](https://github.com/shahoo-workspace/shahoo/issues/15) still requires an authorized test administrator session and a verified Staging media target.

PGlite evidence does not establish multi-connection PostgreSQL concurrency, hosted session behavior or target-host recovery.
