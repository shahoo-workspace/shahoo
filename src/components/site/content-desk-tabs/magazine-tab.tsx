import { useState } from "react";
import { parseWhole } from "@/lib/catalog-rules";
import type { CmsArticle, CmsDesk, CmsResult } from "@/lib/cms-types";
import { publishArticleFn, retireArticleFn, saveArticleFn } from "@/server/cms/api";
import { buttonGhost, buttonPrimary, fieldClass, panelClass } from "../ui";
import { ContentHistory, MediaChoice } from "./shared";

export function MagazineTab({
  desk,
  onDone,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [articleId, setArticleId] = useState<string>("new");
  const [query, setQuery] = useState("");
  const article = desk.articles.find((item) => item.id === articleId) ?? null;
  return (
    <div className="space-y-3">
      {desk.articles.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-4 text-sm leading-7 text-muted">
          هنوز مقاله‌ای ثبت نشده است. برای ساخت اولین مطلب روی «مقاله تازه» بزنید؛ تا زمانی که وضعیت
          «منتشر شده» انتخاب نشود، مقاله عمومی نخواهد بود.
        </p>
      ) : null}
      <input
        className={fieldClass}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="جست‌وجوی مقاله"
        placeholder="جست‌وجو در عنوان یا نامک مقاله"
      />
      {desk.articles.length === 100 ? (
        <p className="text-xs text-muted">فقط ۱۰۰ مقاله تازه‌تر بارگذاری شده‌اند.</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={articleId === "new" ? buttonPrimary : buttonGhost}
          onClick={() => setArticleId("new")}
        >
          مقاله تازه
        </button>
        {desk.articles
          .filter((item) =>
            `${item.title} ${item.slug}`.toLowerCase().includes(query.trim().toLowerCase()),
          )
          .map((item) => (
            <button
              key={item.id}
              type="button"
              className={articleId === item.id ? buttonPrimary : buttonGhost}
              onClick={() => setArticleId(item.id)}
            >
              {item.title}
            </button>
          ))}
      </div>
      <ArticleForm key={article?.id ?? "new"} desk={desk} article={article} onDone={onDone} />
    </div>
  );
}

function ArticleForm({
  desk,
  article,
  onDone,
}: {
  desk: CmsDesk;
  article: CmsArticle | null;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [slug, setSlug] = useState(article?.slug ?? "");
  const [title, setTitle] = useState(article?.title ?? "");
  const [excerpt, setExcerpt] = useState(article?.excerpt ?? "");
  const [seoTitle, setSeoTitle] = useState(article?.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(article?.seoDescription ?? "");
  const [content, setContent] = useState(article?.content ?? "");
  const [authorName, setAuthorName] = useState(article?.authorName ?? "کارگاه شاهو");
  const [readMinutes, setReadMinutes] = useState(String(article?.readMinutes ?? 3));
  const [categoryId, setCategoryId] = useState(
    article?.categoryId || desk.articleCategories[0]?.id || "",
  );
  const [coverMediaId, setCoverMediaId] = useState(article?.coverMediaId ?? "");
  const [related, setRelated] = useState<string[]>(article?.relatedProductIds ?? []);
  const [message, setMessage] = useState("");
  const minutes = parseWhole(readMinutes);
  return (
    <form
      className={`${panelClass} space-y-3 p-4`}
      onSubmit={(event) => {
        event.preventDefault();
        if (minutes === null) {
          setMessage("زمان مطالعه را عددی بنویسید.");
          return;
        }
        void saveArticleFn({
          data: {
            id: article?.id,
            slug,
            title,
            excerpt,
            seoTitle,
            seoDescription,
            content,
            authorName,
            readMinutes: minutes,
            status: article?.status ?? "draft",
            categoryId,
            coverMediaId: coverMediaId || null,
            relatedProductIds: related,
          },
        })
          .then(onDone)
          .catch(() => setMessage("ذخیره انجام نشد."));
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className={fieldClass}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-label="عنوان مقاله"
          placeholder="عنوان مقاله؛ مثلاً راهنمای انتخاب روغن زیتون"
        />
        <input
          className={fieldClass}
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          aria-label="نامک مقاله"
          dir="ltr"
        />
      </div>
      <textarea
        className={`${fieldClass} min-h-20`}
        value={excerpt}
        onChange={(event) => setExcerpt(event.target.value)}
        aria-label="خلاصه"
        placeholder="خلاصه ۲ تا ۳ جمله‌ای برای فهرست مجله"
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className={fieldClass}
          value={seoTitle}
          onChange={(event) => setSeoTitle(event.target.value)}
          aria-label="عنوان سئو مقاله"
          placeholder="عنوان سئو؛ خالی = عنوان مقاله"
          maxLength={120}
        />
        <input
          className={fieldClass}
          value={seoDescription}
          onChange={(event) => setSeoDescription(event.target.value)}
          aria-label="شرح سئو مقاله"
          placeholder="شرح سئو؛ خالی = خلاصه"
          maxLength={240}
        />
      </div>
      <p className="text-xs leading-6 text-muted">
        متن مقاله ساده و فارسی است؛ برای شروع بند تازه یک خط خالی بگذارید. HTML اجرا نمی‌شود.
      </p>
      <textarea
        className={`${fieldClass} min-h-40`}
        value={content}
        onChange={(event) => setContent(event.target.value)}
        aria-label="متن مقاله"
      />
      <div className="grid gap-2 sm:grid-cols-3">
        <input
          className={fieldClass}
          value={authorName}
          onChange={(event) => setAuthorName(event.target.value)}
          aria-label="نویسنده"
          placeholder="نام نویسنده یا تیم؛ مثلاً کارگاه شاهو"
        />
        <input
          className={fieldClass}
          value={readMinutes}
          onChange={(event) => setReadMinutes(event.target.value)}
          aria-label="دقیقه مطالعه"
          inputMode="numeric"
          placeholder="زمان مطالعه؛ مثلاً ۴ دقیقه"
        />
        <select
          className={fieldClass}
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          aria-label="دسته مقاله"
        >
          {desk.articleCategories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </div>
      {article ? (
        <div className="space-y-2 rounded-2xl border border-line p-3">
          <p className="text-sm text-muted">
            وضعیت فعلی:{" "}
            <strong className="text-forest">
              {article.status === "published" ? "منتشرشده" : "پیش‌نویس"}
            </strong>
          </p>
          <p className="text-xs leading-6 text-muted">
            انتشار و لغو انتشار فقط روی آخرین نسخه ذخیره‌شده انجام می‌شود. ابتدا تغییرات فرم را
            ذخیره کنید؛ عملیات انتشار تغییرات ذخیره‌نشده را نگه نمی‌دارد.
          </p>
          <a
            href={"/admin/content-preview/article/" + article.id}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center text-sm font-bold text-forest underline"
          >
            بازکردن پیش‌نمایش خصوصی نسخه ذخیره‌شده
          </a>
          <button
            type="button"
            className={article.status === "published" ? buttonGhost : buttonPrimary}
            onClick={() => {
              const next = article.status !== "published";
              if (
                !window.confirm(
                  next
                    ? "آخرین نسخه ذخیره‌شده این مقاله منتشر شود؟"
                    : "این مقاله از مجله عمومی برداشته شود؟",
                )
              )
                return;
              void publishArticleFn({ data: { id: article.id, published: next } })
                .then(onDone)
                .catch(() => setMessage("تغییر وضعیت انتشار انجام نشد."));
            }}
          >
            {article.status === "published" ? "لغو انتشار مقاله" : "انتشار مقاله"}
          </button>
        </div>
      ) : (
        <p className="text-xs text-muted">برای انتشار، ابتدا مقاله را ذخیره کنید.</p>
      )}
      <MediaChoice
        label="تصویر جلد مقاله"
        value={coverMediaId}
        media={desk.media}
        onChange={setCoverMediaId}
      />
      <div className="flex flex-wrap gap-3 text-sm">
        {desk.products.map((product) => (
          <label key={product.id} className="inline-flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={related.includes(product.id)}
              onChange={() =>
                setRelated((current) =>
                  current.includes(product.id)
                    ? current.filter((id) => id !== product.id)
                    : [...current, product.id],
                )
              }
            />
            {product.name}
          </label>
        ))}
      </div>
      {message ? <p className="text-sm font-bold text-forest">{message}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={buttonPrimary}>
          ذخیره مقاله
        </button>
        {article ? (
          <button
            type="button"
            className={buttonGhost}
            onClick={() => {
              void retireArticleFn({ data: { id: article.id } })
                .then(onDone)
                .catch(() => setMessage("حذف انجام نشد."));
            }}
          >
            برداشتن از مجله
          </button>
        ) : null}
      </div>
      <details className="rounded-2xl border border-line p-3">
        <summary className="min-h-11 cursor-pointer text-sm font-bold text-forest">
          پیش‌نمایش همین مقاله (شامل تغییرات ذخیره‌نشده)
        </summary>
        <article className="mx-auto max-w-3xl py-4">
          <p className="text-xs font-bold text-muted">مجله شاهو · پیش‌نمایش مدیریت</p>
          <h2 className="mt-3 text-2xl font-bold text-forest">{title || "عنوان مقاله"}</h2>
          <p className="mt-3 text-sm leading-7 text-muted">{excerpt}</p>
          <p className="mt-2 text-xs text-muted">
            {authorName} · {minutes ?? "—"} دقیقه مطالعه
          </p>
          {(() => {
            const cover = desk.media.find((item) => item.id === coverMediaId);
            return cover ? (
              <img
                src={cover.publicUrl}
                alt={cover.alt || title}
                className="mt-6 max-h-80 w-full rounded-3xl border border-line bg-paper object-contain"
              />
            ) : null;
          })()}
          <div className="mt-6 space-y-4 text-sm leading-8">
            {content
              .split("\n\n")
              .filter(Boolean)
              .map((block, index) => (
                <p key={index}>{block}</p>
              ))}
          </div>
        </article>
      </details>
      {article ? (
        <ContentHistory entityType="article" entityId={article.id} onDone={onDone} />
      ) : null}
    </form>
  );
}
