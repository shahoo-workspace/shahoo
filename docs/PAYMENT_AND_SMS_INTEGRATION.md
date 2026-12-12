# راهنمای پرداخت آنلاین و پیامک

مرجع درگاه‌ها (PayPing، زرین‌پال، زیبال، آزمایشی داخلی) و پنل‌های پیامک (SMS.ir، کاوه‌نگار، ملی‌پیامک، IPPanel/فراز). شواهد قبلی: تاریخچهٔ git (پیش از یکپارچه‌سازی 2026-12-06).

**وضعیت:** هیچ سرویس واقعی وصل نشده؛ همه‌چیز پیش‌فرض خاموش و فقط با env روشن می‌شود؛ فعال‌سازی واقعی فقط با تأیید صریح مالک.

## ۱. قواعد ایمنی

- مبلغ فقط در سرور و به ریال صحیح (IRR). callback مرورگر مدرک نیست؛ فقط `verify` سرور با همان مبلغ و کد سفارش را پرداخت‌شده می‌کند.
- هر سفارش حداکثر یک تلاش فعال دارد (ایندکس یکتای جزئی)؛ کلیک دوباره همان را ادامه می‌دهد.
- timeout، خطای شبکه، 5xx/408/429، پاسخ نامفهوم یا کد ناشناخته هرگز `failed` نمی‌شود؛ `provider_outcome_unknown` + `reconciliation_required` می‌گیرد.
- فقط کد مستند «پرداخت نشد» `failed` می‌کند: زرین‌پال `-51`، زیبال `202`، رد امضاشدهٔ درگاه آزمایشی. PayPing هنوز کد ردِ قطعی ندارد.
- تنظیم ناقص = پرداخت آنلاین خاموش، بدون fallback به درگاه دیگر. کلیدها فقط سمت سرور.
- `refund_recorded` / `partial_refund_recorded` فقط ثبت دفتری است، نه برگشت پول بانکی. mock هم sandbox واقعی نیست.
- پیامک: پذیرش API یعنی تحویل به گوشی نیست؛ ارسال نامعلوم تکرار نمی‌شود.

## ۲. معماری پرداخت و متغیرها

کد: `src/server/payments/` (`gateways/`، `gateway-lifecycle.ts`، `payping*.ts`، `cancellation.ts`، `reversal.ts`، `reconciliation.ts`، `api.ts`)، `src/server/notify/` (هشدار)، worker `scripts/release-expired-holds.mjs`. فروشگاه همیشه `startOnlinePaymentFn` را صدا می‌زند که بسته به `PAYMENT_PROVIDER` به PayPing یا مسیر عمومی (فقط مشتری واردشده) می‌رود.

| متغیر | توضیح |
| --- | --- |
| `PAYMENT_PROVIDER` | `payping` / `zarinpal` / `zibal` / `sandbox`؛ خالی = فقط سفارش پرداخت‌نشده |
| `PAYMENT_LIVE=1` | پول واقعی زرین‌پال/زیبال، فقط با `NODE_ENV=production` |
| `APP_URL` | پایهٔ callback عمومی؛ HTTPS برای درگاه واقعی (HTTP فقط sandbox/localhost) |
| `ZARINPAL_MERCHANT_ID` / `ZARINPAL_SANDBOX=1` | ۳۶ کاراکتر هگز/`-`؛ sandbox بدون `PAYMENT_LIVE` |
| `ZIBAL_MERCHANT` | ۴–۶۴ کاراکتر `[A-Za-z0-9_-]`؛ `zibal` = sandbox (بدون `PAYMENT_LIVE`) |
| `PAYMENT_SANDBOX_SECRET` | ≥ ۳۲ کاراکتر تصادفی (کلید HMAC درگاه آزمایشی) |
| `PAYMENT_SANDBOX_ALLOW_PRODUCTION=1` | درگاه آزمایشی با `NODE_ENV=production`؛ فقط دورهٔ تست |
| `PAYPING_API_KEY` / `PAYPING_RETURN_URL` | توکن؛ آدرس HTTPS دقیقاً `<APP_URL>/api/payment/payping/callback` |
| `PAYPING_LIVE=1` | گیت PayPing (نه `PAYMENT_LIVE`)، با `NODE_ENV=production` و `PAYMENT_PROVIDER=payping` |
| `PAYPING_CANCEL_ENABLED=1` / `PAYPING_REVERSAL_ENABLED=1` | گیت‌های جداگانهٔ ابطال و برگشت وجه، پیش‌فرض خاموش (۵.۱) |
| `SHAHOO_OPS_ALERT_WEBHOOK_ENABLED` / `_URL` / `_KEY` | هشدار عملیاتی، پیش‌فرض خاموش (۳.۵) |

| | مسیر عمومی | PayPing |
| --- | --- | --- |
| callback | `GET`/`POST` `/api/payment/gateway/<key>/callback`، form یا JSON ≤ ۱۶ KB؛ بعد از verify `303` به `/order/<code>` | فقط `POST` `/api/payment/payping/callback` (form با `status`، `errorCode`، JSON در `data`)؛ `303` فقط اگر `text/html` بر JSON ترجیح داشته باشد، وگرنه JSON `200/202`؛ درخواست خراب هرگز redirect نمی‌شود |
| مبلغ | ریال (زرین‌پال `currency: "IRR"`)، بازهٔ ۱٬۰۰۰ تا ۵٬۰۰۰٬۰۰۰٬۰۰۰ | تومان = ریال ÷ ۱۰؛ ریال مضرب ۱۰ |
| مهلت | ۱۰ ثانیه، بدون redirect | ۸ ثانیه |

