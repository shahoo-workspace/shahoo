import { useState } from "react";
import { parseWhole } from "@/lib/catalog-rules";
import {
  FLAG_LABELS,
  PRODUCT_FLAGS,
  SECTION_LABELS,
  isProductSection,
  isPublicHomeSection,
  isSectionType,
} from "@/lib/cms-rules";
import type { CmsBanner, CmsDesk, CmsResult, CmsSection, SectionFlag } from "@/lib/cms-types";
import {
  saveBannerFn,
  saveBrandSettingsFn,
  saveCarouselSettingsFn,
  saveStoreLayoutFn,
  saveSectionFn,
  saveSiteCopyFn,
  saveStoreProfileFn,
} from "@/server/cms/api";
import { buttonGhost, buttonPrimary, fieldClass, panelClass } from "../ui";
import { MediaChoice } from "./shared";

export function HomeTab({
  desk,
  onDone,
  onMove,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
  onMove: (
    kind: "section" | "banner",
    ids: string[],
    index: number,
    delta: number,
  ) => Promise<void>;
}) {
  return (
    <>
      <BrandSettingsForm desk={desk} onDone={onDone} />
      <CarouselSettingsForm desk={desk} onDone={onDone} />
      <StoreLayoutForm desk={desk} onDone={onDone} />
      <CopyForm desk={desk} onDone={onDone} />
      <ProfileForm desk={desk} onDone={onDone} />
      <p className="text-sm leading-7 text-muted">
        پس از به‌روزرسانی، عنوان و زیرعنوان سه بخش محصولات را بررسی کنید. متن‌هایی که قبلاً در
        مدیریت ویرایش شده‌اند خودکار جایگزین نمی‌شوند.
      </p>
      {desk.sections.length === 0 ? (
        <p className="text-sm leading-7 text-muted">
          هنوز بخشی در پایگاه داده وجود ندارد؛ این صفحه فقط بخش‌های موجود را ویرایش می‌کند.
        </p>
      ) : null}
      {desk.sections.map((section, index) => (
        <SectionForm
          key={section.id}
          section={section}
          canUp={index > 0}
          canDown={index < desk.sections.length - 1}
          onUp={() =>
            void onMove(
              "section",
              desk.sections.map((row) => row.id),
              index,
              -1,
            )
          }
          onDown={() =>
            void onMove(
              "section",
              desk.sections.map((row) => row.id),
              index,
              1,
            )
          }
          onDone={onDone}
        />
      ))}
      <p className="text-sm leading-7 text-muted">
        اسلایدها بنرهای تصویری صفحه اول هستند. ترتیب نمایش با دکمه‌های بالا و پایین تعیین می‌شود؛
        تاریخ شروع و پایان برای زمان‌بندی اختیاری‌اند.
      </p>
      {desk.banners.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-4 text-sm leading-7 text-muted">
          هنوز اسلایدی ثبت نشده است. از فرم «اسلاید تازه» پایین این قسمت برای ساخت اولین بنر استفاده
          کنید؛ تا وقتی رسانه‌ای انتخاب نکنید بنر بدون تصویر خواهد بود.
        </p>
      ) : null}
      {desk.banners.map((banner, index) => (
        <BannerForm
          key={banner.id}
          banner={banner}
          canUp={index > 0}
          canDown={index < desk.banners.length - 1}
          onUp={() =>
            void onMove(
              "banner",
              desk.banners.map((row) => row.id),
              index,
              -1,
            )
          }
          onDown={() =>
            void onMove(
              "banner",
              desk.banners.map((row) => row.id),
              index,
              1,
            )
          }
          media={desk.media}
          onDone={onDone}
        />
      ))}
      <BannerForm
        banner={null}
        media={desk.media}
        canUp={false}
        canDown={false}
        onUp={() => undefined}
        onDown={() => undefined}
        onDone={onDone}
      />
    </>
  );
}

