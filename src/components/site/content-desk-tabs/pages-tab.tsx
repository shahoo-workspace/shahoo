import { useState } from "react";
import type { CmsDesk, CmsPage, CmsResult } from "@/lib/cms-types";
import { publishPageFn, savePageFn } from "@/server/cms/api";
import { buttonGhost, buttonPrimary, fieldClass, panelClass } from "../ui";
import { ContentHistory } from "./shared";

export function PagesTab({
  desk,
  onDone,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [pageId, setPageId] = useState(desk.pages[0]?.id ?? "");
  const page = desk.pages.find((item) => item.id === pageId) ?? null;
  return (
    <div className="space-y-3">
      <p className="text-sm leading-7 text-muted">
        نامک صفحه‌های متصل به مسیرهای فعلی تغییر نمی‌کند. صفحه تازه با مسیر /pages/{"{slug}"} ساخته
        می‌شود؛ صفحه منتشرنشده در سایت دیده نمی‌شود.
      </p>
      {desk.pages.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-4 text-sm leading-7 text-muted">
          هنوز صفحه ثابتی ساخته نشده است. این وضعیت طبیعی است؛ برای شروع روی «صفحه تازه» بزنید و
          مثلاً صفحه درباره ما یا قوانین را بسازید.
        </p>
      ) : null}
      <button
        type="button"
        className={pageId === "new" ? buttonPrimary : buttonGhost}
        onClick={() => setPageId("new")}
      >
        صفحه تازه
      </button>
      <select
        className={fieldClass}
        value={pageId}
        onChange={(event) => setPageId(event.target.value)}
        aria-label="انتخاب صفحه"
      >
        {desk.pages.length === 0 ? <option value="">صفحه‌ای ثبت نشده است</option> : null}
        {desk.pages.map((item) => (
          <option key={item.id} value={item.id}>
            {item.title}
          </option>
        ))}
      </select>
      {pageId === "new" ? (
        <PageForm key="new" page={null} onDone={onDone} />
      ) : page ? (
        <PageForm key={page.id} page={page} onDone={onDone} />
      ) : null}
    </div>
  );
}

function PageForm({
  page,
  onDone,
}: {
  page: CmsPage | null;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [slug, setSlug] = useState(page?.slug ?? "");
  const [title, setTitle] = useState(page?.title ?? "");
  const [body, setBody] = useState(page?.body ?? "");
  const [seoTitle, setSeoTitle] = useState(page?.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(page?.seoDescription ?? "");
  const [message, setMessage] = useState("");
  return (
    <form
      className={`${panelClass} space-y-3 p-4`}
      onSubmit={(event) => {
        event.preventDefault();
        void savePageFn({
          data: {
            id: page?.id,
            slug,
            title,
            body,
            seoTitle,
            seoDescription,
            isPublished: page?.isPublished ?? false,
          },
        })
          .then(onDone)
          .catch(() => setMessage("ذخیره انجام نشد."));
      }}
    >
      {page ? (
        <p className="text-xs text-gold" dir="ltr">
          /{page.slug}
        </p>
      ) : (
        <label className="block text-sm font-bold text-forest">
          شناسه انگلیسی صفحه
          <input
            className={`${fieldClass} mt-2 text-left`}
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            aria-label="شناسه انگلیسی صفحه"
            dir="ltr"
            placeholder="about-us"
          />
          <span className="mt-1 block text-xs text-muted" dir="ltr">
            /pages/{slug || "slug"}
          </span>
        </label>
      )}
      <input
        className={fieldClass}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        aria-label="عنوان صفحه"
        placeholder="عنوان قابل نمایش؛ مثلاً درباره ما"
      />
      <p className="text-xs leading-6 text-muted">
        متن ساده و فارسی پذیرفته می‌شود؛ برای شروع بند تازه یک خط خالی بگذارید. HTML اجرا نمی‌شود.
      </p>
      <textarea
        className={`${fieldClass} min-h-40`}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        aria-label="متن صفحه"
      />
      <input
        className={fieldClass}
        value={seoTitle}
        onChange={(event) => setSeoTitle(event.target.value)}
        aria-label="عنوان سئو"
        placeholder="عنوان سئو؛ خالی = عنوان صفحه"
      />
      <input
        className={fieldClass}
        value={seoDescription}
        onChange={(event) => setSeoDescription(event.target.value)}
        aria-label="شرح سئو"
        placeholder="خلاصه صفحه برای نتایج جست‌وجو"
      />
      {page ? (
        <div className="space-y-2 rounded-2xl border border-line p-3">
          <p className="text-sm text-muted">
            وضعیت فعلی:{" "}
            <strong className="text-forest">{page.isPublished ? "منتشرشده" : "پیش‌نویس"}</strong>
          </p>
          <p className="text-xs leading-6 text-muted">
            انتشار و لغو انتشار فقط روی آخرین نسخه ذخیره‌شده انجام می‌شود. ابتدا تغییرات فرم را
            ذخیره کنید؛ عملیات انتشار تغییرات ذخیره‌نشده را نگه نمی‌دارد.
          </p>
          <a
            href={"/admin/content-preview/page/" + page.id}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center text-sm font-bold text-forest underline"
          >
            بازکردن پیش‌نمایش خصوصی نسخه ذخیره‌شده
          </a>
          <button
            type="button"
            className={page.isPublished ? buttonGhost : buttonPrimary}
            onClick={() => {
              const next = !page.isPublished;
              if (
                !window.confirm(
                  next
                    ? "آخرین نسخه ذخیره‌شده این صفحه منتشر شود؟"
                    : "این صفحه از سایت عمومی برداشته شود؟",
                )
              )
                return;
              void publishPageFn({ data: { id: page.id, published: next } })
                .then(onDone)
                .catch(() => setMessage("تغییر وضعیت انتشار انجام نشد."));
            }}
          >
            {page.isPublished ? "لغو انتشار صفحه" : "انتشار صفحه"}
          </button>
        </div>
      ) : (
        <p className="text-xs text-muted">برای انتشار، ابتدا صفحه را ذخیره کنید.</p>
      )}
      {message ? <p className="text-sm font-bold text-forest">{message}</p> : null}
      <button type="submit" className={buttonPrimary}>
        ذخیره صفحه
      </button>
      <details className="rounded-2xl border border-line p-3">
        <summary className="min-h-11 cursor-pointer text-sm font-bold text-forest">
          پیش‌نمایش همین صفحه (شامل تغییرات ذخیره‌نشده)
        </summary>
        <article className="mx-auto max-w-3xl py-4">
          <p className="text-xs font-bold tracking-wide text-muted">SHAHOO · پیش‌نمایش مدیریت</p>
          <h2 className="mt-3 text-2xl font-bold text-forest">{title || "عنوان صفحه"}</h2>
          <div className="mt-5 space-y-4 text-sm leading-8">
            {body
              .split("\n\n")
              .filter(Boolean)
              .map((block, index) => (
                <p key={index}>{block}</p>
              ))}
          </div>
        </article>
      </details>
      {page ? <ContentHistory entityType="page" entityId={page.id} onDone={onDone} /> : null}
    </form>
  );
}
