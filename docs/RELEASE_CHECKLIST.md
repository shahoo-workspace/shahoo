# چک‌لیست نهایی انتشار و بازگشایی فروشگاه شاهو (Release & Go-Live Checklist)

این چک‌لیست رسمی باید قبل از معرفی عمومی وب‌سایت `organicshahoo.ir` و شروع فروش تجاری توسط مالک و تیم فنی گام‌به‌گام بررسی و تیک زده شود. خود این سند مجوز اجرای تغییر DNS، استقرار، مهاجرت یا آزمایش پرداخت واقعی نیست؛ هر عملیات زنده به دامنهٔ مصوب، پنجرهٔ تغییر و مجوز مربوط نیاز دارد.

نسخهٔ خودمیزبان در PR #11 ادغام شده است. شواهد فعلی و موارد باز را در گزارش وضعیت و milestone انتشار دنبال کنید. [گزارش جامع پروژه](PROJECT_MASTER_REPORT.md) · [Milestone](https://github.com/shahoo-workspace/shahoo/milestone/1)

---

## فاز ۱: زیرساخت، سرور و پایداری داده (Infrastructure Gates)

- [ ] **دیتابیس اصلی پروداکشن:** PostgreSQL 16 روی سرور مستقل راه‌اندازی شده و اجرای بدون خطای مایگریشن‌ها تا `0019` طبق دامنهٔ ارتقای `0016` به `0019` در [مسئلهٔ #13](https://github.com/shahoo-workspace/shahoo/issues/13) تأیید شده است. این شماره هدف همان ارتقا است؛ فهرست مایگریشن‌های مخزن و شواهد اجرای آن‌ها در [گزارش جامع پروژه](PROJECT_MASTER_REPORT.md#current-verification-status) جداگانه ثبت شده‌اند.
- [ ] **عدم اتصال به دیتابیس تست:** متغیر `DATABASE_URL` به هیچ عنوان به دیتابیس‌های Preview یا دمو متصل نیست.
- [ ] **تست بکاپ‌گیری خودکار:** اسکریپت `backup-db.ps1` (یا نسخه لینوکس) یک فایل دامپ فشرده سالم تولید کرده و در تسک‌های زمان‌بندی‌شده ثبت شده است.
- [ ] **تست آزمایشی بازیابی (Restore Drill):** بازگردانی آخرین نسخه بکاپ روی یک دیتابیس آزمایشی با موفقیت تست شده است.
- [ ] **فضای دیسک و مانیتورینگ:** درایو سرور حداقل ۲۰ گیگابایت فضای خالی دارد و اسکریپت `monitor-health.ps1` در حال اجراست.
- [ ] **گواهی SSL امن:** گواهی HTTPS برای دامنه‌های `organicshahoo.ir` و `www.organicshahoo.ir` صادر و فعال است.

---

## فاز ۲: هویت بصری، محتوا و تنظیمات فروشگاه (Brand & Content Gates)

- [ ] **لوگوهای رسمی:** لوگوی اصلی با پس‌زمینه کرم در شل/هدر و لوگوی مینیمال در فاکتور بدون دفرمگی نمایش داده می‌شوند.
- [ ] **تنظیمات کانونیکال برند:** نام برند، شعار، شماره تماس پشتیبانی و نشانی فروشگاه در پنل مدیریت CMS ذخیره شده است.
- [ ] **صفحات قانونی و سیاست‌ها:** صفحه «درباره ما»، «تماس با ما»، «شرایط بازگرداندن کالا» و «حریم خصوصی» منتشر شده‌اند.
- [ ] **اطلاعات تماس فرستنده:** مشخصات کامل نشانی فرستنده، کد پستی و تلفن در بخش تنظیمات ارسال تکمیل شده است.

---

## فاز ۳: کاتالوگ، قیمت‌گذاری و انبارداری (Catalog & Inventory Gates)

- [ ] **واحد قیمت‌ها:** قیمت کالاها در دیتابیس به ریال ذخیره شده و در تمامی بخش‌های سایت به تومان با جداکننده سه رقمی و اعداد فارسی نمایش داده می‌شود.
- [ ] **موجودی انبار:** موجودی واقعی روغن‌های خالص، کره‌ها و محصولات گیاهی در پنل ثبت شده است.
- [ ] **تست انقضای رزرو سفارش:** زمان `holdUntil` همان سفارش و سیاست مؤثر ثبت شود. رزرو سفارش کاربر واردشده ۲۴ ساعت است؛ مهمان نیز به‌طور پیش‌فرض ۱۴۴۰ دقیقه دارد و فقط با تنظیم معتبر `SHAHOO_GUEST_HOLD_MINUTES` بین ۱ تا ۱۴۴۰ دقیقه تغییر می‌کند. در حالت `SHAHOO_GUEST_CHECKOUT_MODE=login-required` سفارش مهمان جدید پذیرفته نمی‌شود؛ این تنظیم توقف همهٔ سفارش‌ها نیست. پس از موعد، اجرای موفق worker و تأخیر زمان‌بندی/بازیابی آن هم لازم است؛ ادعای آزادسازی تضمینی در ۱۵ دقیقه نکنید. انصراف از مرورگر به‌تنهایی لغو سفارش نیست. آزمون expiry/replay/رقابت فقط با دادهٔ ساختگی انجام شود؛ [#31](https://github.com/shahoo-workspace/shahoo/issues/31) و [سیاست مهمان](SECURITY_HARDENING.md#opt-in-guest-reservation-policy--issue-31-2026-12-03).

---

## فاز ۴: اسناد چاپی و بسته‌بندی (Sales Documents & Fulfillment)

- [ ] **چاپ فاکتور رسمی:** فاکتور فروش برای سفارش با ۱ قلم و با بیش از ۱۰ قلم در مرورگر چاپ شده و صفحه‌بندی آن بدون برش متن تأیید شده است.
- [ ] **خروجی‌های فاکتور:** دانلود خروجی PNG و خروجی اکسل (XLSX) فاکتور تست شده و فرمول‌ها و مبالغ با سفارش همخوانی دارند.
- [ ] **برچسب پستی:** چاپ برچسب سیاه‌وسفید در اندازه ۱۰×۱۵ و A4 تست شده و شامل کد پستی فرستنده و گیرنده و آدرس سایت `organicshahoo.ir` بدون بارکد جعلی است.
- [ ] **حواله انبارداری:** ثبت تعداد اقلام جمع‌آوری‌شده (Picked) و نام بازبین در فرم انبارداری تست شده است.

---

## فاز ۵: درگاه پرداخت و امنیت (Payment & Security Gates)

- [ ] **اتصال درگاه پی‌پینگ:** اعتبارسنجی سروربه‌سرور فعال بوده و بازگشت تکراری (Duplicate Callback) بررسی شده است.
- [ ] **ارسال پیامک کد ورود (OTP):** کد تأیید در کمتر از ۱۰ ثانیه به شماره موبایل کاربر ارسال و لاگین انجام می‌شود.
- [ ] **کوکی‌های امن:** کوکی‌ها دارای فلگ `HttpOnly`، `Secure` و `SameSite=Lax` هستند.
- [ ] **عدم افشای سکرت‌ها:** هیچ کلید محرمانه یا رمزی در کد فرانت‌اند یا لاگ‌های عمومی وجود ندارد.

---

## فاز ۶: روز بازگشایی و سناریوی بازگشت (Go-Live & Rollback Plan)

### سناریوی سوییچ به پروداکشن (Cutover):
1. فقط پس از مجوز تغییر DNS، تأیید بکاپ/بازیابی و طرح بازگشت، رکورد دامنه به مقصد مصوب تغییر کند؛ این مرحله در آزمایش محلی اجرا نمی‌شود.
2. پیش از بازگشایی، جریان سفارش/فاکتور/انقضا با محصول و دیتابیس ساختگی و provider غیرفعال بررسی شود. آزمون پرداخت واقعی فقط با مجوز و قرارداد جداگانهٔ provider انجام می‌شود؛ مبلغ نمونه یا موفقیت mock مجوز تراکنش بانکی نیست.
3. سفارش‌ها، پرداخت‌ها، لاگ‌های مالی و audit دمو را صفر، حذف یا بازنویسی نکنید. آزمایش‌ها در دیتابیس مستقل نگهداری شوند؛ انتشار از محیط تمیز با تنظیمات و دادهٔ واقعیِ مصوب انجام شود. اگر دادهٔ آزمایشی قبلاً وارد دیتابیس مشترک شده، آن را حفظ و محیط را از بازگشایی خارج کنید تا مالک طرح جداسازی/آرشیو غیرمخرب و وابستگی‌های مالی/انبار را بررسی و تأیید کند. هیچ دستور پاک‌سازی عمومی برای دیتابیس زنده وجود ندارد.

### سناریوی بازگشت اضطراری (Rollback Plan):
در صورت بروز قطعی پیش‌بینی‌نشده در سرور جدید:
1. ابتدا رخداد و وضعیت نامطمئن پرداخت‌ها ثبت و مقصد بازیابیِ سازگار از نظر کد/دیتابیس/رسانه تأیید شود. DNS به‌تنهایی اتصال نویسندگان قبلی را متوقف نمی‌کند؛ تغییر آن فقط در طرح بازگشت مصوب انجام شود.
2. **توقف کنترل‌شدهٔ نویسندگان:** برنامه در حال حاضر حالت نگهداریِ سرورمحور با استثناهای مسیر ندارد؛ افزودن متغیر دلخواه، `login-required` یا خاموش‌کردن درگاه، توقف همهٔ سفارش‌ها را تضمین نمی‌کند. برای خودمیزبان از روش توقف app و worker/تسک‌های نویسنده در [راهنمای بازیابی](BACKUP_RESTORE_RUNBOOK.md) و [ترتیب توقف انتشار ویندوز](WINDOWS_SERVER_DEPLOYMENT.md#versioned-upgrades-and-rollback-on-a-rehearsal-host) استفاده کنید؛ نام و همهٔ instanceهای واقعی را پیش از عملیات تأیید کنید. این فرمان‌ها روی Vercel یا VPS ناشناخته قابل تعمیم نیستند. اگر کنترل توقف همهٔ نویسندگان تأیید نشده، بازگشایی مسدود می‌ماند.
3. در توقف کامل app، هیچ درخواست برنامه، checkout یا callback سرویس‌دهی نمی‌شود؛ با توقف worker نیز پردازش پس‌زمینه انجام نمی‌شود. وضعیت مالی از شکست HTTP نتیجه‌گیری نشود؛ evidence حفظ و نتیجهٔ نامطمئن پس از بازیابی طبق [چک‌لیست PayPing](PAYPING_CONFIGURATION_CHECKLIST.md) reconciliation شود. ادعای ادامهٔ callback یا صفحهٔ نگهداری با ۵۰۳ نداریم؛ پاسخ proxy ممکن است متفاوت باشد.
4. روی محیط disposable تأیید کنید همهٔ process/container/taskهای نویسنده متوقف‌اند، مسیر مستقیم و مسیر proxy به برنامه دسترسی موفق ندارند و یک درخواست نوشتن checkout با دادهٔ ساختگی پذیرفته نمی‌شود. فقط GET صفحهٔ checkout یا health برای اثبات توقف نوشتن کافی نیست. اتصال‌های در حال اجرا و deploymentهای قدیمی نیز باید در طرح توقف لحاظ شوند. آزمون نوشتن روی Production بخشی از این دستور نیست.
5. خطا را از لاگ‌های redactشده و مسیرهای واقعی تنظیم‌شده بررسی کنید؛ `logs/health-monitor.log` و `logs/service-stderr.log` تنها در نصب متناظر معتبرند. طبق runbook، پس از شکستِ جایگزینی داده، سرویس و worker متوقف می‌مانند؛ قبل از سلامت کد/ledger/دسترسی‌ها/رسانه آن‌ها را راه نیندازید.


## Self-hosted infrastructure gates — 2026-11-24

- [ ] `docker compose config` passes with a fresh, non-secret `.env`.
- [ ] Docker image builds with Nitro `node-server` preset.
- [ ] App container readiness endpoint passes against disposable PostgreSQL.
- [ ] Worker completes one cycle, times out safely when stalled, and restarts after failure.
- [ ] Caddy obtains and renews HTTPS certificates for the configured domain.
- [ ] Linux and Windows backup archives validate successfully.
- [ ] Full database and media restore drills pass on disposable infrastructure.
- [ ] Encrypted and off-site backups are configured and independently verified.
- [ ] WAL/PITR is configured and a point-in-time recovery drill passes, or the requirement is explicitly deferred by the owner.
- [ ] Monitoring checks app, database, worker, proxy, disk, backup freshness and alert delivery.
- [ ] PayPing and SMS.ir remain disabled until their separate provider checklists are signed off.
- [ ] Torob feed output is checked against the current provider contract before submission.
- [ ] CI, TypeScript, lint, all test groups, production build and browser/mobile checkout pass.


## فاز ۷: امنیت لبه، DDoS و حقوق توزیع (Edge Security & Legal Gates)

- [ ] **اعتبارنامه تاریخی:** Issue #33 به دستور مالک بسته شده است؛ این بسته‌شدن مدرک مستقل revoke/rotate در provider، بررسی لاگ استفاده یا تکمیل ارزیابی تاریخی نیست. شواهد مستقل باقی‌مانده باید جداگانه بررسی شوند؛ این چک‌لیست دستور بازکردن مجدد ایشو یا تکرار اسکن نیست و هیچ مقدار secret نباید درج شود.
- [ ] **WAF و DDoS:** مسیر DNS/CDN/proxy و مالک حفاظت مستند است؛ سیاست WAF/bot management و DDoS provider پیکربندی یا با پذیرش ریسک مالک به‌طور شفاف deferred شده است. Issue #35 باید شواهد و حدود را ثبت کند.
- [ ] **Rate limiting و abuse:** مسیرهای OTP، admin، checkout، stock hold، search، media و APIهای پرهزینه پوشش و در Staging با داده ساختگی آزموده شده‌اند؛ IP rotation و trusted proxy بررسی شده‌اند.
- [ ] **آزمون بار:** نتیجه آزمون محدود Staging و ظرفیت/آستانه هشدار ثبت شده است؛ هیچ تست حجمی روی Production اجرا نشده است.
- [ ] **تصمیم مجوز مخزن:** مالک/بازبین حقوقی نوع انتشار، صاحب حق و متن مجوز را تأیید کرده است؛ هیچ LICENSE حدسی اضافه نشده است.
- [ ] **SBOM و مجوزها:** فهرست dependencyهای مستقیم/غیرمستقیم، فونت‌ها، تصاویر و سایر دارایی‌ها از نسخه‌های واقعی تهیه و الزامات attribution/NOTICE بررسی شده‌اند.
- [ ] **دارایی‌های Grok/PWA:** scaffold نصب/PWA با دستور مالک از درخت فعال حذف و پس از merge نبودن ارجاع‌های runtime/build بررسی شده است؛ تاریخچه Git حذف نشده و یکپارچگی‌های جداگانه احراز هویت/میزبان باید در تصمیم توزیع مستند شوند.
- [ ] **حقوق محتوای SHAHOO:** مالکیت یا مجوز لوگوها، تصاویر محصول، متن‌ها، نقل‌قول‌های علمی و صفحات قانونی ثبت شده است.
- [ ] **بازبینی حقوقی:** شرایط استفاده، حریم خصوصی، بازگشت کالا و ادعاهای محصول با متخصص حقوقی واجد صلاحیت بازبینی شده‌اند.

پیگیری: [Issue #33](https://github.com/shahoo-workspace/shahoo/issues/33)، [Issue #35](https://github.com/shahoo-workspace/shahoo/issues/35)، [Issue #36](https://github.com/shahoo-workspace/shahoo/issues/36). وجود تیک در این چک‌لیست فقط پس از ثبت مدرک واقعی مجاز است.

## Release instruction reconciliation — Issue #99, 2026-12-05

This revision removes an unsupported maintenance-flag recipe; it does not introduce an application maintenance feature or authorize a host/provider operation. Existing server behavior has no new request/worker/callback exceptions. Full host quiescence denies every app request, including callbacks, and stops scheduled writers; unresolved financial outcomes must remain recoverable. A read-only landing page or DNS switch alone cannot prove checkout writes are fenced. A deployment-specific quiescence/callback recovery rehearsal remains a release gate under #16/#27, not a result of editing this checklist.

Preserve financial/demo history. No generic destructive cleanup or automatic archive operation is provided. Use separate synthetic environments; mixed live data requires an owner-reviewed non-destructive separation plan. Source policy: `src/server/commerce/pricing.ts`, `guest-checkout-limit.ts`, `checkout.ts` and `holds.ts`. The release target0019 remains the separate #13 upgrade scope; source migration inventory never proves live applied state. Local fixture evidence and current publication status are recorded in [the master report](PROJECT_MASTER_REPORT.md) and [Issue #99](https://github.com/shahoo-workspace/shahoo/issues/99). No release gate is checked merely by this documentation update.
