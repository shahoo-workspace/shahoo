# چک‌لیست انتشار و بازگشایی فروشگاه شاهو

چک‌لیست واحد پیش از بازگشایی `organicshahoo.ir`. هر تیک فقط با مدرک ثبت‌شده (لینک CI، خروجی، تصویر یا گزارش) مجاز است. این سند مجوز تغییر DNS، استقرار، مهاجرت یا پرداخت واقعی نیست؛ هر عملیات زنده مجوز و پنجرهٔ تغییر جداگانهٔ مالک می‌خواهد. راهنماها: [ویندوز](WINDOWS_SERVER_DEPLOYMENT.md)، [Docker/لینوکس](VPS_DEPLOYMENT.md)، [معماری و متغیرها](SELF_HOSTING_ARCHITECTURE.md)، [بکاپ و بازیابی](BACKUP_RESTORE_RUNBOOK.md).

## معیار تصمیم انتشار

- **READY:** همهٔ موارد فازهای ۱ تا ۷ با مدرک تیک خورده و مالک کتباً تأیید کرده است.
- **READY WITH DOCUMENTED LIMITATIONS:** همهٔ موارد الزامی تیک خورده و هر مورد باقی‌مانده (مثلاً PITR، WAF، رمزنگاری بکاپ) با پذیرش ریسک صریح مالک و تاریخ پیگیری به تعویق افتاده است. درگاه یا پیامکی که آزمون sandbox آن ثبت نشده، در این حالت باید خاموش بماند.
- **NOT READY FOR RELEASE:** هر مورد الزامی بدون مدرک یا تعویق مصوب. **تصمیم فعلی: NOT READY FOR RELEASE** — میزبان واقعی، PostgreSQL واقعی، بازیابی روی میزبان، E2E و دسترس‌پذیری هنوز تأیید نشده‌اند.

آزمون محلی، PGlite، CI یکبارمصرف یا نتیجهٔ mock جایگزین مدرک میزبان واقعی نیست.

## فاز ۱: سورس و CI

- [ ] commit انتشار مشخص و همهٔ jobهای CI روی همان commit سبز است (شامل گروه‌های آزمون، PostgreSQL، مهاجرت‌ها، بازیابی Windows/Linux).
- [ ] `npm ci`، `npm audit`، `npm run typecheck`، `npm run lint`، `npm test` و `npm run build:self-hosted` (یا `build:windows`) در محیط انتشار اجرا و ثبت شده‌اند. `npm run build` بدون `NITRO_PRESET` خروجی Vercel می‌سازد و برای میزبان خودی نیست.
- [ ] `node scripts/test-postgres-smoke.mjs` در job PostgreSQL پس از مهاجرت‌ها: تاریخچهٔ `_migrations` دقیقاً برابر فایل‌های نسخه است (فقط دیتابیس محلی موقت `shahoo_test`).
- [ ] `VITE_AUTH_ENABLED=false` در build و runtime؛ `npm run check:auth -- --dev-url <url>` فقط dev را با build بعدی مقایسه می‌کند، نه محیط نهایی را.
- [ ] browser smoke، E2E کامل مشتری/مدیر (سفارش، رسید، مجوزها) و ممیزی دسترس‌پذیری (صفحه‌کلید، screen reader، موبایل) اجرا و ثبت شده‌اند.

Readiness نسخهٔ جدید صرفاً تست اتصال نیست: ledger باید دقیقاً با root migrationهای همان build برابر باشد و SELECT ستون‌های لازم کوپن/صف پیامک/تحویل هشدار مجاز باشد. در PostgreSQL این بررسی فقط‌خواندنی است و migration اجرا نمی‌کند. پاسخ 200 گواه سلامت همهٔ داده‌ها، constraintها یا سرویس‌های خارجی نیست. ledger قدیمی یا جدیدتر از build، ستون مفقود و مجوز ناکافی 503 عمومی می‌دهند. rollback کد را با ledger مقصد پیشاپیش آزمایش کنید؛ گیت را دور نزنید.

## فاز ۲: دیتابیس

