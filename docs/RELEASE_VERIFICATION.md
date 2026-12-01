# بررسی نسخه پس از ادغام PR #11

این صفحه برنامهٔ آزمون نسخه است. وضعیت فعلی هر مورد در [گزارش آزمون](../TEST_REPORT.md) و ایشوی مربوط به آن ثبت می‌شود.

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


## Preview/Staging verification checkpoint — 2026-12-01

Owner authorization now covers Preview/Staging inspection and synthetic testing. Production operations still require separate approval.

- Verified Neon project `shahoo-staging` (`morning-voice-81212343`), branch `staging` (`br-young-heart-b96c797x`), database `shahoo`. A bounded read-only query found 18 applied root migrations, ending at `0019_shipping_address_snapshots.sql`, and zero active shipping methods. This observation applies only to that branch.
- Vercel's latest listed Preview deployment was `dpl_8GipmBrMfjM4cpVxsqqoLANBjkEs`, READY, source `fec9e6342487dfe2cbf54d5bebe2bc5a39d7dc41`. Its source predates the current main baseline.
- Vercel exposes both general Preview database configuration and a branch-specific override for `feat/self-hosted-infra-remediation`. The connector returned variable metadata without a connection value. The actual Preview-to-Neon target therefore remains unverified. Confirm the deployment's database hostname against the Staging endpoint before writes or authenticated tests. Never paste connection strings into evidence.
- Using Vercel's authenticated deployment fetch, `/api/health?type=ready` returned HTTP 200 with `status=ok` and `db=connected`. Direct unauthenticated access redirects to Vercel login. Health alone does not identify the database target.
- The checkout safety suite now uses the real `commitCheckout` function with an isolated PGlite database and synthetic shipping. It checks guest totals, unpaid state, idempotent replay, stock reservation and fail-closed behavior when shipping is inactive. This fixture requires no hosted database, real payment or carrier request.
- [Issue #14](https://github.com/shahoo-workspace/shahoo/issues/14) remains open for hosted catalog/cart/checkout evidence and a deployment-linked synthetic receipt. [Issue #15](https://github.com/shahoo-workspace/shahoo/issues/15) still requires an authorized test administrator session and a verified Staging media target.

PGlite evidence does not establish multi-connection PostgreSQL concurrency, hosted session behavior or target-host recovery.