پاسخ callback `no-store`/`no-referrer`/`nosniff` است و چیزی به آدرس بازگشت اضافه نمی‌شود. با تغییر `PAYMENT_PROVIDER`، تلاش‌های نیمه‌کارهٔ درگاه قبلی تا وقتی کلیدهایش در env است کار می‌کنند؛ بدون کلید، callback آن `404` و worker ردش می‌کند.

## ۳. ماشین وضعیت تلاش پرداخت

- **فعال** (مانع تلاش جدید و لغو): `initiated`، `redirect_pending`، `provider_outcome_unknown`، `provider_verified`، `local_settlement_pending`، `settling`، `manual_review`.
- **پایانی:** `settled`؛ و `failed`/`cancelled`/`expired` فقط بدون پرچم تطبیق یا مرجع تأییدشده. `awaiting_verification` وضعیت این جدول نیست.

### ۳.۱ مسیر PayPing

| از | رویداد | به | نکته |
| --- | --- | --- | --- |
| `initiated` | ساخت موفق / خطا یا timeout | `redirect_pending` / `provider_outcome_unknown` | ساخت تکرار نمی‌شود |
| `redirect_pending` | callback معتبر + verify موفق | `provider_verified` | فقط POST، تطبیق شناسه و مبلغ |
| `redirect_pending` | verify با 202/502/غیرتأییدی/خراب/timeout/عدم تطبیق | `provider_outcome_unknown` | مرجع callback ذخیره؛ verify مجدد با همان کد |
| `redirect_pending` | مهلت محلی گذشته (worker) | `provider_outcome_unknown` | بدون تماس با PayPing؛ جای فعال آزاد نمی‌شود |
| `provider_outcome_unknown` | بررسی مدیر (`orders.write` + یادداشت) | `manual_review` | فعال می‌ماند |
| `provider_outcome_unknown` / `manual_review` | verify مجدد موفق | `provider_verified` | همان کد، clientRefId، مبلغ، مرجع |
| `provider_verified` | تسویه | `settling` ← `settled`؛ خطا یا lease پنج‌دقیقه‌ای ← `local_settlement_pending` | تلاش مجدد با همان کلید |
| `manual_review` | تلاش جدید مشتری | رد | اقدام مدیر پرداخت نامعلوم را لغو نمی‌کند |
| `redirect_pending`/`provider_outcome_unknown`/`manual_review` | ابطال استفاده‌نشده (۵.۱) | `manual_review` با claim ← `cancelled`/`expired` | نامعلوم فعال می‌ماند |
| `local_settlement_pending` | برگشت وجه (۵.۱) | `manual_review` + `reconciliation_required` | |
| `failed`/`cancelled`/`expired` | callback مثبت دیرهنگام | بدون تغییر + `reconciliation_required` | باز یا تسویه نمی‌شود؛ مانع تلاش جدید |

### ۳.۲ مسیر عمومی (زرین‌پال / زیبال / آزمایشی)

| از | رویداد | به | نکته |
| --- | --- | --- | --- |
| `initiated` | کد گرفته شد / کد آمد ولی hold منقضی شد | `redirect_pending` / `expired` | همان کلید تلاش منقضی‌نشده را ادامه می‌دهد |
| `initiated` | ساخت رد/timeout/خطا | `failed` | **فرق با PayPing:** لینکی به مرورگر نرسیده، پس بدون تطبیق بسته می‌شود |
| `redirect_pending`/`provider_outcome_unknown`/`manual_review` | verify تأیید و مبلغ برابر | `provider_verified` ← `settling` ← `settled` | lease و `local_settlement_pending` مثل PayPing |
| همان | نتیجهٔ مستند «پرداخت نشد» | `failed` | audit `payment.failed`؛ جای فعال آزاد |
| همان | خطای موقت، کد ناشناخته، امضای نامعتبر، مبلغ متفاوت (`gateway_amount_mismatch`) | `provider_outcome_unknown` + `reconciliation_required` | بدون تسویه |
| `failed`/`cancelled`/`expired` | verify بعدی پرداخت را تأیید کرد | `provider_verified` + `reconciliation_required`، سپس تسویه | **فرق با PayPing.** اگر تلاش دیگری جای فعال را دارد، پایانی می‌ماند با `late_verified:<ref>` |

### ۳.۳ worker و بازیابی مدیر

ترتیب هر اجرا: آزادسازی hold منقضی ← تا ۱۰۰ تلاش PayPing با مهلت گذشته به `provider_outcome_unknown` ← `reconcileGatewayAttempts` ← ثبت تشخیص تطبیق و هشدار webhook ← ارسال صف پیامک.

