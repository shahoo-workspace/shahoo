/**
 * Active payment gateway resolution. Exactly one online gateway is active at a
 * time (PAYMENT_PROVIDER). Everything fails closed: a missing/invalid variable
 * means "no online payment", never a fallback to another gateway.
 *
 *   PAYMENT_PROVIDER=payping   -> existing dedicated PayPing lifecycle (payping-lifecycle.ts)
 *   PAYMENT_PROVIDER=zarinpal  -> ZARINPAL_MERCHANT_ID (+ ZARINPAL_SANDBOX=1 for sandbox)
 *   PAYMENT_PROVIDER=zibal     -> ZIBAL_MERCHANT (merchant "zibal" = Zibal sandbox)
 *   PAYMENT_PROVIDER=sandbox   -> PAYMENT_SANDBOX_SECRET (local staff-approved test gateway)
 *
 * Real money (non-sandbox) additionally requires NODE_ENV=production and PAYMENT_LIVE=1.
 * Callback URLs are derived only from APP_URL: <APP_URL>/api/payment/gateway/<key>/callback.
 */
import { payPingConfigured } from "../payping.ts";
import { sandboxGateway } from "./sandbox.ts";
import type { GatewayKey, PaymentGateway } from "./types.ts";
import { zarinpalGateway } from "./zarinpal.ts";
import { zibalGateway } from "./zibal.ts";

export type { GatewayKey, PaymentGateway } from "./types.ts";

export const GATEWAY_LABELS: Record<GatewayKey, string> = {
  payping: "پی‌پینگ",
  zarinpal: "زرین‌پال",
  zibal: "زیبال",
  sandbox: "درگاه آزمایشی",
};

export function selectedGatewayKey(env: NodeJS.ProcessEnv = process.env): GatewayKey | null {
  const key = env.PAYMENT_PROVIDER?.trim().toLowerCase();
  return key === "payping" || key === "zarinpal" || key === "zibal" || key === "sandbox"
    ? key
    : null;
}

function appOrigin(env: NodeJS.ProcessEnv): URL | null {
  try {
    const url = new URL(env.APP_URL?.trim() ?? "");
    if (url.username || url.password || (url.protocol !== "https:" && url.protocol !== "http:"))
      return null;
    return url;
  } catch {
    return null;
  }
}

/** Callback URL for a generic gateway. HTTPS is mandatory unless the gateway itself is a sandbox. */
export function gatewayCallbackUrl(
  key: Exclude<GatewayKey, "payping">,
  env: NodeJS.ProcessEnv = process.env,
  allowHttp = false,
): string | null {
  const origin = appOrigin(env);
  if (!origin) return null;
  const localHttp =
    origin.protocol === "http:" &&
    (allowHttp || ["localhost", "127.0.0.1"].includes(origin.hostname));
  if (origin.protocol !== "https:" && !localHttp) return null;
  return new URL(`/api/payment/gateway/${key}/callback`, origin).href;
}

function realMoneyAllowed(env: NodeJS.ProcessEnv): boolean {
  return env.NODE_ENV === "production" && env.PAYMENT_LIVE === "1";
}

export function sandboxGatewayAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  const secret = env.PAYMENT_SANDBOX_SECRET?.trim() ?? "";
  if (secret.length < 32) return false;
  return env.NODE_ENV !== "production" || env.PAYMENT_SANDBOX_ALLOW_PRODUCTION === "1";
}

/** Resolve the configured (active) non-PayPing gateway, or null. */
export function resolveGateway(env: NodeJS.ProcessEnv = process.env): PaymentGateway | null {
  return resolveGatewayByKey(selectedGatewayKey(env), env);
}

/**
 * Resolve a gateway by key regardless of which one is active, so callbacks and
 * reconciliation for in-flight attempts keep working after the owner switches
 * PAYMENT_PROVIDER. Credentials must still be present and valid.
 */
export function resolveGatewayByKey(
  key: GatewayKey | string | null,
  env: NodeJS.ProcessEnv = process.env,
): PaymentGateway | null {
  if (key === "zarinpal") {
    const merchantId = env.ZARINPAL_MERCHANT_ID?.trim() ?? "";
    const sandbox = env.ZARINPAL_SANDBOX === "1";
    if (!/^[0-9a-fA-F-]{36}$/.test(merchantId)) return null;
    if (!sandbox && !realMoneyAllowed(env)) return null;
    if (!gatewayCallbackUrl("zarinpal", env, sandbox)) return null;
    return zarinpalGateway({ merchantId, sandbox });
  }
  if (key === "zibal") {
    const merchant = env.ZIBAL_MERCHANT?.trim() ?? "";
    const sandbox = merchant === "zibal";
    if (!/^[A-Za-z0-9_-]{4,64}$/.test(merchant)) return null;
    if (!sandbox && !realMoneyAllowed(env)) return null;
    if (!gatewayCallbackUrl("zibal", env, sandbox)) return null;
    return zibalGateway({ merchant });
  }
  if (key === "sandbox") {
    if (!sandboxGatewayAllowed(env) || !gatewayCallbackUrl("sandbox", env, true)) return null;
    return sandboxGateway(env.PAYMENT_SANDBOX_SECRET!.trim());
  }
  return null;
}

export type OnlinePaymentInfo = { key: GatewayKey; label: string; sandbox: boolean };

/** What the storefront may offer right now (null = only "unpaid order" checkout). */
export function onlinePaymentInfo(env: NodeJS.ProcessEnv = process.env): OnlinePaymentInfo | null {
  const key = selectedGatewayKey(env);
  if (key === "payping")
    return payPingConfigured(env) ? { key, label: GATEWAY_LABELS.payping, sandbox: false } : null;
  const gateway = resolveGateway(env);
  if (!gateway) return null;
  return {
    key: gateway.key,
    label: gateway.label,
    sandbox: gateway.key === "sandbox" || gateway.label.includes("آزمایشی"),
  };
}

/** Non-secret readiness summary for health/admin (no keys, no URLs with secrets). */
export function paymentReadiness(env: NodeJS.ProcessEnv = process.env) {
  const info = onlinePaymentInfo(env);
  return {
    selected: selectedGatewayKey(env),
    active: info?.key ?? null,
    label: info?.label ?? null,
    sandbox: info?.sandbox ?? false,
    live: Boolean(info && !info.sandbox),
  };
}
