import { useState } from "react";
import type { CmsDesk, CmsResult, TrustMarkDraft } from "@/lib/cms-types";
import { saveTrustMarksFn } from "@/server/cms/api";
import { buttonPrimary, fieldClass, panelClass } from "../ui";

export function TrustTab({
  desk,
  onDone,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [marks, setMarks] = useState<TrustMarkDraft[]>(desk.trustMarks ?? []);
  const [pending, setPending] = useState(false);

  function updateItem(index: number, patch: Partial<TrustMarkDraft>) {
    setMarks((curr) => {
      const next = [...curr];
      next[index] = { ...next[index], ...patch };
      return next;
    });
  }

  async function save() {
    setPending(true);
    try {
      const result = await saveTrustMarksFn({ data: { marks } });
      await onDone(result);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className={`${panelClass} p-5 space-y-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <h2 className="font-bold text-forest text-base">
            پیکربندی و مدیریت نمادهای اعتماد و مجوزها
          </h2>
          <p className="text-xs text-muted mt-1">
            تا زمان دریافت رسمی مجوز، وضعیت را «در دست اقدام» بگذارید. فقط پس از تایید نهایی و با
            ثبت آدرس تاییدیه، نماد رسمی به مشتریان نمایش داده می‌شود.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={pending}
          className={buttonPrimary}
        >
          {pending ? "در حال ذخیره..." : "ذخیره تنظیمات نمادها"}
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {marks.map((mark, idx) => (
          <div
            key={mark.id ?? mark.provider}
            className="rounded-2xl border border-line bg-paper/70 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm font-bold text-forest">
                {mark.title} ({mark.provider})
              </strong>
              <select
                value={mark.status}
                onChange={(e) =>
                  updateItem(idx, { status: e.target.value as TrustMarkDraft["status"] })
                }
                className="rounded-xl border border-line bg-paper px-2 py-1 text-xs"
              >
                <option value="pending">در دست اقدام (غیرفعال در سایت)</option>
                <option value="verified">تأییدشده و فعال</option>
                <option value="draft">پیش‌نویس</option>
                <option value="disabled">غیرفعال</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">عنوان نمایشی:</label>
              <input
                type="text"
                value={mark.title}
                onChange={(e) => updateItem(idx, { title: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">توضیح مرجع صادرکننده:</label>
              <input
                type="text"
                value={mark.description}
                onChange={(e) => updateItem(idx, { description: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">
                آدرس صفحه اعتبارسنجی رسمی (HTTPS):
              </label>
              <input
                type="url"
                dir="ltr"
                value={mark.verifyUrl ?? ""}
                onChange={(e) => updateItem(idx, { verifyUrl: e.target.value })}
                className={fieldClass}
                placeholder="https://trustseal.enamad.ir/?id=..."
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">آدرس لوگوی اختصاصی (اختیاری):</label>
              <input
                type="text"
                dir="ltr"
                value={mark.iconUrl ?? ""}
                onChange={(e) => updateItem(idx, { iconUrl: e.target.value })}
                className={fieldClass}
                placeholder="/assets/brand/enamad.png"
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