`reconcileGatewayAttempts`: تا ۲۰ تلاش عمومی که ۱ دقیقه دست نخورده‌اند: تسویهٔ دوبارهٔ `provider_verified`/`local_settlement_pending`؛ verify دوبارهٔ `provider_outcome_unknown` (زرین‌پال/زیبال)؛ `redirect_pending` گذشته از hold + ۲۰ دقیقه: verify (زرین‌پال/زیبال) یا `expired` (آزمایشی). آزمایشیِ `provider_outcome_unknown` تکرار نمی‌شود.

مدیر با `orders.write` در پنل بازیابی پرداخت: verify مجدد (زرین‌پال/زیبال؛ PayPing با شناسهٔ ذخیره‌شده) و تلاش مجدد تسویه.

**لغو سفارش:** هر دو مسیر لغو مدیر — `cancelUnpaidOrder` (`src/server/offers/admin.ts`) و تغییر وضعیت عمومی `moveOrderStatus` (`src/server/commerce/fulfillment.ts`) — سفارش را قفل و در صورت هر تلاش فعال (`ACTIVE_PAYMENT_ATTEMPT_STATES` در `src/server/payments/attempt-states.ts`) رد می‌کنند؛ اول تلاش را حل کنید.

### ۳.۴ صف استثنای مالی و روال اپراتور

در `/admin/orders` برای مدیر با **هر دو** `orders.read` و `orders.write`: جست‌وجو با کد سفارش یا شناسهٔ تلاش، ۲۰ ردیف/صفحه تا ۵۰۰ صفحه؛ بدون اطلاعات تماس، مرجع درگاه یا خطای خام. شامل پرچم تطبیق، نامعلوم، `manual_review`، تأییدشدهٔ تسویه‌نشده، lease بالای ۵ دقیقه و redirect منقضی. صف چیزی را تغییر نمی‌دهد؛ تلاش تسویه‌شده خودش خارج می‌شود. worker هر اجرا ≤ ۱۰۰ نامزد را بررسی و برای هر تلاش یک تشخیص «جدید» و یک «قدیمی» (۳۰ دقیقه از ایجاد) در `ops_diagnostics` ثبت می‌کند (رکورد داخلی، نه هشدار تحویل‌شده).

روال (مدیر مسئول با `orders.write` به تعیین مالک):
1. شواهد پنل پذیرنده را با تلاش، مبلغ و مرجع مقایسه کنید (جزئیات خصوصی فقط در سابقهٔ محافظت‌شده). callback، timeout یا ردیف دفتر مدرک بانکی نیست.
2. نامعلوم: تلاش مسدود بماند؛ verify مجدد فقط با شناسهٔ ذخیره‌شده، وگرنه پیگیری با درگاه. پرداخت جایگزین یا تغییر دستی/SQL ممنوع.
3. تأییدشده + کمبود موجودی: موجودی یا راه‌حل ارسال را تأیید و «تلاش مجدد تسویهٔ محلی» بزنید (بدون تماس با درگاه و کسر دوباره). موجودی جعلی نسازید.
4. برگشت پول واقعی فقط از فرایند مجاز درگاه (PayPing: ۵.۱).
5. بستن پرونده وقتی شواهد، سفارش/موجودی و راه‌حل مالی بخوانند؛ تاریخچه حذف نشود.

### ۳.۵ هشدار عملیاتی (webhook اختیاری، migration `0022`)

- روشن: `SHAHOO_OPS_ALERT_WEBHOOK_ENABLED=1`، `NODE_ENV=production`، `_URL` HTTPS بدون credential/query/fragment، `_KEY` ۳۲–۱۲۸ کاراکتر `[A-Za-z0-9_-]`؛ نامعتبر fail-closed. هر محیط مقصد و کلید جدا. پیش از روشن کردن گیرنده، همگامی ساعت، زمان‌بندی worker و دریافت اپراتور تأیید شود.
- payload: `version: 1`، `event: "payment.reconciliation"`، `id`، `stage` (`new`/`aged`)، `attemptId`، `occurredAt` (UTC)؛ بدون داده شخصی یا مالی.
- هدرها: `x-shahoo-event-id`، `x-shahoo-timestamp` (ثانیهٔ Unix)، `x-shahoo-signature: v1=<hex HMAC-SHA256(timestamp + "." + بایت‌های دقیق بدنه)>` با خود رشتهٔ کلید (UTF-8، بدون base64-decode).
- گیرنده: امضا را timing-safe بررسی، timestamp خارج از ~۵ دقیقه را رد، event id را پایدار dedupe و **فقط پس از پذیرش پایدار `204`** بدهد؛ پاسخ دیگر تأییدنشده است و ارسال تکراری ممکن است.
- هر اجرا ۲۰ مورد به صف و ۵ ارسال؛ مهلت ۲ ثانیه، lease ۱۵ ثانیه، ۵ تلاش با فاصلهٔ ۵/۱۰/۲۰/۴۰ دقیقه، سپس dead-letter و تشخیص `payment.alert_delivery` در فید مدیر. پروندهٔ حل‌شده ارسال معوقش لغو می‌شود.
- تغییر مقصد/کلید با رویداد معلق: توقف worker و انتقال dedupe گیرنده. rollback: خاموش کردن؛ outbox و audit حفظ شوند.

### ۳.۶ شکاف‌های شناخته‌شده

