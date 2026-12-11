import { useState } from "react";
import { uploadMedia, validateUploadFile } from "@/lib/media-upload-client";
import type { CmsDesk, CmsResult } from "@/lib/cms-types";
import { registerMediaFn, retireMediaFn } from "@/server/cms/api";
import { buttonGhost, buttonPrimary, fieldClass, panelClass } from "../ui";
import { MediaThumb } from "./shared";

export function MediaTab({
  desk,
  onDone,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [url, setUrl] = useState("");
  const [alt, setAlt] = useState("");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [registering, setRegistering] = useState(false);
  const [retiring, setRetiring] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadAlt, setUploadAlt] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadInputKey, setUploadInputKey] = useState(0);

  async function upload() {
    if (uploading) return;
    const invalid = validateUploadFile(uploadFile);
    if (invalid) {
      setMessage({ text: invalid, error: true });
      return;
    }
    if (!uploadFile) return;
    setUploading(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.append("file", uploadFile);
      form.append("alt", uploadAlt);
      const result = await uploadMedia((url, init) => fetch(url, init as RequestInit), form);
      if (!result.ok) {
        setMessage({ text: result.message, error: true });
        return;
      }
      setUploadFile(null);
      setUploadAlt("");
      setUploadInputKey((value) => value + 1);
      await onDone({ ok: true });
    } catch {
      setMessage({
        text: "بارگذاری انجام نشد؛ اتصال را بررسی کنید و دوباره تلاش کنید.",
        error: true,
      });
    } finally {
      setUploading(false);
    }
  }

  async function register() {
    if (registering) return;
    setRegistering(true);
    setMessage(null);
    try {
      const result = await registerMediaFn({ data: { url, alt } });
      if (result.ok) {
        setUrl("");
        setAlt("");
      }
      await onDone(result);
    } catch {
      setMessage({ text: "ثبت انجام نشد. دوباره تلاش کنید.", error: true });
    } finally {
      setRegistering(false);
    }
  }

  async function retire(id: string) {
    if (retiring) return;
    setRetiring(id);
    setMessage(null);
    try {
      const result = await retireMediaFn({ data: { id } });
      await onDone(result);
    } catch {
      setMessage({ text: "کنار گذاشتن تصویر انجام نشد. دوباره تلاش کنید.", error: true });
    } finally {
      setRetiring(null);
    }
  }

  return (
    <div className="space-y-3">
      {desk.uploadEnabled ? (
        <form
          className={`${panelClass} space-y-3 p-4`}
          onSubmit={(event) => {
            event.preventDefault();
            void upload();
          }}
        >
          <h2 className="font-bold text-forest">بارگذاری تصویر در کتابخانه</h2>
          <p className="text-xs leading-6 text-muted">
            فقط JPEG، PNG یا GIF سالم تا ۴ مگابایت پذیرفته می‌شود. تصویر در سرور ذخیره و پس از ثبت
            در بنرها و محتوای سایت قابل انتخاب است.
          </p>
          <input
            key={uploadInputKey}
            className={fieldClass}
            type="file"
            accept="image/jpeg,image/png,image/gif"
            onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
            aria-label="انتخاب فایل تصویر"
          />
          <input
            className={fieldClass}
            value={uploadAlt}
            onChange={(event) => setUploadAlt(event.target.value)}
            maxLength={120}
            aria-label="متن جایگزین تصویر"
            placeholder="متن جایگزین تصویر (اختیاری)"
          />
          <button type="submit" className={buttonPrimary} disabled={uploading}>
            {uploading ? "در حال بارگذاری..." : "بارگذاری تصویر"}
          </button>
        </form>
      ) : (
        <p className="rounded-2xl border border-dashed border-line p-4 text-sm leading-7 text-muted">
          بارگذاری مستقیم فایل در این محیط غیرفعال است؛ برای جلوگیری از ذخیره روی دیسک موقت، ابتدا
          فضای ذخیره‌سازی پایدار را پیکربندی کنید. فعلاً می‌توانید نشانی عمومی HTTPS را ثبت کنید.
        </p>
      )}
      {message ? (
        <p className="text-sm font-bold text-forest" role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      ) : null}
      <form
        className={`${panelClass} space-y-3 p-4`}
        onSubmit={(event) => {
          event.preventDefault();
          void register();
        }}
      >
        <h2 className="font-bold text-forest">ثبت نشانی تصویر HTTPS</h2>
        <input
          className={fieldClass}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          aria-label="نشانی تصویر"
          dir="ltr"
          placeholder="https://"
        />
        <input
          className={fieldClass}
          value={alt}
          onChange={(event) => setAlt(event.target.value)}
          aria-label="متن جایگزین"
          placeholder="توصیف کوتاه تصویر برای دسترس‌پذیری"
        />
        <button type="submit" className={buttonPrimary} disabled={registering}>
          {registering ? "در حال ثبت..." : "ثبت نشانی"}
        </button>
      </form>
      <input
        className={fieldClass}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="جست‌وجوی رسانه"
        placeholder="جست‌وجو در نام، متن جایگزین یا نشانی"
      />
      {desk.media.length === 100 ? (
        <p className="text-xs text-muted">فقط ۱۰۰ رسانه تازه‌تر بارگذاری شده‌اند.</p>
      ) : null}
      {desk.media
        .filter((media) =>
          `${media.filename} ${media.alt} ${media.publicUrl}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        )
        .map((media) => (
          <article key={media.id} className={`${panelClass} flex flex-wrap items-center gap-3 p-4`}>
            <MediaThumb
              src={media.publicUrl}
              className="h-16 w-16 rounded-2xl border border-line bg-cream object-contain"
            />
            <div className="min-w-0 flex-1">
              <p className="font-bold text-forest">{media.alt || media.filename}</p>
              <p className="truncate text-xs text-muted" dir="ltr">
                {media.publicUrl}
              </p>
            </div>
            {media.official ? (
              <p className="text-xs font-bold text-gold">فایل رسمی</p>
            ) : (
              <button
                type="button"
                className={buttonGhost}
                disabled={retiring !== null}
                onClick={() => void retire(media.id)}
              >
                {retiring === media.id ? "در حال انجام..." : "کنار گذاشتن"}
              </button>
            )}
          </article>
        ))}
    </div>
  );
}
