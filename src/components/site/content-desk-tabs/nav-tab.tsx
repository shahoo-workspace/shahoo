import { useState } from "react";
import type { CmsDesk, CmsMenu, CmsResult } from "@/lib/cms-types";
import { saveNavFn } from "@/server/cms/api";
import { buttonGhost, buttonPrimary, fieldClass, panelClass } from "../ui";

export function NavTab({
  desk,
  onDone,
  onMove,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
  onMove: (
    kind: "nav",
    ids: string[],
    index: number,
    delta: number,
    menuKey?: string,
  ) => Promise<void>;
}) {
  return (
    <>
      {desk.menus.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-4 text-sm leading-7 text-muted">
          منویی برای ویرایش در پایگاه داده تعریف نشده است. این میز در حال حاضر منوهای موجود را
          ویرایش می‌کند و امکان ساخت گروه منوی تازه هنوز فراهم نیست.
        </p>
      ) : null}
      {desk.menus.map((menu) => (
        <section key={menu.key} className="space-y-3">
          <h2 className="font-bold text-forest">{menu.name}</h2>
          <p className="text-xs leading-6 text-muted">
            این گروه از پیوندها در بخش «{menu.name}» سایت نمایش داده می‌شود. عنوان کوتاه و مقصد
            معتبر وارد کنید؛ برای تغییر ترتیب از دکمه‌های بالا/پایین استفاده کنید.
          </p>
          {menu.items.map((item, index) => (
            <NavForm
              key={item.id}
              menu={menu}
              item={item}
              canUp={index > 0}
              canDown={index < menu.items.length - 1}
              onUp={() =>
                void onMove(
                  "nav",
                  menu.items.map((row) => row.id),
                  index,
                  -1,
                  menu.key,
                )
              }
              onDown={() =>
                void onMove(
                  "nav",
                  menu.items.map((row) => row.id),
                  index,
                  1,
                  menu.key,
                )
              }
              onDone={onDone}
            />
          ))}
          <NavForm
            menu={menu}
            item={null}
            canUp={false}
            canDown={false}
            onUp={() => undefined}
            onDown={() => undefined}
            onDone={onDone}
          />
        </section>
      ))}
    </>
  );
}

function NavForm({
  menu,
  item,
  canUp,
  canDown,
  onUp,
  onDown,
  onDone,
}: {
  menu: CmsMenu;
  item: CmsMenu["items"][number] | null;
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [label, setLabel] = useState(item?.label ?? "");
  const [href, setHref] = useState(item?.href ?? "/");
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [message, setMessage] = useState("");
  return (
    <form
      className={`${panelClass} space-y-3 p-4`}
      onSubmit={(event) => {
        event.preventDefault();
        void saveNavFn({ data: { id: item?.id, menuKey: menu.key, label, href, isActive } })
          .then(onDone)
          .catch(() => setMessage("ذخیره انجام نشد."));
      }}
    >
      <div className="flex flex-wrap gap-2">
        {item ? (
          <>
            <button type="button" className={buttonGhost} disabled={!canUp} onClick={onUp}>
              بالاتر
            </button>
            <button type="button" className={buttonGhost} disabled={!canDown} onClick={onDown}>
              پایین‌تر
            </button>
          </>
        ) : (
          <p className="text-sm text-muted">پیوند تازه</p>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className={fieldClass}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          aria-label="برچسب پیوند"
        />
        <input
          className={fieldClass}
          value={href}
          onChange={(event) => setHref(event.target.value)}
          aria-label="نشانی پیوند"
          dir="ltr"
        />
      </div>
      <label className="inline-flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(event) => setIsActive(event.target.checked)}
        />
        فعال
      </label>
      {message ? <p className="text-sm font-bold text-forest">{message}</p> : null}
      <button type="submit" className={buttonPrimary}>
        ذخیره پیوند
      </button>
    </form>
  );
}