- PayPing: فهرست کدهای رد تأیید نشده؛ واحد مبلغ `/v3/report` مبهم (IRR در schema، تومان در overview)؛ refund عمومی درگاه پیاده نشده.

## ۴. سناریوی تست (بدون پول)

1. `.env`: `PAYMENT_PROVIDER=sandbox`، `PAYMENT_SANDBOX_SECRET` تصادفی (`node -e "console.log(crypto.randomBytes(32).toString('hex'))"`)، `PAYMENT_SANDBOX_ALLOW_PRODUCTION=1`.
2. ویندوز: `prepare-identities.ps1` را دوباره اجرا و سرویس را ری‌استارت کنید؛ گزینهٔ «پرداخت آنلاین با درگاه آزمایشی» ظاهر می‌شود.
3. با حساب مشتری سفارش ثبت کنید؛ به `/payment/sandbox/<code>` می‌روید.
4. در همان مرورگر با مدیر دارای `orders.write` وارد شوید، صفحه را تازه و «پرداخت موفق» یا «ناموفق» را بزنید.
5. انتظار: سفارش پرداخت‌شده، موجودی کسر، ردیف در `payments`؛ در ناموفق، پرداخت دوباره ممکن. صفحهٔ رهاشده پس از hold + ۲۰ دقیقه `expired` می‌شود.
6. **پس از تست:** `PAYMENT_PROVIDER` خالی یا درگاه واقعی، و `PAYMENT_SANDBOX_ALLOW_PRODUCTION=0`.

<a id="isolated-commerce-browser"></a>

### ۴.۱ آزمایش مرورگری مستقل و بدون ارائه‌دهنده

در checkout آزمایشگاهی تمیز (بدون فایل `.env*` واقعی) اجرا کنید:

```sh
node --test scripts/commerce-browser.test.mjs
node scripts/commerce.browser.mjs
```

Playwright و browser متناظر lockfile باید از قبل موجود باشند؛ در Linux می‌توان برای استفاده از Chromium موجود، `CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium` را فقط برای همین فرمان تعیین کرد. روی Windows CI از همان browser نصب‌شدهٔ مرحلهٔ smoke استفاده می‌شود. تنظیمات یا فایل env سرور واقعی را برای عبور از guard حذف/جابجا نکنید؛ checkout جداگانه بسازید.

این فرمان محیط Production و آرگومان URL/DB/خروجی دلخواه را رد می‌کند؛ فرزند تمیز، بدون اعتبارنامه یا DB/provider موروثی، Vite را فقط روی `127.0.0.1` و پورت تصادفی با PGlite حافظه‌ای اجرا می‌کند. حساب، session مشتری، مدیر و کلید sandbox همگی fixture مصنوعی‌اند؛ ورود مدیر از UI واقعی انجام می‌شود، ولی ورود OTP مشتری آزموده نمی‌شود. فقط sandbox داخلی روشن است؛ SMS، ارسال بیرونی، دانشنامه و storage بیرونی خاموش‌اند. شبکهٔ HTTP/WebSocket مرورگر و fetch سرور به همان origin آزمایش محدود و service worker مسدود است. رسانه و کش Vite در پوشهٔ موقت اختصاصی ذخیره و پس از پایان همراه browser/server/DB پاک می‌شوند. vendorهای لازم پیش از ترافیک به‌صورت صریح آماده می‌شوند؛ مدیریت React/TanStack با pluginهای اصلی می‌ماند تا بازکشف وابستگی‌ها وسط سناریو URLهای module را نامعتبر نکند. هیچ snapshot، cookie، کلید یا payload خصوصی به شواهد نوشته نمی‌شود.

CSP توسعه مانند `npm run dev` فقط در همین فرزند (`ALLOW_DEV_CSP=1`) تنظیم می‌شود؛ این تست مدرک پذیرش CSP نسخهٔ Production نیست. پیش از تعامل با فرم‌های SSR، fixture منتظر اتصال handlerهای React می‌ماند و سپس رویدادهای واقعی مرورگر را اجرا می‌کند. پوشش: انتخاب بسته/سبد، خرید مشتری و مهمان، مبلغ سرور و سهم کوپن/رد بدون نشت رزرو، تأیید مدیر در sandbox داخلی، رد و تلاش مجدد، replay واقعی callback، فیلتر سفارش و اصلاح موجودی با تأیید صریح، و آپلود/خواندن/حفاظت مرجع/بازنشستگی رسانه. نبود خطاهای page/console/HTTP5xx و درخواست بیرونی نیز بررسی می‌شود. PGlite اثبات هم‌زمانی چنداتصالی PostgreSQL، Sandbox بانکی یا VPS مالک نیست؛ نتایج دقیق هر اجرا در PR ثبت می‌شوند.

### ۴.۲ بازبینی رابط و فاکتور (T40)

پیش‌نمایش کوپن سهم حساب واردشده را با شناسهٔ مالک سبد از session سرور می‌خواند، نه شناسهٔ ارسالی مشتری؛ شمارش، مانند claim، سفارش unpaid با وضعیت expired/cancelled را کنار می‌گذارد و مصرفی ثبت نمی‌کند. پیام کوپن به input متصل و در ناحیهٔ `status` اعلام می‌شود. quote همچنان مشورتی است: هویت موبایل/مهمان و تغییر هم‌زمان در claim قفل‌شدهٔ ثبت سفارش بررسی می‌شوند؛ پیش‌نمایش تضمین پذیرش نهایی نیست.

