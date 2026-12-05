# راهنمای کنترل‌ها و سخت‌سازی امنیتی شاهو (Security Hardening & Protection Guide)

## Proxy trust and IP identity — 2026-12-03

Existing [#35](https://github.com/shahoo-workspace/shahoo/issues/35) covers this correction and [#32](https://github.com/shahoo-workspace/shahoo/issues/32) retains its IIS review. Verified main baseline f6640aa includes accepted auth/media/database/callback source; candidate work changes no package, schema, workflow or live service setting. The owner requests sustained remediation and grants the originating executor merge/automatic-deployment authority; that does not make an unverified environment safe to test.

### Ingress contract

- Enable SHAHOO_TRUST_PROXY=1 only behind a verified edge that overwrites client forwarding headers and prevents direct access to the application port. The application uses the first sanitized X-Forwarded-For value only; it does not infer a trusted multi-proxy chain. Without opt-in, forwarded input is ignored and only an available socket address is used. Missing/invalid identity does not prove a global IP limiter exists; account/mobile/cart/global OTP controls retain their separate scopes.
- Server-only IP extraction now uses Node's strict literal validation and canonical IPv6 spelling; IPv4-mapped IPv6 becomes the same IPv4 identity. Malformed/scoped/port/CIDR/ambiguous leading-zero inputs fail closed, and no DNS lookup occurs. Equivalent text forms cannot create different durable throttle identities. Normal IPv4 identities remain unchanged. Previously noncanonical IPv6 hashes may move to one new bucket once during rollout; no stored hash/lock is rewritten, and account locks/shared OTP budgets remain intact.
- Docker and Windows Caddy templates overwrite X-Forwarded-For/X-Real-IP from the connection peer and X-Forwarded-Proto from the connection scheme, and discard untrusted RFC Forwarded. This is a direct-edge contract; another CDN/proxy in front requires a separately verified trust design, not trusting arbitrary incoming chains.
- Legacy IIS template has a TLS-only branch conditioned on server-owned HTTPS=ON and an unconditional HTTP fallback. Both overwrite IP headers from REMOTE_ADDR, explicitly replace incoming values and clear Forwarded. HTTP is not falsely marked HTTPS. The template does not configure TLS bindings, redirects, response security headers, ARR installation or a working IIS site. Do not equate XML/contract checks with executing IIS/ARR.

### IIS operator prerequisites

Before deploying this optional template, the IIS administrator must allow only HTTP_X_FORWARDED_FOR, HTTP_X_REAL_IP, HTTP_X_FORWARDED_PROTO and HTTP_FORWARDED in the site's permitted URL Rewrite server variables. Distributed web.config cannot delegate these permissions to itself. Review existing inheritance/bindings/ARR and ensure Node is loopback-only; verify HTTP and TLS requests plus forged headers on the authorized host before enabling proxy trust. If TLS terminates outside IIS, this direct-edge template cannot infer the original scheme/client; stop and document that topology rather than trusting client-provided headers. No applicationHost.config, IIS role, binding or owner-host setting was changed by the agent.

### Executed local evidence

The pre-fix actual resolver accepted invalid IPv6, separated expanded/compressed aliases and rejected mapped IPv4; three new regressions failed as expected (12 existing tests passed). Corrected IP/unit/durable PGlite tests passed all 15; three Caddy/IIS policy-contract tests passed. Real PostgreSQL 16.16 pooled concurrent writers using IPv6/mapped aliases reached one durable budget at the existing limit; current-source invariant/concurrency/OTP/payment/reconciliation/backup-restore harness passed. No provider request or customer data.

Both templates were validated with official Caddy 2.11.9, image digest sha256:4851e54a46b206517c574821bb5cc67f170d2156041e9fbc4c9193b45e84a75b. The Windows template initially needed a writable private log directory in the read-only test container; mounting private tmpfs fixed the harness without changing its log policy. Existing formatting/redundant-header warnings remain; validation succeeded. Python parsed source XML; the existing Windows CI harness now runs .NET XML contract checks (actual native result remains pending until CI).

`NODE_ENV=test node scripts/test-proxy-loopback.mjs --docker` used the pinned cached image and actual Caddy forwarding through both templates, a synthetic backend and loopback ephemeral ports. Three probes/template plus bounded readiness checks verified forged X-Forwarded-For/X-Real-IP/Proto/Forwarded removal/overwrite. The driver refuses Production/database-bearing environments, external URLs and inherited deployment variables, passes a minimal child environment, disables automatic HTTPS/admin, and removes only its private processes/containers/files. Native Windows uses the workflow's verified Caddy executable via the same driver. This is local-real proxy evidence, not a hosted load test or DDoS capacity measurement.

EXECUTED — PASS: final `node scripts/run-tests.mjs` exited 0 — scripts 169 passed/two Windows-only skips, application 257 passed, migration-integration 185 passed/one independent-PostgreSQL-only skip (611 passed, zero failed, three skipped overall). Focused IP/PGlite 15 and source-policy 3 cases passed; actual loopback Caddy probes, both Caddy validations and real PostgreSQL deep/invariant/concurrent alias-budget/backup-restore harness passed. Final typecheck (including build), lint (zero errors/11 existing warnings), JS syntax, XML parse, whitespace, exact live Issue index and changed Markdown links/local fragments passed. Native Windows XML/loopback results remain pending CI; actual IIS/ARR/hosted Staging/WAF acceptance is not claimed. Owned scratch databases, processes, containers and temporary images/aliases were cleaned; image-removal reported already-removed digest refs, and follow-up inventories confirmed none remained.

### Connected-environment boundary

Read-only Neon metadata confirms shahoo-staging / staging: project morning-voice-81212343, branch br-young-heart-b96c797x, compute ep-blue-sunset-b9z17mpp, database shahoo. Vercel project shahoo remains prj_xG91Dq0QOMB5m4lUir3v9aiJpMC9; its legacy Git alias resolves to the same GitHub repository ID. The latest accessible deployment is the historical Staging 7770aaf; this is not evidence that recent main merges deployed. Current API retrieval of the general Preview DATABASE_URL returned sensitive/redacted, decrypted=false. No value was disclosed/stored or used to test a credential. Owner permission already exists; the blocker is independently verifying the current runtime target with available evidence, not a new approval request. No new deployment or Staging load test was performed from this inspection.

Keep #35 open: current public DNS/traffic ownership, active provider WAF/bot policy, a justified release risk decision, endpoint limits/capacity and bounded authorized Staging results are not all established. Proposed edge limits for search/catalog/media/expensive APIs must be measured and owner/operator-applied; selected application budgets and local proxy tests are not comprehensive DDoS protection. Existing alert/response ownership remains in #22/#32; actual target-host alert reachability remains external. Keep Production release blocked where those criteria require it.

Primary references: [Node literal validation](https://nodejs.org/api/net.html#netisipinput), [IIS header delegation](https://learn.microsoft.com/en-us/iis/extensions/url-rewrite-module/setting-http-request-headers-and-iis-server-variables), [IIS rule/server-variable semantics](https://learn.microsoft.com/en-us/iis/extensions/url-rewrite-module/url-rewrite-module-20-configuration-reference).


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

پروکسی Caddy هدرهای امنیتی استاندارد زیر را اضافه می‌کند. در IIS باید هدرهای پاسخ جداگانه تنظیم و تأیید شوند؛ قالب web.config فقط مسیر forwarding را تعریف می‌کند:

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

* **پنهان‌سازی اطلاعات حساس (الزام):** رمز عبور، متن OTP، اطلاعات اتصال، دادهٔ مشتری و payload خصوصی نباید در لاگ ثبت شوند. اصلاح مسیرهای مشخص در بخش «Fixed error diagnostics» مستند شده است؛ این الزام، گواهی بررسی همهٔ لاگ‌های محیط یا نبود افشای تاریخی نیست.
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

### Readiness resource and log boundary — Issue #35, 2026-12-03

Requester O-OWNER; executor/routine decision maker A-ORIGIN-73. The public `/api/health` route previously submitted one SQL query per simultaneous request and passed raw exception messages/objects to the logger. A registered-route loopback regression reproduced ten queries for ten requests before correction; it passed with one afterward. No real credentials were used in the regression.

Readiness now shares at most one underlying probe per warm handler/process. Its response-wait deadline is 2,000 ms; a timed-out probe **retains its slot until the actual operation settles**, so repeated HTTP timeouts cannot create orphan queries. The DB operation itself is not cancelled. A late success is discarded; recovery needs a fresh probe. An elapsed-deadline check also fails closed if a busy event loop delays timer delivery. There is no healthy-result cache. Failed observations back off for 250 ms, and logging is one fixed category per failed/timed-out probe without exception, URL, stack or provider payload. These are per-process limits, not a distributed/edge request-rate budget or a guarantee of CPU/HTTP memory bounds.

Liveness remains independent of DB probing, and existing JSON fields, HTTP200/503 and no-store headers remain compatible. Operational change: a cold/suspended/unavailable DB can yield503 at two seconds even if its underlying connection later succeeds; do not extend/rewrite financial state or declare a payment failed from health status. Existing Docker checks allow five seconds with a30-second start period/three retries; Windows readiness uses bounded retries. Do not equate transient healthy/readiness observations with Production release approval. A code rollback restores the old route behavior but also restores the raw-log/query-burst risk; no data/schema/settings rollback is involved.

Verification: six focused cases include100 concurrent callers, timeout plus50 repeated callers, late rejection, synchronous failure, cooldown recovery, delayed-event-loop ordering, liveness/privacy/headers and the actual registered GET over loopback HTTP. Actual disposable PostgreSQL16.16 separately ran20 callers against one three-second query: responses failed closed at the deadline, pg_stat_activity still showed one owned active query, another20 callers created none, then a fresh probe recovered. No Production/remote DB was used. Exact full-suite/static/CI evidence belongs in the master report, memory and #35; owner-host/network/proxy/edge acceptance remains separate.

Observed edge scope: current connected team reports Hobby and the active API reports no custom project config/default firewall applies. [Official WAF docs](https://vercel.com/docs/vercel-firewall/vercel-waf) and [rate-limit docs](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) document custom rules/rate limiting on Hobby with plan-specific limits; this is documented capability, not proof of configured protection. `configVersion=draft` returned404 because no such configuration exists. Browser fallback failed at startup (`the gaas-browser node_repl sandbox cannot be disabled`); no firewall draft, active rule, plan upgrade, project setting or mitigation bypass was created/changed. Owner authorization is already present; do not mislabel tool/environment limitations as missing permission. Production enforcement remains deferred pending scoped Preview log/deny validation and legitimate-traffic review; public release remains blocked until that risk is resolved. No DDoS immunity or externally delivered-alert claim.

Current selected application controls (source evidence, not comprehensive endpoint coverage):

| Flow | Existing control | Remaining boundary |
| --- | --- | --- |
| Admin login | Account5 failures/15min, IP20/30min; existing locks and bounded KDF admission | Distributed/edge policy and target capacity |
| OTP send/verify | Send IP20/30min, shared50/15min and500/day; verify mobile12/IP60 per30min | Provider pricing/billing cap, real delivery/alert receipt |
| Guest checkout/holds | IP20/cart3 per15min; opt-in finite guest policy, existing deadlines/releases | Rotating identities, owner activation and actual scheduling |
| Readiness | One probe/process,2s response deadline,250ms failure backoff, fixed diagnostic | Multiple instances, healthy sequential volume and edge/host capacity |
| Catalog/search/media/other RPC | Existing authorization, query/body bounds where implemented | No blanket request-rate/WAF coverage established; measure and stage narrowly before enforcing |

### Bounded hosted health profile — Issue #35, 2026-12-04

`scripts/staging-health-probe.mjs` provides two offline phases, not an unauthenticated HTTP runner. `plan <admission.json>` accepts fresh (at most ten minutes old) public provider metadata for the specifically approved Staging Preview, immutable build-guard evidence and five matching source blobs. It refuses Production/main aliases, unknown Stage bindings, unexpected fields, source drift and a DB-bearing/Production local process. Provider metadata must be independently verified by the operator; a caller-authored JSON file alone does not authenticate the target or attest its current configuration. Do not fetch secret values to populate it.

Run with the existing Node runtime, without new packages:

```sh
node --test scripts/staging-health-probe.test.mjs
node scripts/staging-health-probe.mjs plan /private-temporary-directory/admission.json
node scripts/staging-health-probe.mjs report /private-temporary-directory/evidence.json
```

The operator supplies evidence as `{ "plan": <exact plan output>, "samples": <sanitized samples> }`. Use `sanitizeSample(index, response, durationMs)` from the module immediately after each response; it retains only index, status, duration, byte count and health-contract booleans. Never persist raw responses, auth headers, cookies, share URLs or provider errors. The reporter validates shape, fixed request plan, unique indices and consistent scalar results; it cannot prove that operator-supplied evidence actually came from the network. Missing/failed samples produce a failing exit status. Preserve failed or incomplete runs rather than retrying to obtain a pass.

Use the existing authenticated Vercel connector as the separate transport. No protection changes or new bypass credentials. Execute only the plan's fixed GET `/api/health` requests (every eighth is liveness): default16, maximum20, concurrency at most2. Count admission health calls separately, keep total requests at most20, never retry, stop scheduling on the first failure or after60s, and await any already in-flight calls. Connector calls cannot necessarily be cancelled;60s is a scheduling cutoff, not a guaranteed network completion deadline. The module emits the budget but does not itself execute or enforce transport scheduling. Refresh target admission before each run; do not silently reuse this dated target if metadata, guard, aliases or source parity change.

Executed2026-12-04: existing Preview dpl_Ac11mLTEedcaJhD9mCn5Pqg4FySS at16bafaf, immutable STAGING_OK marker and fresh Neon Stage endpoint metadata; five health/client/package blobs equal main34cdf96. One readiness admission request200, then16/16 profile requests200/JSON/no-store/expected health fields, concurrency2, no retries. Wall23,489ms, connector-inclusive p50=3,008ms/p95=max4,306ms. No credentials/configuration/customer data or stateful/provider endpoint was accessed. The older liveness preflight is separate dated evidence. Full deployed app is older than main; this is not release acceptance. Timings include connector/auth overhead and do not establish origin latency, sustainable capacity, comprehensive rate limiting, distributed abuse protection or WAF/DDoS effectiveness. Those #35 criteria remain open.

### Preview WAF canary — Issue #35, 2026-12-05

**Observed REST behavior overrides the earlier draft assumption:** `update_firewall_config` immediately changed the active configuration; it did not create a CLI-style draft. Read active state before and after every write. Never assume a REST mutation is safely unpublished. The first insert initialized active v1 with firewallEnabled:true and CRS log defaults; no explicit global-toggle, CRS, IP or managed-protection write was sent. Production behavior was not probed, and absence of a Production-matching custom rule does not prove that every aspect of project initialization had no Production effect.

Current verified target: READY codex Preview dpl_Ac11mLTEedcaJhD9mCn5Pqg4FySS, hostname shahoo-k57eoewbj-shahoo.vercel.app. Lasting rule `rule_shahoo_preview_health_observation_qVRIfl` is log-only and ANDs environment=preview, exact host, path=/api/health and method=GET. It blocks nothing by its custom action. Do not broaden to main/Production, wildcard host/path, account-wide IP rules or bypasses. On target retirement, review and remove only this exact owned rule; do not replace the entire project config or disable the firewall. Other infrastructure/protection defaults must remain intact.

`scripts/preview-firewall-canary.mjs` is an offline rule generator/readback validator, not a transport or authentication mechanism. Independently refresh provider metadata before passing its selected public fields to `canaryRule(deployment, "log")`. It accepts only the expected project, READY/null-target codex unique-host Preview. A caller-written object is not proof of provider identity. `verifyCanary(rule, deployment, action)` requires valid/active provider readback, exact one-group/five-condition AND scope and exact action, while tolerating JSON object property order. Three focused tests cover broader scopes, missing query, negation, invalid provider flags and forbidden Production/main/public-host/bypass/challenge/rate-limit actions. Run `node --test scripts/preview-firewall-canary.test.mjs`; no package installation needed.

The canary's fifth condition is public query `shahoo_edge_probe=issue35-verification-v1` on GET `/api/health?type=live`. This marker is synthetic test selection, never an authentication secret or access bypass. Authorized procedure: log first/read back; marked liveness must be200/healthy; change only the temporary rule to deny, place it first if necessary and verify full scope/action; compare normal and marked requests once each; remove only the temporary rule in a finally cleanup; read active rules again and verify normal/marked both recover. Stop on any unexpected state/status. Use the existing authenticated connector without exposing share links/tokens. Keep total liveness calls at most8, sequential, no automatic retries, no customer/provider/stateful endpoint. Never send readiness calls for this no-DB canary. The generator does not itself enforce transport/cleanup; the operator must do so. Do not retain a deny canary after the experiment.

Executed result: an initial adapter gate incorrectly compared JSON key order, failed before deny HTTP, and removed its temporary rule. After structural comparison correction, marked/log200, normal/deny200, marked/deny403, cleanup then normal200/marked200. Six liveness GETs total including the initial attempt; no application or DB mutation. Final active v9 contains only the original valid log rule; temporary deny removed and initialized CRS/IP values unchanged. The403 differential is consistent with the isolated canary configuration, but per-rule hit counts were not retrieved. Metric catalog includes firewall actions; two scoped legacy queries returned400 and browser fallback failed at startup. Do not present that as verified logging, proof of a plan restriction, general bot protection, rate-limit effectiveness or DDoS/capacity evidence. No ordinary-traffic enforcement escalation is justified by this experiment. #35 remains open; current merchant/Windows/Production acceptance is unchanged.

### Opt-in guest reservation policy — Issue #31, 2026-12-03

Requester O-OWNER; source implementation/testing executor A-ORIGIN-73. Existing default behavior remains guest checkout with a 1,440-minute (24-hour) hold. No live policy was activated. Two server-only optional settings prepare the outstanding owner decision:

- `SHAHOO_GUEST_CHECKOUT_MODE`: blank/`guest` preserves guest ordering; `login-required` rejects new anonymous orders before admission counters, cart consumption or stock writes. Authenticated checkout retains its existing policy.
- `SHAHOO_GUEST_HOLD_MINUTES`: blank preserves 1,440 minutes; explicit decimal integer 1–1,440 selects the deadline only for newly created guest orders. Invalid explicit mode/duration blocks new guest orders with a safe message; authenticated orders remain available. No unlimited/zero hold is supported.

The server snapshots the validated settings once per new checkout; browser input cannot select the policy. Checkout displays the current duration/login boundary, but authorization and admission remain server-side. Same-buyer idempotency replays are checked first, preserve the original persisted deadline and cannot create another order or bypass buyer ownership. Existing orders, payment state, 24-hour authenticated holds and already-uncertain financial outcomes are not rewritten. Release workers use each persisted deadline and keep transactional exact-once inventory/event/audit behavior; release is not a provider cancellation or refund.

Before activation, the owner must decide the guest duration/login requirement, trade-offs for accessibility/conversion, and staged rollout/monitoring. Deploy the policy-capable server to **all** checkout writers before setting non-default values; older binaries ignore these knobs. Test the chosen settings in authorized Staging, verify expiration-worker scheduling and alert receipt, then use the separately controlled live-configuration procedure. To roll back settings, blank values restore defaults only for future guest orders; existing shorter deadlines persist. Do not rely on rolling back to an old binary to enforce login-required policy.

The existing 20/IP and 3/cart fixed-window counters do not stop rotating both identities. A deterministic disposable PostgreSQL fixture uses three distinct guest carts/network admissions against two synthetic units; two orders can reserve all stock while the third is safely rejected. The opt-in shorter deadline bounds reservation time, **not an anti-bot guarantee**. The fixture verifies login rejection, preserved replay and concurrent exact-once expiry release. PGlite separately covers invalid configuration/no side effects, customer compatibility and persisted deadlines. This is local-real application/database evidence, not an actual deployed policy, Staging capacity result, owner VPS rehearsal or externally delivered alert. #31 remains open until its owner/operational criteria are met.

Existing #26 is covered by the same expiry/monitoring verification batch: clean Windows CI now pauses only its owned fixture worker, preserves its heartbeat, invokes the actual dedicated least-privilege monitor task for missing/stale heartbeats, rejects unrelated failures, restores the fixture/task state and verifies successful worker/monitor recovery. Existing healthy-monitor and ACL checks remain intact. The pure evidence classifier's 16 positive/negative cases passed under temporary network-disabled read-only official PowerShell 7.4.6 container (image digest sha256:62300a213a9293916333df2b014cd3a8f22fb0b0b65f2bb446aaf436bcf8c868); all four changed PowerShell files parsed. This container result is Linux PowerShell evidence only. Actual scheduled Windows execution remains pending exact-head native CI, and even a native pass does not prove external notification receipt, owner-VPS reboot, missed-run/long-run behavior or capacity. No task/monitor production policy changes are introduced.

## OTP threat model and bounded send budget — 2026-12-01

[Issue #30](https://github.com/shahoo-workspace/shahoo/issues/30), branch `codex/issue30-otp-abuse-controls`: OTP generation and normalization now use six digits, including Persian/Arabic input, with the existing two-minute expiry, five attempts per challenge and one-minute resend cooldown. Verification remains limited independently of challenge ID to 12 attempts per mobile and 60 per trusted IP in 30 minutes. Under uniform random codes, the per-mobile online-guess upper bound is 12 / 1,000,000 per such window; this is a threat-model calculation, not measured attack resistance. Old five-digit challenges cannot be redeemed after rollout; users must request a new code. No provider template or setting is changed automatically.

New shared fixed-window send-attempt budgets reserve at most **50 per 15 minutes** and **500 per 24 hours**, across rotating mobile/IP identities and missing-IP requests. Existing mobile limits (five per 15 minutes, 60-second cooldown) and IP limits (20 per 30 minutes) still apply. The transaction locks shared day, burst, mobile and IP buckets consistently, commits all reservations together, and consumes no budget on refusal. Provider failures/unknown outcomes retain their reservation; they must not be used to retry without cost accounting. Global limits can intentionally deny legitimate traffic after exhaustion and serialize the reservation path. These conservative engineering defaults need owner capacity/pricing review before real SMS activation. Fixed windows are not rolling-window guarantees.

`otp.send_budget_alert` is written atomically at 80% and 100% of each shared window. It contains only scope, reserved-attempt count and limit. This is a durable audit signal, **not evidence of an externally delivered alert**. Owner monitoring must surface it before activation. Message-attempt limits do not establish a currency budget, account-level provider limit, recipient ownership, CAPTCHA, external bot/WAF coverage, or immunity to distributed denial of service. Provider pricing/billing caps and authorized monitoring remain external criteria under #30/#18/#35.

Outside the explicit internal preview-code path, the public response acknowledges only that a request was accepted. New, active and suspended/deleted accounts use the same acknowledgement; blocked accounts produce no challenge/SMS. Provider failure/unknown status remains in private audit/notification records, not a public account-status distinction. Failed challenges are invalidated; unknown delivery retains the challenge for redemption if a code arrives. No response promises handset delivery. This is response-body parity, not a constant-time guarantee; provider latency remains an operational side-channel risk. Existing global provider-disabled and quota errors do not consult account existence.

Local validation uses synthetic accounts and a mock provider with outbound fetch forbidden. PostgreSQL multi-connection validation exercises the actual reservation function, shared-cap contention and a single cap audit signal; application integration also covers resend, stale challenges and single-use redemption with PGlite. These do not prove live provider delivery, billing protection or monitoring receipt. Keep live SMS disabled pending #18 and owner approval.


### Estimated SMS reservation budget and adapter alignment — Issues #30/#18, 2026-12-03

Requester O-OWNER; executor/routine decision maker A-ORIGIN-73. The application generates six-digit OTPs, but SMS.ir's adapter still rejected everything except five digits. A new customer delivery regression exposed this (zero transport interceptions instead of one); the shared `OTP_LENGTH` now controls adapter validation. Mocked contract tests verify six-digit ASCII payloads including a leading zero, normalized mobile/template parameter, unknown transport outcomes and rejection of obsolete/invalid lengths before HTTP. No real template/account/API acceptance or handset delivery is inferred.

Optional server settings prepare an **estimated reservation ceiling**, not a confirmed provider/account billing cap:

- `SHAHOO_SMS_ESTIMATED_SEND_IRR`: positive integer conservative estimate per admitted send attempt.
- `SHAHOO_SMS_RESERVATION_BUDGET_IRR`: positive integer estimated IRR allowance per fixed24-hour reservation window. Both values must be1–2,147,483,647 and the unit estimate cannot exceed the allowance.

Both blank preserve the existing message-count limits. Partial/malformed explicit settings fail closed before bucket/provider work. When enabled, all writers must use the same approved policy; the optional shared `otp_send_spend_day/all` bucket is locked before shared count/mobile/IP buckets, and all admissions commit together. Existing counters/identity budgets still apply. Refusals consume no budget, although lazy zero-hit bucket creation can occur. Failure/unknown delivery retains reservations; even provider-disabled/blocked-account attempts may conservatively reserve before delivery checks, so reserved estimates are not actual charges. Prior weighted IRR is never recomputed at a new unit estimate. A lower allowance can refuse new sends until expiry; it does not erase existing reservations. Windows runtime projection preserves only the approved new keys.

The cost window starts with its bucket's first reservation, not local midnight, a rolling window or the provider's billing cycle. Warning/cap crossings create only redacted audit metadata: scope, reservedEstimatedIrr, limitIrr and threshold. At most one record per threshold crossing under a stable policy/window; audit rows are not delivered alerts. A price/allowance policy change can change threshold meaning and must be operationally reviewed. No price, customer identifier, OTP, credential or provider payload is added to these cost alerts.

Before activation, the owner must verify worst-case template/segment/tax pricing, approve estimates/allowance, configure actual provider-side billing controls and surface/test monitoring. Deploy budget-capable code to all writers **before** enabling the settings; old binaries ignore them. Apply an identical policy across writers and reconcile policy changes with existing reservation counters. Blank rollback disables this additional guard for future attempts but preserves stored counters/audit history and existing count limits; no automatic deletion/refund/reset or claim that old binaries enforce the budget. The source guard cannot establish actual vendor cost, exact charges, CAPTCHA/recipient ownership, global edge protection or external delivery. Keep #30/#18 open for those facts.

EXECUTED — PASS:28 focused tests, including actual customer OTP flow with fully intercepted unknown transport, weighted price/identity rotation, expiry, integer/partial-config bounds, no partial budget consumption, public acknowledgement/privacy and SMS.ir payload/rejection cases. Disposable PostgreSQL16.16 ran four independent writers against one remaining estimated allowance: exactly one admitted, old weighted IRR persisted after estimate reduction, refused requests consumed no message budget and warning/cap records occurred once each. Temporary network-disabled/read-only official Linux PowerShell7.4.6 verified runtime key projection/filtering and both changed scripts' syntax; native Windows execution remains pending exact-head CI. No live SMS/provider/account/secret/configuration or schema change.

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


## Fixed error diagnostics — Issue #35, 2026-12-03

Existing [#35](https://github.com/shahoo-workspace/shahoo/issues/35) log-redaction scope continues from main e1e3d0b6e6f28c701d78c9493e1c3cc424145940 on codex/issue35-safe-error-logs. The catalog mutation and Torob feed catches explicitly passed raw exceptions to console.error. Driver errors may contain SQL parameters, messages, causes or connection details even when the response is generic; this source finding does not prove a real value was exposed.

Both boundaries now log a fixed event plus a locally generated correlation reference only, without inspecting/serializing the rejection. Catalog success and expected domain failures pass through unchanged; technical failure retains the existing Persian response/reference. Torob success retains JSON and public600-second/s-maxage1800 cache policy; failure retains503/no-store/feed_unavailable and its UUID. The existing feed query/generator is unchanged; the actual registered route shares the tested HTTP handler. This is not a global logger replacement, historical log scrub or proof that platform/framework/provider logs cannot contain private data.

EXECUTED — FAIL before correction: two privacy regressions failed/two success-path cases passed with the moved original boundaries. EXECUTED — PASS after correction: `node --experimental-transform-types --import ./scripts/ts-alias-register.mjs --test --test-reporter=tap src/server/catalog/mutation.test.ts src/server/seo/torob-feed.test.ts` — four passed/zero failed/skipped. Synthetic Error/cause, string, object/query/parameter and null/undefined rejections verify both response/log correlation and absence of raw payload arguments. Catalog's normal application-mode strip-types check also passed two cases. Both new files are registered in the prescribed runner; full/static/exact-head results belong in memory W-016/master/#35. No real credential or customer value was used or inspected.

Operators can search the fixed event/reference; reproduce detailed failures with synthetic isolated fixtures rather than re-enabling raw Production diagnostics. This change cannot erase old logs or establish retention, access control, delivered alerts, provider/VPS monitoring or incident impact; those need separate authorized evidence. No schema, provider, secret, live logging service/setting or Production operation occurred.

The Vercel browser fallback was retried after environment resume and again failed before any tab inspection (gaas-browser sandbox startup restriction). No firewall draft, publish, bypass, attack mode, mitigation, plan, DNS or project setting changed. Existing owner authorization persists; the missing activation-capable execution path and staged edge/legitimate-traffic/capacity acceptance remain open. Do not equate this local logging correction with WAF activation or comprehensive protection.


## Backing media response bounds — Issue #35, 2026-12-03

Local and S3 backing-object reads now enforce a derived28MiB+64KiB envelope with bounded consumption and safe unused-body cancellation, preserving larger accepted PNG rebuilds under the unchanged4MiB input/24MiB decoded policies. Existing30-second S3 deadlines, signatures/statuses and recorded-provider isolation remain intact. [Media guide: exact failure/legacy/cancellation and evidence boundary](MEDIA_STORAGE.md#backing-object-read-bounds--issue-35-2026-12-03) records20 focused synthetic cases, initial size/compatibility regression failures and operational limits. This is a per-object source bound, not a measured process-memory ceiling, concurrency/distributed rate limiter, actual edge control or proof of historical exposure/capacity. No live asset/provider/configuration was changed; #35 remains open.
