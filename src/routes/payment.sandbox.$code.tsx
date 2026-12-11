import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  buttonGhost,
  buttonPrimary,
  pageKicker,
  pageTitle,
  panelClass,
} from "@/components/site/ui";
import { formatTomanFromIrr } from "@/lib/format";
import { noindex } from "@/lib/seo";
import { sandboxDecideFn, sandboxPaymentDetailsFn } from "@/server/payments/api";

/** Simulated bank page for the sandbox gateway. Only staff can approve or decline. */
export const Route = createFileRoute("/payment/sandbox/$code")({
  loader: ({ params }) =>
    sandboxPaymentDetailsFn({ data: { code: params.code } }).catch(() => ({
      enabled: false as const,
    })),
  head: () => ({ meta: [{ title: "درگاه آزمایشی | شاهو" }, noindex] }),
  component: SandboxPaymentPage,
});

function SandboxPaymentPage() {
  const details = Route.useLoaderData();
  const { code } = Route.useParams();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function decide(outcome: "success" | "failed") {
    setPending(true);
    setError("");
    try {
      const result = await sandboxDecideFn({ data: { code, outcome } });
      window.location.assign(result.location);
    } catch {
      setError("ثبت نتیجه انجام نشد. ممکن است این تلاش قبلاً بسته شده باشد.");
      setPending(false);
    }
  }

  return (
    <section className="mx-auto max-w-xl px-4 py-10">
      <p className={pageKicker}>محیط آزمایشی</p>
      <h1 className={pageTitle}>درگاه پرداخت آزمایشی</h1>
      <div className={`${panelClass} mt-6 space-y-4 p-6 text-sm leading-8`}>
        <p className="rounded-2xl border border-gold/50 bg-cream p-3 font-bold">
          این صفحه یک درگاه واقعی نیست و هیچ پولی جابه‌جا نمی‌شود. فقط برای آزمون سرور و فرایند
          سفارش است.
        </p>
        {!details.enabled ? <p>درگاه آزمایشی فعال نیست.</p> : null}
        {details.enabled && !details.staff ? (
          <p>
            تأیید یا رد پرداخت آزمایشی فقط با ورود مدیر (دسترسی ثبت سفارش) ممکن است. در همین مرورگر
            وارد{" "}
            <a className="underline" href="/admin">
              پنل مدیریت
            </a>{" "}
            شوید و صفحه را تازه کنید.
          </p>
        ) : null}
        {details.enabled && details.staff && !details.found ? (
          <p>تلاش پرداختی با این شناسه پیدا نشد.</p>
        ) : null}
        {details.enabled && details.staff && details.found ? (
          <>
            <p>
              سفارش: <strong dir="ltr">{details.publicCode}</strong>
            </p>
            <p>
              مبلغ: <strong>{formatTomanFromIrr(details.amountIrr)}</strong>
            </p>
            <p>
              وضعیت تلاش: <span dir="ltr">{details.state}</span>
            </p>
            {details.state === "redirect_pending" ? (
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className={buttonPrimary}
                  disabled={pending}
                  onClick={() => void decide("success")}
                >
                  پرداخت موفق (شبیه‌سازی)
                </button>
                <button
                  type="button"
                  className={buttonGhost}
                  disabled={pending}
                  onClick={() => void decide("failed")}
                >
                  پرداخت ناموفق / انصراف
                </button>
              </div>
            ) : (
              <Link
                className="underline"
                to="/order/$orderId"
                params={{ orderId: details.publicCode }}
              >
                بازگشت به سفارش
              </Link>
            )}
          </>
        ) : null}
        {error ? (
          <p role="alert" className="font-bold">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