harness بخش ۴.۱ رفت‌وبرگشت کیبورد داخل صفحه، پیام سهم قبل از submit، رسید موبایل و دانلود واقعی PNG/XLSX را نیز بررسی می‌کند. PNG از نظر امضا/ابعاد و XLSX از نظر عضو worksheet، شناسهٔ کالا/سفارش و مبلغ ریالیِ ثبت‌شده بررسی می‌شوند؛ این آزمون، بازبینی تصویری انسانی یا چاپگر/PDF بومی نیست. downloadها فقط در حافظه خوانده و فایل موقت Playwright حذف می‌شود. خروج از پنجره همچنان گارد تأیید دوبارهٔ هویت را فعال می‌کند؛ برای عبور تست آن را خاموش نکنید.

`node scripts/oil-guide-mobile.browser.mjs` همان محیط تمیز، تنظیمات Vite با cache خصوصی و انتظار اتصال handler را از fixture موجود استفاده می‌کند. مرورگر و fetch سرور فقط به origin حلقهٔ محلی، WebSocket فقط به همان مقصد و service worker به حالت مسدود محدودند؛ `.env` واقعی، Production و آرگومان URL دلخواه رد می‌شوند. سه اندازهٔ 360×740، 390×844 و 1280×900، پنج دسته/59 نیاز/38 کاربرد، اسکرول، فوکوس، pruning و صفر POST بررسی می‌شوند و خطای page/console/5xx پذیرفته نیست. خروجی به معنی تأیید iOS/Safari، reader میزبانی‌شده یا محتوای علمی روغن نیست. همین فرمان به مرحلهٔ مرورگر CI ویندوز اضافه شده؛ job یا trigger جدیدی ساخته نشده است.

## ۵. چک‌لیست فعال‌سازی درگاه

برای همه: migrationهای همان release (در source فعلی 25 فایل ریشهٔ `0002`–`0026`؛ وضعیت اعمال روی هدف باید مستقلاً بررسی شود) با مسیر محافظت‌شده (ویندوز: `scripts/windows/migrate-db.ps1`)؛ callback HTTPS از اینترنت در دسترس؛ شواهد sandbox بررسی‌شده توسط مالک؛ روال تماس/بازیابی درگاه مستند؛ پس از فعال‌سازی یک خرید واقعی کم‌مبلغ و تطبیق با پنل.

### ۵.۱ PayPing

قرارداد رسمی v3 (تأییدنشده با حساب واقعی): `POST https://api.payping.ir/v3/pay` (`Bearer`؛ `amount` تومان، `returnUrl`، `clientRefId`) ← `paymentCode`، `url` ← `/v3/pay/start/{paymentCode}`؛ `data` در callback: `clientRefId`، `paymentCode`، `paymentRefId`، `amount`. `POST /v3/pay/verify` (`amount`، `paymentCode`، `paymentRefId`) ظرف ۱۰ دقیقه؛ 202/502 = در حال پردازش (تکرار بدون پرداخت جدید)؛ 409 فقط با `metaData.code=110` = قبلاً تأییدشده (با تطبیق کامل). مبنا `amount` اصلی است (`gatewayAmount` ممکن است کارمزد داشته باشد). `GET /v3/report/{paymentCode}`، `DELETE /v3/pay` (204)، `POST /v3/pay/reverse` (کامل، ≤ ۳۰ دقیقه، فقط intent با `isReversible: true`).

- [ ] توکن اختصاصی با حداقل دسترسی (pay/verify و در صورت نیاز report/delete/reverse) در `PAYPING_API_KEY`؛ آدرس بازگشت در پنل و `PAYPING_RETURN_URL` (host = وب‌سایت ثبت‌شده).
- [ ] توکن تست: حداکثر ۲٬۰۰۰ تومان هر پرداخت و ۵۰٬۰۰۰ تومان مجموع؛ سفارش با مبلغ مضرب ۱۰ ریال و دیتابیس یک‌بارمصرف مصنوعی. اجرای محلی با استثنای localhost (`https://localhost:<port>/api/payment/payping/callback` و `APP_URL` هم‌مبدأ)؛ گیت PayPing `NODE_ENV=production` می‌خواهد.
- [ ] ثبت IP خروجی سرور در PayPing.
- [ ] بررسی تبدیل مبلغ، `clientRefId`، `paymentCode`، host هدایت، callback و verify؛ تست رد، timeout ساخت، callback تکراری، 409/`110`، و یافتن نتیجهٔ نامعلوم با کد سفارش در پنل (وگرنه `manual_review` بدون پرداخت جایگزین).
- [ ] فعال‌سازی کنترل‌شده: `PAYMENT_PROVIDER=payping`، `PAYPING_LIVE=1`، `NODE_ENV=production`، کلید و آدرس بازگشت.

