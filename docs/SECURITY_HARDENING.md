# راهنمای کنترل‌ها و سخت‌سازی امنیتی شاهو (Security Hardening & Protection Guide)

این سند یک چک‌لیست مهندسی برای طراحی و بازبینی کنترل‌های امنیتی SHAHOO است؛ **گواهی انطباق با OWASP ASVS 5.0، گزارش تست نفوذ یا اثبات فعال بودن همه تنظیمات روی میزبان واقعی نیست**. هر مورد باید با سورس جاری و محیط واقعی تطبیق داده شود. وضعیت و شواهد جاری در [گزارش جامع پروژه](PROJECT_MASTER_REPORT.md) و Issues پیوندشده ثبت می‌شود.

> **محدودیت مهم:** rate limitهای برنامه‌ای، به‌تنهایی WAF یا محافظت جامع DDoS نیستند. وضعیت WAF، CDN/bot management، حفاظت upstream، ظرفیت و آزمون بار هنوز در [Issue #35](https://github.com/shahoo-workspace/shahoo/issues/35) باز است. هیچ ادعای «امنیت کامل» یا «مصونیت از DDoS» مجاز نیست.

---

## ۱. لایه سیستم‌عامل و شبکه (OS & Network Layer)

### در محیط ویندوز سرور (Windows Server):
* **فایروال پیش‌فرض (Windows Defender Firewall):**  
  تمامی ترافیک‌های ورودی به جز پورت‌های مجاز وب (`80` و `443`) مسدود هستند. پورت دیتابیس (`5432`) به هیچ وجه در اینترنت عمومی باز نشده و صرفاً روی `127.0.0.1` به برنامه‌های داخلی سرویس می‌دهد.
* **دسترسی کاربری:**  
  برنامه و پروسس‌های Node.js با حداقل دسترسی لازم اجرا می‌شوند.

### در محیط لینوکس (Linux / Docker):
* **ایزولاسیون شبکه کانتینرها:**  
  کانتینر دیتابیس در شبکه داخلی ایزوله `shahoo_internal` قرار داشته و به شبکه بیرونی `shahoo_public` متصل نیست.
* **کاربر غیر روت (`shahoouser` - UID 1001):**  
  کانتینر اصلی با کاربر بدون دسترسی روت اجرا می‌شود تا احتمال آسیب‌پذیری‌های فرار از کانتینر به صفر برسد.

---

## ۲. لایه وب‌سرور و ارتباط امن (Web Server & Headers)

پروکسی Caddy (یا IIS) هدرهای امنیتی استاندارد را به تمام پاسخ‌ها اضافه می‌کند:

* **Strict-Transport-Security (HSTS):**  
  `max-age=31536000; includeSubDomains; preload` (اجبار تمامی مرورگرها به برقراری ارتباط صرفاً با پروتکل HTTPS).
* **X-Content-Type-Options:**  
  `nosniff` (جلوگیری از حملات MIME-Sniffing).
* **X-Frame-Options:**  
  `SAMEORIGIN` (کاهش ریسک حملات Clickjacking).
* **Referrer-Policy:**  
  `strict-origin-when-cross-origin` (جلوگیری از نشت آدرس‌های حساس در ارجاعات بیرونی).
* **Permissions-Policy:**  
  `camera=(), microphone=(), geolocation=()` (غیرفعال‌سازی دسترسی به دوربین، میکروفون و موقعیت مکانی).

---

## ۳. امنیت سشن‌ها و کوکی‌ها (Session & Cookie Security)

تمام کوکی‌های هویتی (`shahoo_admin` و `shahoo_customer`):
1. **HttpOnly:** کوکی‌ها از طریق کدهای جاوااسکریپت مرورگر غیرقابل خواندن هستند (کاهش امکان دسترسی JavaScript به کوکی‌های نشست).
2. **Secure:** در محیط پروداکشن، کوکی‌ها صرفاً از بستر رمزنگاری‌شده HTTPS ارسال می‌شوند.
3. **SameSite=Lax:** محافظت موثر در برابر حملات جعل درخواست میان‌سایتی (CSRF).
4. **طول توکن:** اعتبارسنجی حداقل طول توکن نشست‌ها (حداقل ۲۰ کاراکتر رمزنگاری‌شده با آنتروپی بالا).

---

## ۴. مقابله با حملات Brute-Force و محدودیت نرخ (Rate Limiting)

1. **ارسال پیامک و OTP:**  
   محدودیت پنجره‌ای ۱۵ دقیقه‌ای با جدول `otp_request_buckets` برای جلوگیری از سوءاستفاده از وب‌سرویس پیامک و حملات اسپم پیامکی (SMS Bombing).
2. **هشدار ورود ناموفق:**  
   قفل موقت تلاش‌های اشتباه در پنل ادمین.
3. **تسویه‌حساب مهمان (Guest Checkout Limit):**  
   حداکثر ۲۰ سفارش در ۱۵ دقیقه به ازای هر IP و ۳ سفارش به ازای هر کارت خرید جهت جلوگیری از ربات‌های انبارگردانی یا اختلال در موجودی.

---

## ۵. پاک‌سازی داده‌ها و جلوگیری از نشت اطلاعات (Data Privacy & Masking)

* **پنهان‌سازی اطلاعات حساس:** هیچ رمز عبور، متن OTP، شناسه امنیتی یا اطلاعات کارت در لاگ‌های سیستمی ذخیره نمی‌شود.
* **ثبت رد ممیزی (Audit Logging):** تمام تغییرات قیمتی، موجودی، ویرایش محتوای CMS، تایید فاکتور و نقش‌های کاربری در جدول غیرقابل ویرایش `audit_logs` ثبت می‌شوند.


## 6. وضعیت راستی‌آزمایی

این سند فهرست کنترل‌های مورد انتظار و تنظیمات موجود در سورس است؛ گواهی ممیزی مستقل یا تست نفوذ نیست. هدرهای Caddy، فایروال، سطح دسترسی فایل‌ها، کوکی‌ها، CSRF، CSP، مدیریت سرویس و محدودیت‌های شبکه باید روی میزبان واقعی بررسی شوند. تا قبل از آن، هیچ ادعای «امنیت کامل» یا «حذف کامل ریسک» مجاز نیست.


## ۷. کنترل‌های خارج از اثبات فعلی و موارد باز

- **DDoS/WAF/Bot:** مسیر واقعی DNS/CDN/proxy و مالکیت حفاظت باید مشخص شود. WAF، bot management، upstream DDoS mitigation، محدودیت‌های توزیع‌شده و ظرفیت واقعی هنوز با شواهد محیطی تأیید نشده‌اند. پیگیری: [Issue #35](https://github.com/shahoo-workspace/shahoo/issues/35).
- **Rate limiting:** محدودیت‌های OTP، ورود مدیریت، checkout و stock hold فقط همان مسیرهای مشخص را پوشش می‌دهند. برای search، catalog، media، APIهای پرهزینه، IP rotation، IPv6 و حملات چندمنبعی باید coverage و اثربخشی جداگانه آزموده شود.
- **Proxy trust:** `SHAHOO_TRUST_PROXY` فقط وقتی فعال شود که proxy مورد اعتماد مقدارهای forwarding را بازنویسی و مقادیر client را حذف کند. تست جعل هدر و زنجیره proxy لازم است.
- **Secret hygiene:** بررسی current tree یا `npm audit` جایگزین اسکن محتوایی همه refs/commitهای Git نیست. وضعیت اعتبارنامه قدیمی Preview در [Issue #33](https://github.com/shahoo-workspace/shahoo/issues/33) دنبال می‌شود.
- **Host validation:** فایروال، ACL، TLS/HSTS، CSP، container isolation، دسترسی فایل، لاگ‌ها، backup encryption و alert delivery باید روی مقصد واقعی بررسی شوند؛ CI روی runner معادل آزمون VPS نیست.
- **Security testing:** تست بار/abuse فقط روی Preview/Staging مجاز و با حدود مشخص و داده ساختگی انجام شود. تست حجمی یا مخرب روی Production ممنوع است مگر با مجوز صریح و طرح کنترل ریسک.

## ۸. لایسنس، زنجیره تأمین و حقوق دارایی‌ها

این موارد بخشی از امنیت زنجیره تأمین و آمادگی انتشارند، نه نتیجه قطعی تخلف:
- وجود `private: true` در `package.json` مجوز حقوقی مخزن نیست.
- نبود `LICENSE` یا `NOTICE` در ریشه به‌تنهایی اثبات نقض کپی‌رایت نیست؛ مالک باید نوع انتشار و مجوز را تعیین کند.
- مجوز dependencyها، فونت‌ها، تصاویر، آیکون‌ها، محتوای علمی و دارایی‌های Grok/platform-preview/PWA باید بر اساس نسخه و منبع دقیق بررسی شوند.
- پیگیری و مدارک در [Issue #36](https://github.com/shahoo-workspace/shahoo/issues/36) نگهداری می‌شود. تا تصمیم مالک/بازبین حقوقی، مجوز یا حق استفاده‌ای را حدس نزنید.


### Guest checkout quota verification — 2026-12-01

[Issue #31](https://github.com/shahoo-workspace/shahoo/issues/31) remains open. The existing checkout limiter has a 15-minute window, 20 accepted reservations per IP and three per cart. A missing IP uses a cart-derived fallback. These are checkout-admission counters, separate from the lifetime of an inventory hold. The checkout safety tests now exercise rotating carts against one IP, rotating IPs against one cart, missing-IP fallback and the window reset. Isolated PGlite evidence cannot establish PostgreSQL multi-writer contention or resistance to attackers rotating both IP and cart. Guest hold lifetime and any login requirement remain owner policy decisions.