- [ ] PostgreSQL 16 فقط روی loopback/شبکهٔ داخلی؛ پورت 5432 بسته است. `DATABASE_URL` به دیتابیس Preview/دمو/آزمایشی اشاره نمی‌کند.
- [ ] نقش‌ها طبق [مدل نقش](SELF_HOSTING_ARCHITECTURE.md#5-database-role-separation): مالک NOLOGIN، نقش runtime فقط DML، اعتبارنامهٔ مدیر به app/worker نمی‌رسد.
- [ ] پیش از ارتقای دادهٔ موجود: بکاپ معتبر، توقف نویسندگان و شمارش preflight مایگریشن `0024` ([runbook §8](BACKUP_RESTORE_RUNBOOK.md#8-migration-and-ledger-checks)) صفر است.
- [ ] همهٔ مایگریشن‌های ریشهٔ نسخه (فعلاً `0002` تا `0026`) با روال محافظت‌شده اعمال شده‌اند (ویندوز `migrate-db.ps1`؛ Docker سرویس `migrate`). پیام `0024 preflight blocked` یعنی توقف و طرح اصلاح دادهٔ مصوب مالک؛ مایگریشن ویرایش نشود.
- [ ] پس از اجرا: فهرست `_migrations`، وجود CHECKهای `0024`، triggerهای `audit_logs` و دسترسی فقط SELECT/INSERT نقش runtime روی `audit_logs` ثبت شده است ([بررسی‌های §6](BACKUP_RESTORE_RUNBOOK.md#6-post-restore-checks)).

## فاز ۳: میزبان

- [ ] ویندوز: ترتیب [Fast path](WINDOWS_SERVER_DEPLOYMENT.md#1-fast-path--fresh-vps-in-this-order) روی میزبان مجاز اجرا شده؛ کد خروج `create-database.ps1` و `migrate-db.ps1`، فهرست `_migrations` تا `0026` و پاک‌شدن متغیرهای اعتبارنامه از فرآیند ثبت شده است (این اسکریپت‌ها هنوز روی Windows اجرا نشده‌اند).
- [ ] Docker: `docker compose config` با `.env` تازه، build ایمیج با `node-server`، سلامت `db`/`app`/`worker` و آمادگی `/api/health?type=ready`.
- [ ] worker یک چرخهٔ موفق دارد، در توقف timeout می‌شود و پس از خطا دوباره اجرا می‌شود؛ heartbeat توسط پایش دیده می‌شود.
- [ ] ویندوز: سرویس‌ها و تسک‌ها با هویت‌های اختصاصی اجرا می‌شوند (نه SYSTEM)، ACLها و یک reboot واقعی بررسی شده‌اند.
- [ ] گواهی HTTPS برای `organicshahoo.ir` و `www.organicshahoo.ir` صادر و تمدید آن بررسی شده است. فقط در مسیر قدیمی IIS: ریدایرکت 301 و HSTS فقط روی TLS از `web.config` روی همان میزبان تأیید شده است.
- [ ] دیسک آزاد کافی (حداقل ۲۰ گیگابایت) و پایش سلامت (`monitor-health`) فعال؛ هشدار تلگرام/بله با پیام آزمایشی تحویل شده است.
- [ ] ساعت سرور همگام است.

## فاز ۴: امنیت

- [ ] کوکی‌ها `HttpOnly`، `Secure` و `SameSite=Lax` هستند؛ هدرهای امنیتی و HSTS پشت proxy واقعی دیده می‌شوند.
- [ ] `SHAHOO_TRUST_PROXY=1` فقط پشت proxy که `X-Forwarded-For` را بازنویسی می‌کند؛ آزمون جعل هدر روی میزبان.
- [ ] rate limit مسیرهای OTP، ورود مدیر، checkout، رزرو موجودی، جستجو و رسانه در Staging با دادهٔ ساختگی آزموده شده است.
- [ ] هیچ secret در frontend، لاگ عمومی یا مخزن نیست؛ `SEED_DEMO`، `ECHO_OTP`، `ALLOW_MOCK_*` و `ALLOW_DEV_CSP` روی سرور خالی‌اند.
- [ ] مسیر DNS/CDN، سیاست WAF و DDoS مستند یا با پذیرش ریسک مالک به تعویق افتاده است؛ آزمون بار فقط روی Staging.
- [ ] مالک وضعیت revoke/rotate اعتبارنامه‌های قدیمی پیش‌نمایش را تأیید کرده است.

## فاز ۵: درگاه پرداخت و پیامک

- [ ] تا آزمون sandbox و قرارداد، همهٔ providerها خاموش‌اند ([PAYMENT_AND_SMS_INTEGRATION.md](PAYMENT_AND_SMS_INTEGRATION.md)).
- [ ] PayPing (در صورت انتخاب): واحد مبلغ با پذیرنده تأیید، `PAYPING_RETURN_URL` دقیقاً `<APP_URL>/api/payment/payping/callback`، callback تکراری و تأیید سروربه‌سرور آزموده شده ([چک‌لیست PayPing](PAYMENT_AND_SMS_INTEGRATION.md)).
- [ ] زرین‌پال/زیبال (در صورت انتخاب): آزمون sandbox، callback `<APP_URL>/api/payment/gateway/<provider>/callback`، تطبیق نتیجهٔ نامعلوم توسط worker و gating (`PAYMENT_LIVE=1`، `NODE_ENV=production`، `APP_URL` از نوع HTTPS) ثبت شده است.
- [ ] درگاه آزمایشی `sandbox` (`PAYMENT_SANDBOX_*`) پیش از بازگشایی خاموش است.
- [ ] پیامک: قالب‌ها در پنل تأیید، OTP در کمتر از ۱۰ ثانیه تحویل و در صورت `SMS_ORDER_NOTIFICATIONS=1` تحویل یک پیامک ساختگی از `sms_outbox` توسط worker ثبت شده است.
- [ ] ویندوز: پس از هر تغییر کلید، `prepare-identities.ps1 -Apply` اجرا شده؛ `.env.worker` فقط کلیدهای مجاز را دارد (بدون چاپ مقدار) و لاگ worker سطر `gateway reconciliation` را نشان می‌دهد.

## فاز ۶: بکاپ و تمرین بازیابی

- [ ] بکاپ دیتابیس و رسانه به‌صورت زمان‌بندی‌شده ساخته و با `pg_restore --list` معتبر می‌شود؛ کپی خارج از سرور وجود دارد.
- [ ] تمرین بازیابی روی زیرساخت یکبارمصرف و سپس میزبان هدف ([runbook §9](BACKUP_RESTORE_RUNBOOK.md#9-restore-drill-on-disposable-infrastructure)): نسخهٔ سیستم و Node، شناسهٔ بکاپ، زمان بازیابی، سلامت app و worker، دسترسی رسانه و همهٔ بررسی‌های پس از بازیابی ثبت شده است.
- [ ] پس از بازیابی ویندوز، مجوز UPDATE/DELETE نقش runtime روی `audit_logs` حذف شده است (شکاف شناخته‌شده، [runbook §5](BACKUP_RESTORE_RUNBOOK.md#5-append-only-audit_logs-and-restore)).
- [ ] رمزنگاری بکاپ، مقصد off-site و WAL/PITR پیکربندی و آزموده شده یا مالک صریحاً به تعویق انداخته است.

## فاز ۷: بازگشایی

**آمادگی فروشگاه**

- [ ] لوگوها در هدر و فاکتور درست نمایش داده می‌شوند؛ نام برند، شعار، تلفن پشتیبانی و نشانی در CMS ثبت است.
- [ ] صفحات درباره، تماس، شرایط، بازگرداندن کالا و حریم خصوصی منتشر و از نظر حقوقی بازبینی شده‌اند؛ مالکیت یا مجوز لوگو، تصاویر و متن‌ها و تصمیم مجوز مخزن/SBOM ثبت است.
- [ ] نشانی، کد پستی و تلفن فرستنده و روش‌های ارسال، هزینه و زمان تحویل تنظیم شده‌اند.
- [ ] قیمت‌ها به ریال ذخیره و به تومان با ارقام فارسی نمایش داده می‌شوند؛ موجودی واقعی ثبت شده است.
- [ ] فاکتور (۱ قلم و بیش از ۱۰ قلم)، خروجی PNG/XLSX، برچسب پستی ۱۰×۱۵ و A4 و فرم انبار آزموده شده‌اند.
- [ ] رزرو موجودی: کاربر واردشده ۲۴ ساعت؛ مهمان پیش‌فرض ۶۰ دقیقه (`SHAHOO_GUEST_HOLD_MINUTES` بین ۱ تا ۱۴۴۰)؛ `SHAHOO_GUEST_CHECKOUT_MODE=login-required` فقط سفارش مهمان جدید را می‌بندد. آزادسازی پس از موعد به اجرای موفق worker بستگی دارد (هر ۵ دقیقه، بدون تضمین زمان دقیق). آزمون انقضا فقط با دادهٔ ساختگی.
- [ ] خوراک ترب با قرارداد فعلی provider مقایسه شده است.

**سوییچ (Cutover)**

1. فقط پس از مجوز تغییر DNS، تأیید بکاپ/بازیابی و طرح بازگشت، DNS را تغییر دهید.
2. جریان سفارش، رسید و انقضا را با دادهٔ ساختگی و provider خاموش بررسی کنید؛ پرداخت واقعی فقط با مجوز و قرارداد جداگانه.
3. سفارش، پرداخت، لاگ مالی و audit آزمایشی را حذف یا بازنویسی نکنید. آزمایش در دیتابیس جدا انجام شود؛ اگر دادهٔ آزمایشی وارد دیتابیس مشترک شده، محیط را از بازگشایی خارج کنید تا مالک طرح جداسازی غیرمخرب را تأیید کند. هیچ دستور پاک‌سازی عمومی وجود ندارد.

**بازگشت اضطراری (Rollback)**

1. رخداد و پرداخت‌های نامطمئن را ثبت کنید. تغییر DNS به‌تنهایی نویسندگان قدیمی را متوقف نمی‌کند.
2. برنامه حالت نگهداری ندارد؛ `login-required` یا خاموش‌کردن درگاه همهٔ سفارش‌ها را متوقف نمی‌کند. برای توقف نوشتن، app و worker/تسک‌ها را متوقف کنید ([ارتقا و بازگشت ویندوز](WINDOWS_SERVER_DEPLOYMENT.md#9-upgrade-and-rollback)، [بازیابی](BACKUP_RESTORE_RUNBOOK.md)). در این حالت callback درگاه هم پاسخ نمی‌گیرد؛ پاسخ 503 تضمین نمی‌شود.
3. روی محیط یکبارمصرف تأیید کنید که همهٔ process/container/taskهای نویسنده متوقف‌اند و درخواست نوشتن checkout پذیرفته نمی‌شود؛ GET صفحه یا health کافی نیست.
4. وضعیت مالی را از خطای HTTP نتیجه نگیرید؛ پس از بازیابی، نتیجه‌های نامطمئن را طبق [چک‌لیست PayPing](PAYMENT_AND_SMS_INTEGRATION.md) و پنل درگاه تطبیق دهید.
5. لاگ‌ها: ویندوز `logs\app\service-stderr.log` و `logs\monitor\health-monitor.log`؛ Docker `docker compose logs`. پس از شکست جایگزینی داده، app و worker تا سلامت کد، ledger، دسترسی‌ها و رسانه متوقف بمانند.

## فاز ۸: پس از بازگشایی

- [ ] ۲۴ ساعت اول: هشدارها، heartbeat worker، خطاهای `service-stderr`، صف `sms_outbox` و تلاش‌های پرداخت با `reconciliation_required` پایش شده‌اند.
- [ ] اولین بکاپ شبانهٔ پس از بازگشایی معتبر و به خارج از سرور منتقل شده است.
- [ ] تمدید گواهی HTTPS و انقضای تسک‌های تکرارشوندهٔ ویندوز (۳۶۵۰ روز) در تقویم عملیات ثبت است.
- [ ] موارد تعویق‌یافته با تاریخ در issue پیگیری می‌شوند.

## قالب جدول شواهد

برای هر انتشار یک نسخه پر کنید؛ نتیجهٔ قدیمی را کپی نکنید.

| دسته | فرمان / روش | محیط و commit | نتیجه (PASS/FAIL/NOT EXECUTED) | مدرک | محدودیت |
|---|---|---|---|---|---|
| نصب | `npm ci` | | | | |
| dependency audit | `npm audit --json` | | | | |
| TypeScript / lint | `npm run typecheck` / `npm run lint` | | | | |
| آزمون‌ها | `npm test` (اسکریپت، برنامه، دیتابیس) | | | | PGlite اثبات PostgreSQL نیست |
| build | `npm run build:self-hosted` / `build:windows` | | | | |
| auth | `npm run check:auth` | | | | |
| مرورگر | smoke، E2E، دسترس‌پذیری | | | | |
| PostgreSQL | مهاجرت تا `0026` و بررسی‌های §6 runbook | | | | |
| بکاپ/بازیابی | تمرین runbook §9 | | | | |
| میزبان | نصب، HTTPS، reboot، پایش | | | | |
| providerها | sandbox هر درگاه/پیامک فعال | | | | |