بازیابی مشتری: مالک واردشدهٔ سفارش (نه مهمان یا کارمند) تا اعتبار hold از صفحهٔ سفارش پرداخت را شروع می‌کند؛ شروع‌های هم‌زمان یک تلاش می‌سازند و کلید جدید همان `redirect_pending` منقضی‌نشده را ادامه می‌دهد. hold را برای پرداخت دوباره تمدید نکنید.

**ابطال استفاده‌نشده (`PAYPING_CANCEL_ENABLED=1`):** مالک سفارش یا مدیر با `orders.read` + `orders.write`؛ تلاش اصلی تأییدنشده و بدون مرجع verify؛ claim پایدار پیش از شبکه. پذیرش فقط با گزارش منطبق (code/clientRefId، v3، `paymentStatus` 0، `tries` خالی)، سپس `DELETE` 204 و شواهد محلی بدون تغییر. replay `DELETE` دوم نمی‌فرستد؛ موجودی، سفارش و hold دست نمی‌خورند؛ نامعلوم (حتی قطع پردازه) فعال می‌ماند. پیش از روشن کردن: sandbox مجوز report، حذف، رد پس از ورود به بانک و رقابت callback را تأیید کند و نسخهٔ جدید روی **همهٔ** پردازه‌های متصل به دیتابیس باشد.

**برگشت پس از شکست تسویه (`PAYPING_REVERSAL_ENABLED=1`):** فقط برگشت کامل تلاش verify‌شده‌ای که تسویهٔ محلی‌اش شکست خورده (نه refund عمومی، جزئی یا سفارش تسویه‌شده). همین پرچم `isReversible: true` را روی intentهای **جدید** می‌گذارد؛ تلاش‌های قدیمی برگشت‌پذیر نیستند. شرط: مدیر با هر دو مجوز و تأیید UI، مرجع و مبلغ تأییدشده، سفارش پرداخت‌نشده، **بدون رکورد مالی محلی**، ≤ ۲۵ دقیقه از ایجاد تلاش. claim یک fence سفارش است که capture، callback/verify و تسویهٔ مجدد رعایت می‌کنند (حتی با پرچم خاموش). درخواست یک‌بار است؛ فقط HTTP 200 با شناسه، مبلغ کامل و زمان UTC «تأیید گزارش‌شده» است؛ نتیجه فقط audit می‌شود و تلاش `manual_review` می‌ماند. پیش از روشن کردن: استقرار روی همهٔ پردازه‌ها و sandbox برای کمبود موجودی، واحد/زمان/کارمزد برگشت، قطع پردازه و رقابت.

### ۵.۲ زرین‌پال و زیبال

| | زرین‌پال (REST v4) | زیبال |
| --- | --- | --- |
| ساخت | `POST {host}/pg/v4/payment/request.json` (`merchant_id`، `amount` ریال، `currency: "IRR"`، `callback_url`) ← کد 100 و `authority` | `POST https://gateway.zibal.ir/v1/request` (`merchant`، `amount` ریال، `callbackUrl`، `orderId`) ← `result` 100 و `trackId` |
| هدایت | `{host}/pg/StartPay/{authority}` | `/start/{trackId}` |
| callback | `Authority`، `Status=OK\|NOK` | `success`، `trackId`، `orderId`، `status` |
| verify | `verify.json`: 100/101 تأیید (`ref_id` لازم)، `-51` پرداخت نشد | `/v1/verify`: 100/201 تأیید (`amount` اگر بیاید باید برابر باشد)، 202 پرداخت نشد |
| sandbox | `ZARINPAL_SANDBOX=1` (host `sandbox.zarinpal.com`؛ واقعی `payment.zarinpal.com`) | `ZIBAL_MERCHANT=zibal` |

- [ ] مرچنت را از پنل در `ZARINPAL_MERCHANT_ID` یا `ZIBAL_MERCHANT` بگذارید و `https://<دامنه>/api/payment/gateway/<zarinpal|zibal>/callback` را در پنل ثبت کنید.
- [ ] یک دور کامل sandbox: موفق، لغو، callback تکراری، صفحهٔ رهاشده و تطبیق worker.
- [ ] واحد ریال و کدهای بالا را با مستندات حساب خود تأیید کنید.
- [ ] فعال‌سازی: `PAYMENT_PROVIDER`، sandbox خاموش (`ZARINPAL_SANDBOX=0` یا مرچنت واقعی)، `PAYMENT_LIVE=1`، `NODE_ENV=production`، `APP_URL=https://...`.

## ۶. پیامک: معماری، متغیرها، صف

آداپتورها `src/server/sms/providers.ts`؛ OTP `src/server/auth/sms.ts`؛ صف سفارش `src/server/notify/sms-outbox.ts` و جدول `sms_outbox` (migration `0023`). `recordNotice(..., { sms })` در checkout، تأیید پرداخت، تغییر وضعیت و ثبت ارسال، پیامک را در **همان تراکنش** رویداد در صف می‌گذارد؛ `dedupe` یک پیامک برای هر رویداد تضمین می‌کند؛ رویداد بدون قالب ردیفی نمی‌سازد. گیرنده `09xxxxxxxxx`، هر پارامتر ≤ ۶۰ کاراکتر، مبلغ به «تومان».