function CarouselSettingsForm({
  desk,
  onDone,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [autoPlay, setAutoPlay] = useState(desk.carousel.autoPlay);
  const [intervalMs, setIntervalMs] = useState(String(desk.carousel.intervalMs));
  const [message, setMessage] = useState("");
  return (
    <form
      className={`${panelClass} space-y-3 p-4`}
      onSubmit={(event) => {
        event.preventDefault();
        const interval = Number(intervalMs);
        if (!Number.isInteger(interval) || interval < 3000 || interval > 15000) {
          setMessage("فاصله نمایش باید بین ۳ تا ۱۵ ثانیه باشد.");
          return;
        }
        void saveCarouselSettingsFn({ data: { autoPlay, intervalMs: interval } })
          .then(async (result) => {
            if (!result.ok) setMessage(result.message);
            else {
              setMessage("تنظیمات اسلایدر ذخیره شد.");
              await onDone(result);
            }
          })
          .catch(() => setMessage("ذخیره تنظیمات اسلایدر انجام نشد."));
      }}
    >
      <h2 className="font-bold text-forest">رفتار اسلایدر صفحه اول</h2>
      <p className="text-xs leading-6 text-muted">
        این تنظیم روی همه بنرهای فعال صفحه اول اثر می‌گذارد. مثال: ۶۵۰۰ میلی‌ثانیه یعنی هر ۶٫۵ ثانیه
        اسلاید بعدی نمایش داده می‌شود. با غیرفعال‌کردن پخش خودکار، بازدیدکننده همچنان می‌تواند دستی
        بین اسلایدها جابه‌جا شود. تنظیمات کاهش حرکت مرورگر همیشه رعایت می‌شود.
      </p>
      <label className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-forest">
        <input
          type="checkbox"
          checked={autoPlay}
          onChange={(event) => setAutoPlay(event.target.checked)}
        />
        پخش خودکار اسلایدها فعال باشد
      </label>
      <label className="block space-y-1 text-sm">
        <span>فاصله بین اسلایدها (میلی‌ثانیه)</span>
        <input
          className={fieldClass}
          type="number"
          min={3000}
          max={15000}
          step={500}
          value={intervalMs}
          onChange={(event) => setIntervalMs(event.target.value)}
          dir="ltr"
        />
      </label>
      {message ? (
        <p className="text-sm font-bold text-forest" role="status">
          {message}
        </p>
      ) : null}
      <button type="submit" className={buttonPrimary}>
        ذخیره تنظیمات اسلایدر
      </button>
    </form>
  );
}

function StoreLayoutForm({
  desk,
  onDone,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [stickyHeader, setStickyHeader] = useState(desk.layout.stickyHeader);
  const [headerLogoHeight, setHeaderLogoHeight] = useState(String(desk.layout.headerLogoHeight));
  const [footerLogoHeight, setFooterLogoHeight] = useState(String(desk.layout.footerLogoHeight));
  const [footerAlignment, setFooterAlignment] = useState(desk.layout.footerAlignment);
  const [message, setMessage] = useState("");
  return (
    <form
      className={`${panelClass} space-y-3 p-4`}
      onSubmit={(event) => {
        event.preventDefault();
        const headerHeight = Number(headerLogoHeight);
        const footerHeight = Number(footerLogoHeight);
        if (
          !Number.isInteger(headerHeight) ||
          headerHeight < 40 ||
          headerHeight > 80 ||
          !Number.isInteger(footerHeight) ||
          footerHeight < 64 ||
          footerHeight > 144
        ) {
          setMessage("اندازه لوگوی هدر باید ۴۰ تا ۸۰ و لوگوی فوتر ۶۴ تا ۱۴۴ پیکسل باشد.");
          return;
        }
        void saveStoreLayoutFn({
          data: {
            stickyHeader,
            headerLogoHeight: headerHeight,
            footerLogoHeight: footerHeight,
            footerAlignment,
          },
        })
          .then(async (result) => {
            if (!result.ok) setMessage(result.message);
            else {
              setMessage("چیدمان هدر و فوتر ذخیره شد.");
              await onDone(result);
            }
          })
          .catch(() => setMessage("ذخیره چیدمان انجام نشد."));
      }}
    >
      <h2 className="font-bold text-forest">چیدمان هدر و فوتر</h2>
      <p className="text-xs leading-6 text-muted">
        این تنظیمات فقط ظاهر سربرگ و پابرگ عمومی سایت را کنترل می‌کنند و روی محتوا، منوها یا اطلاعات
        سفارش‌ها اثری ندارند. نمونه: اگر هدر ثابت را خاموش کنید، با پایین‌رفتن صفحه سربرگ همراه
        کاربر نمی‌ماند.
      </p>
      <label className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-forest">
        <input
          type="checkbox"
          checked={stickyHeader}
          onChange={(event) => setStickyHeader(event.target.checked)}
        />{" "}
        هدر هنگام پیمایش ثابت بماند
      </label>
      <label className="block space-y-1 text-sm">
        <span>ارتفاع لوگوی هدر (پیکسل، ۴۰ تا ۸۰)</span>
        <input
          className={fieldClass}
          type="number"
          min={40}
          max={80}
          step={1}
          value={headerLogoHeight}
          onChange={(event) => setHeaderLogoHeight(event.target.value)}
          dir="ltr"
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span>ارتفاع لوگوی فوتر (پیکسل، ۶۴ تا ۱۴۴)</span>
        <input
          className={fieldClass}
          type="number"
          min={64}
          max={144}
          step={1}
          value={footerLogoHeight}
          onChange={(event) => setFooterLogoHeight(event.target.value)}
          dir="ltr"
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span>تراز محتوای فوتر</span>
        <select
          className={fieldClass}
          value={footerAlignment}
          onChange={(event) => setFooterAlignment(event.target.value as "start" | "center")}
        >
          <option value="start">ابتدای ستون‌ها</option>
          <option value="center">وسط‌چین</option>
        </select>
      </label>
      {message ? (
        <p className="text-sm font-bold text-forest" role="status">
          {message}
        </p>
      ) : null}
      <button type="submit" className={buttonPrimary}>
        ذخیره چیدمان سایت
      </button>
    </form>
  );
}

function CopyForm({
  desk,
  onDone,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [storyTitle, setStoryTitle] = useState(desk.storyTitle);
  const [storyAbout, setStoryAbout] = useState(desk.storyAbout);
  const [storyPhilosophy, setStoryPhilosophy] = useState(desk.storyPhilosophy);
  const [promo, setPromo] = useState(desk.promo);
  const [message, setMessage] = useState("");
  return (
    <form
      className={`${panelClass} space-y-3 p-4`}
      onSubmit={(event) => {
        event.preventDefault();
        void saveSiteCopyFn({ data: { storyTitle, storyAbout, storyPhilosophy, promo } })
          .then(onDone)
          .catch(() => setMessage("ذخیره انجام نشد."));
      }}
    >
      <h2 className="font-bold text-forest">معرفی و نوار بالا</h2>
      <p className="text-xs leading-6 text-muted">
        عنوان و متن داستان/معرفی فروشگاه و پیام کوتاه نوار بالای سایت را کنترل می‌کند. مثال نوار:
        «ارسال رایگان برای سفارش‌های بالای ... تومان». این متن با شعار برند یکی نیست.
      </p>
      <input
        className={fieldClass}
        value={storyTitle}
        onChange={(event) => setStoryTitle(event.target.value)}
        aria-label="عنوان معرفی"
      />
      <textarea
        className={`${fieldClass} min-h-28`}
        value={storyAbout}
        onChange={(event) => setStoryAbout(event.target.value)}
        aria-label="متن معرفی"
      />
      <textarea
        className={`${fieldClass} min-h-24`}
        value={storyPhilosophy}
        onChange={(event) => setStoryPhilosophy(event.target.value)}
        aria-label="فلسفه"
      />
      <input
        className={fieldClass}
        value={promo}
        onChange={(event) => setPromo(event.target.value)}
        aria-label="نوار بالای سایت"
      />
      {message ? <p className="text-sm font-bold text-forest">{message}</p> : null}
      <button type="submit" className={buttonPrimary}>
        ذخیره معرفی
      </button>
    </form>
  );
}

function BrandSettingsForm({
  desk,
  onDone,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [brandName, setBrandName] = useState(desk.brandName);
  const [tagline, setTagline] = useState(desk.tagline);
  const [copyright, setCopyright] = useState(desk.copyright);
  const [headerLogo, setHeaderLogo] = useState(desk.logos.header);
  const [footerLogo, setFooterLogo] = useState(desk.logos.footer);
  const [message, setMessage] = useState("");
  const logoMedia = desk.media.filter((item) =>
    ["image/png", "image/jpeg", "image/webp"].includes(item.mimeType),
  );
  return (
    <form
      className={`${panelClass} space-y-3 p-4`}
      onSubmit={(event) => {
        event.preventDefault();
        void saveBrandSettingsFn({
          data: { brandName, tagline, copyright, headerLogo, footerLogo },
        })
          .then(async (result) => {
            if (!result.ok) setMessage(result.message);
            else {
              setMessage("تنظیمات برند ذخیره شد.");
              await onDone(result);
            }
          })
          .catch(() => setMessage("ذخیره تنظیمات برند انجام نشد."));
      }}
    >
      <h2 className="font-bold text-forest">هویت برند و لوگوها</h2>
      <p className="text-xs leading-6 text-muted">
        نام برند برای متن جایگزین لوگو، شعار در معرفی برند و کپی‌رایت در فوتر مصرف می‌شود. نمونه
        کپی‌رایت: «© ۲۰۲۶ شاهو؛ تمامی حقوق محفوظ است.»
      </p>
      <p className="text-xs leading-6 text-muted">
        این مقادیر منبع مرکزی هدر و فوتر هستند. می‌توانید لوگو را از کتابخانه رسانه انتخاب کنید یا
        نشانی عمومی HTTPS / مسیر رسمی برند را وارد کنید.
      </p>
      <label className="block space-y-1 text-sm">
        <span>نام برند</span>
        <input
          className={fieldClass}
          value={brandName}
          onChange={(event) => setBrandName(event.target.value)}
          maxLength={80}
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span>شعار فروشگاه</span>
        <input
          className={fieldClass}
          value={tagline}
          onChange={(event) => setTagline(event.target.value)}
          maxLength={180}
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span>متن کپی‌رایت</span>
        <input
          className={fieldClass}
          value={copyright}
          onChange={(event) => setCopyright(event.target.value)}
          maxLength={180}
        />
      </label>
      <div className="space-y-2">
        <MediaChoice
          label="لوگوی هدر از کتابخانه رسانه"
          value={headerLogo}
          media={logoMedia}
          onChange={setHeaderLogo}
          valueMode="url"
        />
        <label className="block space-y-1 text-sm">
          <span>یا نشانی دستی لوگوی هدر</span>
          <input
            className={fieldClass}
            dir="ltr"
            value={headerLogo}
            onChange={(event) => setHeaderLogo(event.target.value)}
            maxLength={500}
            aria-label="نشانی لوگوی هدر"
          />
        </label>
      </div>
      <div className="space-y-2">
        <MediaChoice
          label="لوگوی فوتر از کتابخانه رسانه"
          value={footerLogo}
          media={logoMedia}
          onChange={setFooterLogo}
          valueMode="url"
        />
        <label className="block space-y-1 text-sm">
          <span>یا نشانی دستی لوگوی فوتر</span>
          <input
            className={fieldClass}
            dir="ltr"
            value={footerLogo}
            onChange={(event) => setFooterLogo(event.target.value)}
            maxLength={500}
            aria-label="نشانی لوگوی فوتر"
          />
        </label>
      </div>
      {message ? (
        <p className="text-sm font-bold text-forest" role="status">
          {message}
        </p>
      ) : null}
      <button type="submit" className={buttonPrimary}>
        ذخیره هویت برند
      </button>
    </form>
  );
}

function ProfileForm({
  desk,
  onDone,
}: {
  desk: CmsDesk;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [phone, setPhone] = useState(desk.phone);
  const [supportHours, setSupportHours] = useState(desk.supportHours ?? "");
  const [trackingInstructions, setTrackingInstructions] = useState(desk.trackingInstructions ?? "");
  const [returnInstructions, setReturnInstructions] = useState(desk.returnInstructions ?? "");
  const [whatsapp, setWhatsapp] = useState(desk.whatsapp);
  const [email, setEmail] = useState(desk.email);
  const [address, setAddress] = useState(desk.address);
  const [instagram, setInstagram] = useState(desk.instagram);
  const [telegram, setTelegram] = useState(desk.telegram);
  const [message, setMessage] = useState("");
  return (
    <form
      className={`${panelClass} space-y-3 p-4`}
      onSubmit={(event) => {
        event.preventDefault();
        void saveStoreProfileFn({
          data: {
            phone,
            whatsapp,
            email,
            address,
            instagram,
            telegram,
            supportHours,
            trackingInstructions,
            returnInstructions,
          },
        })
          .then(onDone)
          .catch(() => setMessage("ذخیره انجام نشد."));
      }}
    >
      <h2 className="font-bold text-forest">راه‌های تماس</h2>
      <p className="text-xs leading-6 text-muted">
        اطلاعات واقعی پاسخ‌گویی و نشانی فروشگاه را وارد کنید؛ این داده‌ها ممکن است در فوتر و صفحه
        تماس نمایش داده شوند. نمونه تلفن: ۰۲۱۱۲۳۴۵۶۷۸ و نمونه شبکه اجتماعی:
        https://instagram.com/yourstore
      </p>
      <p className="text-xs leading-6 text-muted">
        خالی بماند تا وقتی شماره، نشانی یا شبکه واقعی را خودتان وارد کنید. مقدار نمونه منتشر
        نمی‌شود.
      </p>
      <input
        className={fieldClass}
        value={phone}
        onChange={(event) => setPhone(event.target.value)}
        aria-label="تلفن"
        placeholder="تلفن"
      />
      <label>
        ساعات پاسخ‌گویی
        <textarea
          className={fieldClass}
          maxLength={600}
          value={supportHours}
          onChange={(event) => setSupportHours(event.target.value)}
        />
      </label>
      <label>
        راهنمای پیگیری سفارش
        <textarea
          className={fieldClass}
          maxLength={600}
          value={trackingInstructions}
          onChange={(event) => setTrackingInstructions(event.target.value)}
        />
      </label>
      <label>
        راهنمای مرجوعی تلفنی
        <textarea
          className={fieldClass}
          maxLength={600}
          value={returnInstructions}
          onChange={(event) => setReturnInstructions(event.target.value)}
        />
      </label>
      <input
        className={fieldClass}
        value={whatsapp}
        onChange={(event) => setWhatsapp(event.target.value)}
        aria-label="واتساپ"
        placeholder="واتساپ"
      />
      <input
        className={fieldClass}
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        aria-label="ایمیل"
        placeholder="ایمیل"
        dir="ltr"
      />
      <textarea
        className={`${fieldClass} min-h-20`}
        value={address}
        onChange={(event) => setAddress(event.target.value)}
        aria-label="نشانی"
        placeholder="نشانی"
      />
      <input
        className={fieldClass}
        value={instagram}
        onChange={(event) => setInstagram(event.target.value)}
        aria-label="اینستاگرام"
        placeholder="اینستاگرام"
        dir="ltr"
      />
      <input
        className={fieldClass}
        value={telegram}
        onChange={(event) => setTelegram(event.target.value)}
        aria-label="تلگرام"
        placeholder="تلگرام"
        dir="ltr"
      />
      {message ? <p className="text-sm font-bold text-forest">{message}</p> : null}
      <button type="submit" className={buttonPrimary}>
        ذخیره تماس
      </button>
    </form>
  );
}

function SectionForm({
  section,
  canUp,
  canDown,
  onUp,
  onDown,
  onDone,
}: {
  section: CmsSection;
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [title, setTitle] = useState(section.title);
  const [subtitle, setSubtitle] = useState(section.subtitle);
  const [body, setBody] = useState(section.body);
  const [isActive, setIsActive] = useState(section.isActive);
  const [limit, setLimit] = useState(String(section.config.limit ?? 4));
  const [flags, setFlags] = useState<SectionFlag[]>(section.config.flags ?? []);
  const [items, setItems] = useState(section.config.items ?? [{ title: "", text: "" }]);
  const [message, setMessage] = useState("");
  const product = isProductSection(section.sectionType);
  const label = isSectionType(section.sectionType)
    ? SECTION_LABELS[section.sectionType]
    : section.sectionType;

  function toggleFlag(flag: SectionFlag) {
    setFlags((current) =>
      current.includes(flag) ? current.filter((item) => item !== flag) : [...current, flag],
    );
  }

  return (
    <form
      className={`${panelClass} space-y-3 p-4`}
      onSubmit={(event) => {
        event.preventDefault();
        const parsedLimit = parseWhole(limit);
        if (product && (parsedLimit === null || parsedLimit < 1 || parsedLimit > 12)) {
          setMessage("تعداد نمایش باید عدد ۱ تا ۱۲ باشد.");
          return;
        }
        void saveSectionFn({
          data: {
            id: section.id,
            title,
            subtitle,
            body,
            isActive,
            config: product
              ? { limit: parsedLimit ?? 4, flags }
              : section.sectionType === "brand_benefits"
                ? { items }
                : {},
          },
        })
          .then(onDone)
          .catch(() => setMessage("ذخیره انجام نشد."));
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold text-forest">{label}</h2>
        <p className="text-xs leading-6 text-muted">
          عنوان و زیرعنوان روی کارت این بخش در صفحه اول دیده می‌شود. بخش محصولی تعداد و ویژگی‌های
          نمایشی را تعیین می‌کند؛ فعال‌بودن یعنی امکان نمایش عمومی، به شرط آنکه خود بخش از نوع قابل
          نمایش باشد.
        </p>
        <button type="button" className={buttonGhost} disabled={!canUp} onClick={onUp}>
          بالاتر
        </button>
        <button type="button" className={buttonGhost} disabled={!canDown} onClick={onDown}>
          پایین‌تر
        </button>
      </div>
      {!isPublicHomeSection(section) ? (
        <p className="text-sm leading-7 text-muted">
          این بخش در صفحه اول نمایش داده نمی‌شود؛ اطلاعات و ترتیب آن در مدیریت حفظ شده است.
        </p>
      ) : null}
      <input
        className={fieldClass}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        aria-label="عنوان بخش"
      />
      <input
        className={fieldClass}
        value={subtitle}
        onChange={(event) => setSubtitle(event.target.value)}
        aria-label="زیرعنوان بخش"
      />
      <textarea
        className={`${fieldClass} min-h-24`}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        aria-label="متن بخش"
      />
      {section.sectionType === "brand_benefits"
        ? items.map((item, index) => (
            <div key={`${section.id}-item-${index}`} className="grid gap-2 sm:grid-cols-2">
              <input
                className={fieldClass}
                value={item.title}
                aria-label="عنوان تعهد"
                onChange={(event) =>
                  setItems((current) =>
                    current.map((row, rowIndex) =>
                      rowIndex === index ? { ...row, title: event.target.value } : row,
                    ),
                  )
                }
              />
              <input
                className={fieldClass}
                value={item.text}
                aria-label="متن تعهد"
                onChange={(event) =>
                  setItems((current) =>
                    current.map((row, rowIndex) =>
                      rowIndex === index ? { ...row, text: event.target.value } : row,
                    ),
                  )
                }
              />
            </div>
          ))
        : null}
      {section.sectionType === "brand_benefits" ? (
        <button
          type="button"
          className={buttonGhost}
          onClick={() =>
            setItems((current) =>
              current.length >= 6 ? current : [...current, { title: "", text: "" }],
            )
          }
        >
          تعهد تازه
        </button>
      ) : null}
      {product ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <input
            className={`${fieldClass} max-w-24`}
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
            aria-label="تعداد نمایش"
            inputMode="numeric"
          />
          {PRODUCT_FLAGS.map((flag) => (
            <label key={flag} className="inline-flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={flags.includes(flag)}
                onChange={() => toggleFlag(flag)}
              />
              {FLAG_LABELS[flag]}
            </label>
          ))}
        </div>
      ) : null}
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
        ذخیره بخش
      </button>
    </form>
  );
}

function BannerForm({
  banner,
  media,
  canUp,
  canDown,
  onUp,
  onDown,
  onDone,
}: {
  banner: CmsBanner | null;
  media: CmsDesk["media"];
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
  onDone: (result: CmsResult) => Promise<void>;
}) {
  const [title, setTitle] = useState(banner?.title ?? "");
  const [subtitle, setSubtitle] = useState(banner?.subtitle ?? "");
  const [body, setBody] = useState(banner?.body ?? "");
  const [ctaLabel, setCtaLabel] = useState(banner?.ctaLabel ?? "");
  const [ctaHref, setCtaHref] = useState(banner?.ctaHref ?? "/products");
  const [isActive, setIsActive] = useState(banner?.isActive ?? true);
  const [startsOn, setStartsOn] = useState(banner?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(banner?.endsOn ?? "");
  const [desktopMediaId, setDesktopMediaId] = useState(banner?.desktopMediaId ?? "");
  const [mobileMediaId, setMobileMediaId] = useState(banner?.mobileMediaId ?? "");
  const [message, setMessage] = useState("");
  return (
    <form
      className={`${panelClass} space-y-3 p-4`}
      onSubmit={(event) => {
        event.preventDefault();
        void saveBannerFn({
          data: {
            id: banner?.id,
            title,
            subtitle,
            body,
            ctaLabel,
            ctaHref,
            isActive,
            startsOn,
            endsOn,
            desktopMediaId: desktopMediaId || null,
            mobileMediaId: mobileMediaId || null,
          },
        })
          .then(async (result) => {
            if (result.ok && !banner) {
              setTitle("");
              setSubtitle("");
              setBody("");
              setCtaLabel("");
              setCtaHref("/products");
              setIsActive(true);
              setStartsOn("");
              setEndsOn("");
              setDesktopMediaId("");
              setMobileMediaId("");
            }
            await onDone(result);
          })
          .catch(() => setMessage("ذخیره انجام نشد."));
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold text-forest">{banner ? "اسلاید" : "اسلاید تازه"}</h2>
        <p className="w-full text-xs leading-6 text-muted">
          اسلاید یک بنر تصویری صفحه اول است. عنوان و متن، پیام را می‌سازند؛ متن دکمه و نشانی آن مقصد
          کلیک را مشخص می‌کند. مثال: «مشاهده محصولات» و /products. تاریخ شروع/پایان اختیاری‌اند؛
          تصویر دسکتاپ و موبایل را جدا انتخاب کنید.
        </p>
        {banner ? (
          <>
            <button type="button" className={buttonGhost} disabled={!canUp} onClick={onUp}>
              بالاتر
            </button>
            <button type="button" className={buttonGhost} disabled={!canDown} onClick={onDown}>
              پایین‌تر
            </button>
          </>
        ) : null}
      </div>
      <input
        className={fieldClass}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        aria-label="عنوان اسلاید"
      />
      <input
        className={fieldClass}
        value={subtitle}
        onChange={(event) => setSubtitle(event.target.value)}
        aria-label="زیرعنوان اسلاید"
      />
      <textarea
        className={`${fieldClass} min-h-24`}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        aria-label="متن اسلاید"
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className={fieldClass}
          value={ctaLabel}
          onChange={(event) => setCtaLabel(event.target.value)}
          aria-label="متن دکمه"
        />
        <input
          className={fieldClass}
          value={ctaHref}
          onChange={(event) => setCtaHref(event.target.value)}
          aria-label="نشانی دکمه"
          dir="ltr"
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className={fieldClass}
          type="date"
          value={startsOn}
          onChange={(event) => setStartsOn(event.target.value)}
          aria-label="شروع نمایش"
        />
        <input
          className={fieldClass}
          type="date"
          value={endsOn}
          onChange={(event) => setEndsOn(event.target.value)}
          aria-label="پایان نمایش"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <MediaChoice
          label="تصویر دسکتاپ"
          value={desktopMediaId}
          media={media}
          onChange={setDesktopMediaId}
        />
        <MediaChoice
          label="تصویر موبایل"
          value={mobileMediaId}
          media={media}
          onChange={setMobileMediaId}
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
        ذخیره اسلاید
      </button>
    </form>
  );
}
