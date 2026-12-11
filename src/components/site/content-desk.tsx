import { useEffect, useState } from "react";
import type { CmsDesk, CmsResult } from "@/lib/cms-types";
import {
  getCmsDesk,
  saveBannerOrderFn,
  saveNavOrderFn,
  saveSectionOrderFn,
} from "@/server/cms/api";
import { buttonGhost, buttonPrimary } from "./ui";
import { AdminHelp } from "./admin-help";
import { FaqsTab } from "./content-desk-tabs/faqs-tab";
import { HomeTab } from "./content-desk-tabs/home-tab";
import { MagazineTab } from "./content-desk-tabs/magazine-tab";
import { MediaTab } from "./content-desk-tabs/media-tab";
import { NavTab } from "./content-desk-tabs/nav-tab";
import { PagesTab } from "./content-desk-tabs/pages-tab";
import { TrustTab } from "./content-desk-tabs/trust-tab";

type Tab = "home" | "faqs" | "trust" | "nav" | "pages" | "magazine" | "media";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "home", label: "صفحه اول" },
  { id: "faqs", label: "پرسش‌های متداول (FAQ)" },
  { id: "trust", label: "نمادهای اعتماد" },
  { id: "nav", label: "منو" },
  { id: "pages", label: "صفحه‌ها" },
  { id: "magazine", label: "مجله" },
  { id: "media", label: "رسانه" },
];