| متغیر | توضیح |
| --- | --- |
| `SMS_PROVIDER` | `smsir`، `kavenegar`، `melipayamak`، `ippanel` (نام دیگر `farazsms`)، `mock` |
| `SMS_MODE` / `SMS_LIVE=1` | `disabled` (پیش‌فرض)، `sandbox` (فقط mock با `ALLOW_MOCK_SMS=1`، غیر production)، `live` (با `SMS_LIVE=1` و `NODE_ENV=production`) |
| `SMS_API_KEY` | کلید API (SMS.ir: `SMS_IR_API_KEY` اولویت دارد؛ ملی‌پیامک: `MELIPAYAMAK_USERNAME`/`MELIPAYAMAK_PASSWORD`) |
| `SMS_SENDER` | خط اختصاصی؛ برای IPPanel الزامی |
| `SMS_TEMPLATE_OTP` | قالب OTP (`SMS_IR_OTP_TEMPLATE_ID` هم پذیرفته می‌شود) |
| `SMS_TEMPLATE_ORDER_PLACED` / `_PAID` / `_STATUS` / `_SHIPMENT` | قالب‌های سفارش؛ خالی = ارسال نمی‌شود |
| `SMS_ORDER_NOTIFICATIONS=1` | روشن کردن صف سفارش |
| `SHAHOO_SMS_ESTIMATED_SEND_IRR` / `SHAHOO_SMS_RESERVATION_BUDGET_IRR` | سقف تخمینی هزینهٔ OTP (اختیاری) |

متغیرهای قالب در پنل (دقیقاً همین نام و ترتیب): OTP `Code`؛ ثبت سفارش و پرداخت `Order`، `Amount`؛ تغییر وضعیت `Order`، `Status`؛ ارسال `Order`، `Carrier`، `Tracking` (بدون کد: `-`). SMS.ir و IPPanel با **نام** می‌خوانند، کاوه‌نگار و ملی‌پیامک با **ترتیب**.

| وضعیت `sms_outbox` | معنی |
| --- | --- |
| `pending` | در صف؛ worker هر اجرا ≤ ۲۵ ردیف می‌فرستد (بدون provider زنده می‌ماند) |
| `sending` | lease یک‌دقیقه‌ای؛ lease منقضی ← `unknown` |
| `retry` | HTTP ناموفق غیر 5xx یا پاسخ خراب؛ تا ۵ تلاش (فاصلهٔ ۱، ۵، ۱۵، ۶۰ دقیقه) |
| `sent` | پنل پذیرفت |
| `unknown` | timeout/5xx/408 یا lease منقضی؛ عمداً دوباره فرستاده **نمی‌شود** |
| `dead` | رد پنل، ورودی/تنظیم نامعتبر آداپتور یا اتمام ۵ تلاش |
| `skipped` | قالب پس از ورود به صف حذف شده |

**سیاست OTP:** ۶ رقم، اعتبار ۲ دقیقه، ۵ تلاش، ارسال مجدد پس از ۶۰ ثانیه، ۵ ارسال/۱۵ دقیقه هر شماره و ۲۰/۳۰ دقیقه هر IP؛ بودجهٔ مشترک ۵۰/۱۵ دقیقه و ۵۰۰/۲۴ ساعت با audit `otp.send_budget_alert` در ۸۰٪ و ۱۰۰٪. `ECHO_OTP=1` کد را فقط خارج از production و بدون پیامک برمی‌گرداند. سقف تخمینی هزینه (۲۴ ساعته): خالی = بی‌اثر؛ مقدار صریح باید محافظه‌کارانه و روی همهٔ نویسنده‌ها یکسان باشد؛ نامعتبر fail-closed؛ جایگزین سقف صورت‌حساب پنل نیست.

**تست بدون پنل** (غیر production): `SMS_MODE=sandbox`، `SMS_PROVIDER=mock`، `ALLOW_MOCK_SMS=1`، `SMS_ORDER_NOTIFICATIONS=1` و مقدار دلخواه برای `SMS_TEMPLATE_*`؛ ردیف‌ها باید `sent` شوند. sandbox هرگز به live نمی‌رود.

## ۷. پنل‌ها و چک‌لیست فعال‌سازی

| پنل | نکات آداپتور |
| --- | --- |
| SMS.ir | `POST https://api.sms.ir/v1/send/verify`، هدر `X-API-KEY`، `mobile` بدون صفر اول (`9123456789`)، `templateId` عددی، `parameters` نام‌دار؛ موفق `status: 1` و `data.messageId`؛ خطا: 400/401/429/500. قالب OTP عددی **الزامی**. متن آزاد با `/v1/send/bulk` و `SMS_SENDER` |
| کاوه‌نگار | `verify/lookup.json` با `token`/`token2`/`token3` (حداکثر ۳، هر کدام ۱۰۰ کاراکتر، فاصله ← نیم‌فاصله). بدون قالب OTP متن «کد ورود شاهو: …» با `sms/send.json` |
| ملی‌پیامک | `rest.payamak-panel.com`، `BaseServiceNumber` با `bodyId` عددی ≤ ۱۲ رقم، مقادیر جداشده با `;` (`;` داخل مقدار ← `،`)، موفق `RetStatus` 1. بدون قالب OTP به `SMS_SENDER` نیاز است |
| IPPanel / فراز | `api2.ippanel.com/api/v1/sms/pattern/normal/send`، هدر `apikey`، گیرنده `+98…`، `variable` نام‌دار؛ `SMS_SENDER` همیشه الزامی |

