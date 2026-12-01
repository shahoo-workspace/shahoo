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


## Hosted guest acceptance — 2026-12-01

Using verified Preview `dpl_Arrna6B1CyBwr59n1zd1jQ8ghznW` on main `e964d6b`, Chromium/Playwright exercised the public catalog, product selection, add-to-cart, cart-to-checkout navigation, a synthetic recipient, and manual unpaid ordering. Staging fixture `ship-synthetic-issue14` charged 25,000 IRR and made no carrier request.

Receipt `SH-20261201-RW6Q` reopened in the original guest session. A bounded Staging query found exactly one matching synthetic order, initially `awaiting_payment / unpaid`, shipping 25,000 IRR and total 19,925,000 IRR. A synthetic administrator then cancelled that same order through the application with the guest receipt capability. Follow-up SQL verified `cancelled / unpaid`, stock state `released` and a cleared hold. The order remains as synthetic audit evidence. The shipping fixture was deactivated.

A dedicated synthetic administrator was created with only content.write and orders.write. Anonymous access required login; the test account signed in and opened content. Without orders.read or the guest receipt capability it could not read the order receipt. The first test session was revoked, account disabled and its synthetic password hash cleared after cleanup. Subsequent media testing reused that same isolated account; after those tests it was again disabled, all remaining sessions revoked and its synthetic password hash cleared. Existing owner accounts and credentials are untouched.

The form automation initially timed out on a province selector; a database read verified zero matching orders before retry. The corrected flow registered exactly one order. Test state files and access links are kept outside the repository and removed after use. This evidence addresses hosted #14 acceptance; related test changes remain pending review in PR #60. Issue closure still requires the repository's merge and acceptance lifecycle.


For #15, the corrected source Preview still returned a generic HTTP 400 on browser-side synthetic upload; zero matching media records were found. A separate read-only adapter probe returned HTTP 403 for a nonexistent synthetic key. Those criteria were unverified at that checkpoint and were subsequently executed successfully after the approved Staging credential repair. See [the media guide](MEDIA_STORAGE.md). Existing storage credentials were preserved as instructed.


A subsequent safe provider-code probe identified `InvalidAccessKeyId` for the configured Staging S3 access-key identifier. No key was printed or changed. Staging-only credential replacement was subsequently approved and completed; see the successful lifecycle below. The synthetic administrator is disabled and its sessions and temporary local credentials have been cleaned up.


### Completed Staging media checkpoint

With the owner-approved independent Staging credential, deployment `dpl_7gfCqhdcZ8V4cMCSgucUghdzDUFt` reached READY at source `7770aaf`. Panel upload succeeded, application read returned HTTP 200/595 bytes, existing-object unsigned access returned 403, panel retirement removed the active storage object and fresh application read returned 404. Upload denial returned 401 for anonymous access and 403 for an authenticated account without permissions. Both synthetic accounts were disabled and sessions revoked; the retired media record remains for audit. The existing media cache can retain an earlier public image response for up to 3,600 seconds. Credential renewal is due before 2027-03-01 00:00 UTC.

Hosted #14 and #15 verification now has executed evidence. Related PRs remain subject to merge and acceptance governance; no Issue was closed during this checkpoint. See [the media guide](MEDIA_STORAGE.md) for exact scope and cleanup.