export function ContentDesk() {
  const [desk, setDesk] = useState<CmsDesk | null>(null);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<Tab>("home");
  const [stamp, setStamp] = useState(0);

  async function reload() {
    const next = await getCmsDesk();
    setDesk(next);
    setStamp((value) => value + 1);
  }

  useEffect(() => {
    void reload().catch(() => setNotice("محتوا خوانده نشد."));
  }, []);

  async function finish(result: CmsResult) {
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setNotice("ذخیره شد.");
    await reload();
  }

  async function move(
    kind: "section" | "banner" | "nav",
    ids: string[],
    index: number,
    delta: number,
    menuKey?: string,
  ) {
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item!);
    const result =
      kind === "section"
        ? await saveSectionOrderFn({ data: { ids: next } })
        : kind === "banner"
          ? await saveBannerOrderFn({ data: { ids: next } })
          : await saveNavOrderFn({ data: { menuKey: menuKey ?? "", ids: next } });
    await finish(result);
  }

  return (
    <div className="mt-6">
      <p className="text-sm leading-7 text-muted">
        تنظیمات برند، لوگوها و محتوای صفحه از همین بخش مدیریت می‌شوند. اگر فضای ذخیره‌سازی پایدار
        روی سرور پیکربندی شده باشد، بارگذاری مستقیم تصویر هم فعال می‌شود؛ در غیر این صورت می‌توانید
        نشانی عمومی HTTPS را ثبت کنید.
      </p>
      {notice ? (
        <p className="mt-3 text-sm font-bold text-forest" role="status">
          {notice}
        </p>
      ) : null}
      <AdminHelp title="محتوا و برند">
        این میز برای تغییر ظاهر و محتوای عمومی فروشگاه است، نه مدیریت کالا و قیمت. هر زبانه یک محل
        مشخص از سایت را کنترل می‌کند. بعد از ذخیره، صفحه عمومی مرتبط را بازخوانی کنید. بارگذاری فایل
        فقط وقتی فعال است که فضای ذخیره‌سازی پایدار و مجاز پیکربندی شده باشد؛ در غیر این صورت از
        نشانی عمومی HTTPS استفاده کنید.
      </AdminHelp>
      <div className="mt-4 flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? buttonPrimary : buttonGhost}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {!desk ? <p className="mt-4 text-sm">در حال خواندن...</p> : null}
      {desk ? (
        <div key={stamp} className="mt-6 space-y-4">
          {tab === "home" ? (
            <>
              <AdminHelp
                title="صفحه اول"
                example="برای تغییر نام و لوگوی فروشگاه از «هویت برند» استفاده کنید؛ برای متن معرفی از «معرفی و نوار بالا» و برای بنر تبلیغاتی از «اسلایدها» استفاده کنید."
              >
                این زبانه چند قسمت مستقل دارد: هویت برند و لوگوها، متن معرفی، اطلاعات تماس، بخش‌های
                محتوایی و اسلایدهای صفحه اول. تغییر عنوان محصول یا قیمت از کاتالوگ انجام می‌شود، نه
                اینجا.
              </AdminHelp>
              <HomeTab desk={desk} onDone={finish} onMove={move} />
            </>
          ) : null}
          {tab === "faqs" ? (
            <>
              <AdminHelp
                title="پرسش‌های متداول"
                example="پاسخ به سوالات متداول خریداران درباره اصالت، پرس سرد و نگهداری."
              >
                پرسش و پاسخ‌های متداول در صفحه محصولات نمایش داده می‌شوند. می‌توانید سوالات جدید
                اضافه کنید، پاسخ‌ها را ویرایش کنید یا ترتیب نمایش را تغییر دهید.
              </AdminHelp>
              <FaqsTab desk={desk} onDone={finish} />
            </>
          ) : null}
          {tab === "trust" ? (
            <>
              <AdminHelp
                title="نمادهای اعتماد الکترونیکی"
                example="تنظیم نشان اینماد و ساماندهی پس از اخذ مجوز رسمی."
              >
                تا زمان اخذ مجوز، نمادها در حالت «در دست اقدام» باقی می‌مانند و هیچ نشان ساختگی
                منتشر نمی‌شود. پس از دریافت نماد، آدرس تاییدیه رسمی HTTPS را وارد و وضعیت را «تایید
                شده» کنید.
              </AdminHelp>
              <TrustTab desk={desk} onDone={finish} />
            </>
          ) : null}
          {tab === "nav" ? (
            <>
              <AdminHelp
                title="منوهای سایت"
                example="عنوان «مجله» با نشانی /magazine یک پیوند داخلی است؛ برای یک سایت خارجی نشانی کامل https:// وارد کنید."
              >
                اینجا فقط عنوان و مقصد پیوندهای منوی هدر/فوتر و ترتیب آن‌ها تغییر می‌کند. برای
                افزودن صفحه جدید ابتدا آن را در «صفحه‌ها» بسازید و سپس نشانی همان صفحه را به منو
                اضافه کنید. خاموش‌کردن یک مورد آن را از نمایش عمومی پنهان می‌کند.
              </AdminHelp>
              <NavTab desk={desk} onDone={finish} onMove={move} />
            </>
          ) : null}
          {tab === "pages" ? (
            <>
              <AdminHelp
                title="صفحه‌های ثابت"
                example="صفحه «درباره ما» می‌تواند نشانی about و محتوای معرفی فروشگاه داشته باشد."
              >
                برای ساخت و ویرایش صفحه‌های اطلاعاتی مانند درباره ما، تماس با ما و قوانین استفاده
                کنید. عنوان برای نمایش به کاربر است؛ شناسه انگلیسی بخشی از نشانی صفحه می‌شود و بهتر
                است پس از انتشار بی‌دلیل تغییر نکند.
              </AdminHelp>
              <PagesTab desk={desk} onDone={finish} />
            </>
          ) : null}
          {tab === "magazine" ? (
            <>
              <AdminHelp
                title="مجله و مقاله‌ها"
                example="برای مقاله راهنمای نگهداری روغن، عنوان روشن، نشانی کوتاه مثل oil-care، خلاصه و تصویر مرتبط انتخاب کنید."
              >
                مقاله‌ها و محتوای تحریریه در این بخش مدیریت می‌شوند و با صفحه‌های ثابت تفاوت دارند.
                برای انتشار عمومی وضعیت انتشار و تاریخ را بررسی کنید؛ بازنشسته‌کردن مقاله آن را از
                فهرست عمومی خارج می‌کند، نه اینکه سفارش یا محصولی را تغییر دهد.
              </AdminHelp>
              <MagazineTab desk={desk} onDone={finish} />
            </>
          ) : null}
          {tab === "media" ? (
            <>
              <AdminHelp
                title="کتابخانه رسانه"
                example="نام: olive-bottle-front؛ متن جایگزین: بطری روغن زیتون شاهو از نمای روبه‌رو؛ نشانی: https://example.com/olive.webp"
              >
                رسانه‌ها تصاویر قابل استفاده در بنرها و محتوا هستند. نشانی خارجی باید مستقیم، عمومی
                و HTTPS باشد؛ متن جایگزین برای دسترس‌پذیری تصویر است. در صورت پیکربندی فضای
                ذخیره‌سازی پایدار، فرم بارگذاری فایل نیز نمایش داده می‌شود. پیش از کنارگذاشتن رسانه،
                محل‌های استفاده آن را بررسی کنید.
              </AdminHelp>
              <MediaTab desk={desk} onDone={finish} />
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
