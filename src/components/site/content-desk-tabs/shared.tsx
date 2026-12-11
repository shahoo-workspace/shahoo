import { useEffect, useState } from "react";
import type { CmsDesk, CmsResult } from "@/lib/cms-types";
import { getContentHistoryFn, restoreContentRevisionFn } from "@/server/cms/api";
import { buttonGhost, fieldClass } from "../ui";

export function MediaChoice({
  label,
  value,
  media,
  onChange,
  valueMode = "id",
  acceptedMimes,
}: {
  label: string;
  value: string;
  media: CmsDesk["media"];
  onChange: (value: string) => void;
  valueMode?: "id" | "url";
  acceptedMimes?: string[];
}) {
  const [query, setQuery] = useState("");
  const selected = media.find((item) =>
    valueMode === "url" ? item.publicUrl === value : item.id === value,
  );
  const filtered = media.filter(
    (item) =>
      (!acceptedMimes || acceptedMimes.includes(item.mimeType)) &&
      `${item.alt} ${item.filename} ${item.publicUrl}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="space-y-2">
      <label className="block text-sm font-bold text-forest">
        {label}
        <input
          className={`${fieldClass} mt-2`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="جست‌وجو در نام و متن جایگزین رسانه"
          aria-label={`جست‌وجو: ${label}`}
        />
        <select
          className={`${fieldClass} mt-2`}
          value={selected ? (valueMode === "url" ? selected.publicUrl : selected.id) : ""}
          onChange={(event) => onChange(event.target.value)}
          aria-label={label}
        >
          <option value="">بدون تصویر / انتخاب نشده</option>
          {filtered.map((item) => (
            <option key={item.id} value={valueMode === "url" ? item.publicUrl : item.id}>
              {item.alt || item.filename}
            </option>
          ))}
        </select>
      </label>
      {selected ? (
        <div className="flex items-center gap-3 rounded-xl border border-line p-2">
          <MediaThumb
            src={selected.publicUrl}
            className="h-16 w-16 rounded-lg border border-line bg-cream object-contain"
          />
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-forest">
              {selected.alt || selected.filename}
            </p>
            <p className="truncate text-[10px] text-muted" dir="ltr">
              {selected.filename}
            </p>
          </div>
        </div>
      ) : null}
      {value && !selected ? (
        <p className="text-xs text-muted">نشانی فعلی در کتابخانه نیست؛ مقدار دستی حفظ می‌شود.</p>
      ) : null}
      {query && filtered.length === 0 ? (
        <p className="text-xs text-muted">رسانه‌ای با این عبارت پیدا نشد.</p>
      ) : null}
    </div>
  );
}

export function MediaThumb({ src, className }: { src: string; className: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (broken) {
    return (
      <span
        className={`${className} flex items-center justify-center text-[10px] text-muted`}
        role="img"
        aria-label="تصویر در دسترس نیست"
      >
        بدون تصویر
      </span>
    );
  }
  return (
    <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className={className} />
  );
}

export function ContentHistory({
  entityType,
  entityId,
  onDone,
}: {
  entityType: "page" | "article";
  entityId: string;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [items, setItems] = useState<Array<{
    id: string;
    version: number;
    createdAt: string;
    title: string;
    status: string;
  }> | null>(null);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void getContentHistoryFn({ data: { entityType, entityId } })
      .then((result) => {
        if (active) setItems(result);
      })
      .catch(() => {
        if (active) setError("تاریخچه نسخه‌ها بارگذاری نشد.");
      });
    return () => {
      active = false;
    };
  }, [entityType, entityId]);
  return (
    <section className="space-y-2 rounded-2xl border border-line p-3">
      <div>
        <h3 className="text-sm font-bold text-forest">تاریخچه و بازگردانی</h3>
        <p className="mt-1 text-xs leading-6 text-muted">
          هر بار ذخیره یا انتشار، یک نسخه مستقل ثبت می‌شود. بازگردانی، نسخه تازه‌ای می‌سازد و
          نسخه‌های قبلی را حذف نمی‌کند.
        </p>
      </div>
      {error ? (
        <p className="text-xs text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      {items === null && !error ? (
        <p className="text-xs text-muted">در حال خواندن تاریخچه...</p>
      ) : null}
      {items?.length === 0 ? (
        <p className="text-xs text-muted">
          هنوز نسخه‌ای ثبت نشده است. پس از ذخیره بعدی، تاریخچه اینجا نمایش داده می‌شود.
        </p>
      ) : null}
      {items?.map((item) => (
        <div
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-forest">
              نسخه {item.version} · {item.title}
            </p>
            <p className="text-xs text-muted">
              {new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(
                new Date(item.createdAt),
              )}{" "}
              · {item.status === "published" ? "منتشرشده" : "پیش‌نویس"}
            </p>
          </div>
          <button
            type="button"
            className={buttonGhost}
            disabled={busyId !== ""}
            onClick={() => {
              setBusyId(item.id);
              setError("");
              void restoreContentRevisionFn({ data: { revisionId: item.id } })
                .then(onDone)
                .catch(() => setError("بازگردانی انجام نشد."))
                .finally(() => setBusyId(""));
            }}
          >
            {busyId === item.id ? "در حال بازگردانی..." : "بازگردانی این نسخه"}
          </button>
        </div>
      ))}
    </section>
  );
}
