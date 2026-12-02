# راهنمای کنترل‌ها و سخت‌سازی امنیتی شاهو (Security Hardening & Protection Guide)

این سند یک چک‌لیست مهندسی برای طراحی و بازبینی کنترل‌های امنیتی SHAHOO است؛ **گواهی انطباق با OWASP ASVS 5.0، گزارش تست نفوذ یا اثبات فعال بودن همه تنظیمات روی میزبان واقعی نیست**. هر مورد باید با سورس جاری و محیط واقعی تطبیق داده شود. وضعیت و شواهد جاری در [گزارش جامع پروژه](PROJECT_MASTER_REPORT.md) و Issues پیوندشده ثبت می‌شود.

> **محدودیت مهم:** rate limitهای برنامه‌ای، به‌تنهایی WAF یا محافظت جامع DDoS نیستند. وضعیت WAF، CDN/bot management، حفاظت upstream، ظرفیت و آزمون بار هنوز در [Issue #35](https://github.com/shahoo-workspace/shahoo/issues/35) باز است. هیچ ادعای «امنیت کامل» یا «مصونیت از DDoS» مجاز نیست.

---

## ۱. لایه سیستم‌عامل و شبکه (OS & Network Layer)

### در محیط ویندوز سرور (Windows Server):
* **فایروال پیش‌فرض (Windows Defender Firewall):**  
  تمامی ترافیک‌های ورودی به جز پورت‌های مجاز وب (`80` و `443`) مسدود هستند. پورت دیتابیس (`5432`) به هیچ وجه در اینترنت عمومی باز نشده و صرفاً روی `127.0.0.1` به برنامه‌های داخلی سرویس می‌دهد.
* **دسترسی کاربری:**  
  این یک هدف موردنیاز است، نه وضعیت تأییدشدهٔ میزبان. در baseline `c6ca7cc` سرویس‌ها/تسک‌ها هنوز SYSTEM هستند؛ [PR #69](https://github.com/shahoo-workspace/shahoo/pull/69) حساب‌ها و ACLهای مجزا را برای [Issue #23](https://github.com/shahoo-workspace/shahoo/issues/23) پیاده می‌کند. نتیجهٔ CI همان head و سپس نصب/reboot و دسترسی‌های واقعی میزبان باید جداگانه بررسی شوند. موفقیت runner معادل تأیید VPS نیست.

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

## OTP threat model and bounded send budget — 2026-12-01

[Issue #30](https://github.com/shahoo-workspace/shahoo/issues/30), branch `codex/issue30-otp-abuse-controls`: OTP generation and normalization now use six digits, including Persian/Arabic input, with the existing two-minute expiry, five attempts per challenge and one-minute resend cooldown. Verification remains limited independently of challenge ID to 12 attempts per mobile and 60 per trusted IP in 30 minutes. Under uniform random codes, the per-mobile online-guess upper bound is 12 / 1,000,000 per such window; this is a threat-model calculation, not measured attack resistance. Old five-digit challenges cannot be redeemed after rollout; users must request a new code. No provider template or setting is changed automatically.

New shared fixed-window send-attempt budgets reserve at most **50 per 15 minutes** and **500 per 24 hours**, across rotating mobile/IP identities and missing-IP requests. Existing mobile limits (five per 15 minutes, 60-second cooldown) and IP limits (20 per 30 minutes) still apply. The transaction locks shared day, burst, mobile and IP buckets consistently, commits all reservations together, and consumes no budget on refusal. Provider failures/unknown outcomes retain their reservation; they must not be used to retry without cost accounting. Global limits can intentionally deny legitimate traffic after exhaustion and serialize the reservation path. These conservative engineering defaults need owner capacity/pricing review before real SMS activation. Fixed windows are not rolling-window guarantees.

`otp.send_budget_alert` is written atomically at 80% and 100% of each shared window. It contains only scope, reserved-attempt count and limit. This is a durable audit signal, **not evidence of an externally delivered alert**. Owner monitoring must surface it before activation. Message-attempt limits do not establish a currency budget, account-level provider limit, recipient ownership, CAPTCHA, external bot/WAF coverage, or immunity to distributed denial of service. Provider pricing/billing caps and authorized monitoring remain external criteria under #30/#18/#35.

Outside the explicit internal preview-code path, the public response acknowledges only that a request was accepted. New, active and suspended/deleted accounts use the same acknowledgement; blocked accounts produce no challenge/SMS. Provider failure/unknown status remains in private audit/notification records, not a public account-status distinction. Failed challenges are invalidated; unknown delivery retains the challenge for redemption if a code arrives. No response promises handset delivery. This is response-body parity, not a constant-time guarantee; provider latency remains an operational side-channel risk. Existing global provider-disabled and quota errors do not consult account existence.

Local validation uses synthetic accounts and a mock provider with outbound fetch forbidden. PostgreSQL multi-connection validation exercises the actual reservation function, shared-cap contention and a single cap audit signal; application integration also covers resend, stale challenges and single-use redemption with PGlite. These do not prove live provider delivery, billing protection or monitoring receipt. Keep live SMS disabled pending #18 and owner approval.


## Development tooling advisory — 2026-12-02

[Issue #70](https://github.com/shahoo-workspace/shahoo/issues/70) tracks [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m): Windows batch-forwarding command injection in `cross-spawn` before 7.1.0. The proposed minimal lock update selects 7.1.2, within ESLint's existing range. This package is development-only in the lockfile; no direct application import was found. That bounds the observed dependency context and does not establish exploitability, absence of compromise or Production safety.

The local full and production-only npm audits reported zero findings on the updated lock. Native Windows tests use only a private temporary `.cmd`/Node fixture and harmless file marker; no live provider, credential, customer data or network request is involved in the fixture. Linux skips are not Windows validation. Keep builds/tooling inputs trusted; `options.shell` and intrinsically unsafe batch scripts remain outside the advisory's escaping guarantees. Do not infer the private Dependabot-alert status from audit results; its API was denied to this integration. See the [master report](PROJECT_MASTER_REPORT.md) and Issue for executed checks and acceptance status. No license/asset-rights audit was performed.

## Versioned admin passwords — Issue 78

Reviewed 2026-12-02 for #32/#78. The official [OWASP source](https://github.com/OWASP/CheatSheetSeries/blob/master/cheatsheets/Password_Storage_Cheat_Sheet.md#scrypt) lists N=32768,r=8,p=3 as a 32 MiB scrypt alternative; the rendered site returned 403, while the official raw source was read successfully. Existing node:crypto is retained; no KDF package is introduced.

- New admin output is versioned s3 with that fixed tuple. Runtime verification, optional bootstrap and offline CLI share src/server/auth/admin-password.mjs. Only known bounded canonical formats/costs are accepted; no stored/client parameter can request arbitrary memory/work.
- Repository-generated legacy s2 hashes remain verifiable with their original N=16384,r=8,p=1 policy. OTP s2 format/cost and session-token hashing are unchanged. Valid legacy/current admin checks perform one legacy and one current async KDF in sequence, with timing-safe digest comparison; this is comparable work, not a claim of perfectly constant network latency.
- At most two admin KDF operations are admitted per process, with no unbounded KDF queue. Capacity rejection is a retryable login response, not a bad-password event/session. Existing account/IP throttles and permissions remain; this is not distributed rate limiting or proof of target-host performance.
- No existing password/hash is automatically rewritten, reset or rotated. Legacy stored hashes retain their older offline-guessing cost until an authorized operator changes them; additional online padding does not strengthen a stored legacy hash.

Operator-controlled transition (not performed by the agent): first deploy/test the dual-format reader in an approved environment. Use the existing offline generator's --stdin option with the owner's approved private input mechanism, rather than a real password in argv/history; its hash output is also secret. Do not copy passwords/hashes to Issues, memory, screenshots or logs. Existing argv invocation remains compatible, input bounds match the 10–200 character admin API. Apply any actual bootstrap/rotation only through the owner's separate protected procedure; existing rotate/recover flags remain explicit and disabled accounts are not implicitly revived. Verify login/roles/session and record only safe format/count/check evidence. No bulk migration or secret/configuration change is part of this source batch.

**Rollback boundary:** a pre-versioned binary cannot verify s3. Before any new-format credential is stored, retain and validate a reader-compatible rollback artifact; do not blindly revert to the pre-s3 release, strip format tags, reinterpret costs or restore an older credential snapshot. Coordinate any credential recovery separately with the owner. Supporting legacy reads is not proof that all old live hashes are migrated. Target VPS/Production rollout, timing under real load and actual operator credential placement remain unverified.
