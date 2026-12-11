# مشارکت در شاهو

قواعد کامل در [AGENTS.md](AGENTS.md) است و برای انسان و ایجنت یکسان است. خلاصه:

1. اول [AGENTS.md](AGENTS.md) و [docs/STATUS.md](docs/STATUS.md) را بخوانید؛ بعد فقط راهنمای مربوط به کارتان.
2. روی شاخه‌ای از `main` کار کنید. برای هر بستهٔ مرتبط یک PR با عنوان روشن (`fix(payments): …`) و برچسب نوع (`bug`، `enhancement` یا `documentation`) بسازید.
3. رابط فارسی و راست‌چین و برند را حفظ کنید. قیمت، موجودی و دسترسی فقط در سرور محاسبه می‌شود.
4. تست‌ها فقط با دادهٔ ساختگی و PGlite یا PostgreSQL موقت. پیش از PR: `npm run typecheck`، `npm run lint` و `npm run test:project`.
5. در پایان کار فقط `docs/STATUS.md` و `CHANGELOG.md` را به‌روز کنید (و در صورت تصمیم مالک، `docs/MEMORY.md`). گزارش جدید نسازید.

## گزارش مشکل

نسخهٔ کد، محیط، گام‌های بازتولید و نتیجهٔ مورد انتظار را بنویسید. رمز، توکن، رشتهٔ اتصال یا دادهٔ مشتری را در Issue عمومی نگذارید. مشکل امنیتی را طبق [SECURITY.md](SECURITY.md) خصوصی گزارش کنید. [ثبت Issue](https://github.com/shahoo-workspace/shahoo/issues/new/choose)
