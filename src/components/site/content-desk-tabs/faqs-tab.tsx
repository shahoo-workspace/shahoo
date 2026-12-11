import { useState } from "react";
import type { CmsDesk, CmsResult, FaqItemDraft } from "@/lib/cms-types";
import { saveProductFaqsFn } from "@/server/cms/api";
import { buttonGhost, buttonPrimary, fieldClass, panelClass } from "../ui";

export function FaqsTab({
  desk,
  onDone,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [faqs, setFaqs] = useState<FaqItemDraft[]>(desk.faqs ?? []);
  const [pending, setPending] = useState(false);

  function updateItem(index: number, patch: Partial<FaqItemDraft>) {
    setFaqs((curr) => {
      const next = [...curr];
      next[index] = { ...next[index], ...patch };
      return next;
    });
  }

  function addItem() {
    setFaqs((curr) => [
      ...curr,
      {
        id: `faq-${Date.now()}`,
        q: "پرسش جدید",
        a: "پاسخ پرسش...",
        isActive: true,
        sortOrder: curr.length + 1,
      },
    ]);
  }

  function removeItem(index: number) {
    setFaqs((curr) => curr.filter((_, i) => i !== index));
  }

  function moveItem(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= faqs.length) return;
    setFaqs((curr) => {
      const next = [...curr];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  async function save() {
    setPending(true);
    try {
      const result = await saveProductFaqsFn({ data: { faqs } });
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
            مدیریت پرسش‌های متداول صفحه محصول (FAQ)
          </h2>
          <p className="text-xs text-muted mt-1">
            متن‌ها و اولویت نمایش پرسش و پاسخ‌ها را تنظیم کنید. تغییرات پس از ذخیره بلافاصله در
            صفحات محصولات اعمال می‌شود.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={addItem} className={buttonGhost}>
            + افزودن پرسش جدید
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={pending}
            className={buttonPrimary}
          >
            {pending ? "در حال ذخیره..." : "ذخیره تغییرات FAQ"}
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {faqs.map((faq, idx) => (
          <div
            key={faq.id ?? idx}
            className="rounded-2xl border border-line bg-paper/70 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-forest">پرسش شماره {idx + 1}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => moveItem(idx, -1)}
                  disabled={idx === 0}
                  className="rounded-lg border border-line px-2 py-1 text-xs disabled:opacity-40"
                  title="انتقال به بالا"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => moveItem(idx, 1)}
                  disabled={idx === faqs.length - 1}
                  className="rounded-lg border border-line px-2 py-1 text-xs disabled:opacity-40"
                  title="انتقال به پایین"
                >
                  ↓
                </button>
                <label className="flex items-center gap-1.5 text-xs text-muted">
                  <input
                    type="checkbox"
                    checked={faq.isActive}
                    onChange={(e) => updateItem(idx, { isActive: e.target.checked })}
                    className="rounded border-line"
                  />
                  فعال
                </label>
                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  className="rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 px-2 py-1 text-xs"
                >
                  حذف
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">متن پرسش:</label>
              <input
                type="text"
                value={faq.q}
                onChange={(e) => updateItem(idx, { q: e.target.value })}
                className={fieldClass}
                placeholder="عنوان سوال..."
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">متن پاسخ:</label>
              <textarea
                rows={3}
                value={faq.a}
                onChange={(e) => updateItem(idx, { a: e.target.value })}
                className={fieldClass}
                placeholder="پاسخ کامل و شفاف..."
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