- [ ] حساب و کلید API فقط در env سرور؛ قالب OTP با متغیر دقیقاً `Code` که کد **۶ رقمی** بپذیرد (شناسه در `SMS_TEMPLATE_OTP`) و قالب هر رویداد سفارش با نام‌های بخش ۶ (`SMS_TEMPLATE_ORDER_*`)، همه تأییدشده در پنل.
- [ ] تا تست کنترل‌شده `SMS_MODE=disabled`. تست زنده: `NODE_ENV=production`، `SMS_MODE=live`، `SMS_LIVE=1`، `SMS_PROVIDER`، کلید و قالب‌ها با هم؛ مقادیر متناقض باید fail-closed شوند.
- [ ] OTP کنترل‌شده به شمارهٔ آزمایشی مجاز؛ بررسی قالب موبایل، پذیرش API، audit، انقضا، یک‌بارمصرفی، حداکثر تلاش، cooldown و محدودیت IP. timeout باید `unknown` ثبت و تکرار نشود؛ کد OTP در لاگ/audit/پاسخ نباشد.
- [ ] سقف‌های ارسال با تقاضا و قیمت پنل مقایسه، سقف صورت‌حساب در پنل تنظیم، و `otp.send_budget_alert` به پایش وصل و دریافتش تأیید شود. اتمام ظرفیت را فقط با mock تمرین کنید.
- [ ] migration `0023` و بقیهٔ migrationهای همان release پیش از `SMS_ORDER_NOTIFICATIONS=1`؛ رسیدن ردیف‌ها به `sent` و بررسی `unknown`/`dead`.

## ۸. ویندوز و Docker

- **ویندوز:** worker (تسک `SHAHOO_Release_Expired_Holds`، هر ۵ دقیقه، سقف ۴ دقیقه، همیشه `NODE_ENV=production`) فقط فهرست مجاز `.env.worker` را می‌خواند (`DATABASE_URL`، `APP_URL`، کلیدهای درگاه عمومی، `SMS_*`، `MELIPAYAMAK_*`، `SHAHOO_OPS_ALERT_WEBHOOK_*`؛ بدون `PAYPING_*`). `prepare-identities.ps1` آن‌ها را از `.env` کپی می‌کند؛ **پس از هر تغییر کلید دوباره اجرا کنید**. تطبیق درگاه آزمایشی در worker به `PAYMENT_SANDBOX_ALLOW_PRODUCTION=1` نیاز دارد.
- **Docker:** کلیدهای درگاه عمومی و پیامک برای app و worker تعریف شده‌اند و `PAYPING_API_KEY`/`_LIVE`/`_RETURN_URL` فقط برای app؛ `PAYPING_CANCEL_ENABLED`، `PAYPING_REVERSAL_ENABLED`، `SHAHOO_OPS_ALERT_WEBHOOK_*` و `SHAHOO_SMS_*_IRR` در `docker-compose.yml` نیستند. فاصلهٔ worker: `WORKER_INTERVAL_SECONDS` (پیش‌فرض ۳۰۰، حداقل ۳۰)؛ سقف اجرا: `WORKER_TASK_TIMEOUT_SECONDS` (۲۴۰).

## ۹. وضعیت راستی‌آزمایی

- **فقط با mock و دیتابیس محلی:** آداپتورها، چرخهٔ عمر عمومی و صف پیامک (`gateways.test.ts`، `gateway-lifecycle.test.ts`، PGlite)؛ همهٔ مسیرهای PayPing و رقابت چنداتصالی روی PostgreSQL 16 (`scripts/test-postgres-concurrency-backup.mjs`)؛ آداپتورهای پیامک (`providers-multi.test.ts`، `payping-providers.test.ts`)، محدودیت‌های OTP و جریان OTP مرورگر محلی با `ECHO_OTP=1`.
- **هرگز با سرویس واقعی:** هیچ تراکنش sandbox/واقعی با سه درگاه؛ هیچ حساب، قالب یا تحویل پیامک در چهار پنل؛ مسیر عمومی در تست چنداتصالی PostgreSQL؛ زمان‌بندی worker روی سرور مالک، دریافت هشدارها و پذیرش مرورگری روی سرور میزبانی‌شده.

## Integration safety corrections (2026-12-11)

Generic POST callbacks enforce the 16 KiB limit while streaming, including requests without Content-Length; oversized/read-failed bodies are rejected before database access. Interrupted initiation is reconciliation-required unknown, not proof of failure. Stale settlement leases can resume existing verified evidence; active leases remain fenced by the existing claim rules and local capture stays idempotent. Provider-reported definitive rejection and ambiguous network outcomes remain distinct.

Malformed successful SMS responses remain `unknown` and are not automatically resent. The worker shares a 180-second deadline (below the host's 240-second cap), with at most 60 seconds each for beginning gateway and SMS operations; it checks remaining time before each new call. This bounds external-call scheduling, not database stalls or total wall time under an unhealthy database. Host timeout/heartbeat/recovery acceptance still requires the target-host rehearsal.
