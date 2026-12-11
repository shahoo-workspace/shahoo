/**
 * SMS provider layer.
 *
 * Every adapter implements the same contract:
 *  - `sendOtp(mobile, code)`: login code (template/pattern when configured).
 *  - `sendTemplate(mobile, templateId, params)`: transactional order messages.
 *  - `send(mobile, text)`: free text (needs a dedicated sender line on most panels).
 *
 * Error vocabulary (stable strings, never provider payloads):
 *  - `sms_delivery_unknown`: the request may have reached the provider (timeout/5xx/malformed acceptance).
 *    Callers must NOT retry automatically, or the customer may get duplicates.
 *  - `sms_rejected` / `sms_http_failed`: provider rejected the request.
 *  - `sms_unconfigured` / `sms_template_required` / `sms_invalid_input`: local config/input.
 *
 * Live sending is fail-closed: NODE_ENV=production + SMS_MODE=live + SMS_LIVE=1 +
 * SMS_PROVIDER + the provider's credentials. Anything else resolves to null.
 */
import { OTP_LENGTH } from "../auth/policy.ts";
import { mockSmsAllowed } from "../env/runtime.ts";

export type SmsProviderKey = "smsir" | "kavenegar" | "melipayamak" | "ippanel" | "mock";
/** Ordered, named template parameters. Order matters for positional panels. */
export type SmsParams = ReadonlyArray<readonly [name: string, value: string]>;
export type SmsSendResult = { messageId: string | null };

export interface SmsProvider {
  key: SmsProviderKey;
  send(mobile: string, message: string): Promise<void>;
  sendOtp?(mobile: string, code: string): Promise<void>;
  sendTemplate?(mobile: string, templateId: string, params: SmsParams): Promise<SmsSendResult>;
}

export const SMS_PROVIDER_LABELS: Record<SmsProviderKey, string> = {
  smsir: "SMS.ir",
  kavenegar: "کاوه‌نگار",
  melipayamak: "ملی‌پیامک",
  ippanel: "IPPanel / فراز اس‌ام‌اس",
  mock: "شبیه‌ساز توسعه",
};

const MOBILE = /^09\d{9}$/;
/** Resolve global fetch at call time so tests and instrumentation can replace it. */
const lazyFetch: typeof fetch = (input, init) => fetch(input, init);
const TIMEOUT_MS = 8000;

export function smsLive(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    env.NODE_ENV === "production" &&
    env.SMS_MODE?.trim().toLowerCase() === "live" &&
    env.SMS_LIVE === "1" &&
    Boolean(env.SMS_PROVIDER?.trim())
  );
}

export type SmsMode = "disabled" | "sandbox" | "live";

export function smsMode(env: NodeJS.ProcessEnv = process.env): SmsMode {
  const mode = env.SMS_MODE?.trim().toLowerCase();
  return mode === "sandbox" || mode === "live" ? mode : "disabled";
}

function normalizeKey(raw: string | undefined): SmsProviderKey | null {
  const key = raw?.trim().toLowerCase() ?? "";
  if (key === "smsir" || key === "sms.ir") return "smsir";
  if (key === "kavenegar") return "kavenegar";
  if (key === "melipayamak" || key === "payamak-panel") return "melipayamak";
  if (key === "ippanel" || key === "farazsms" || key === "faraz") return "ippanel";
  if (key === "mock") return "mock";
  return null;
}

/** Template ids per business event. OTP keeps the historical SMS.ir variable for compatibility. */
export type SmsTemplateEvent =
  "otp" | "order.placed" | "order.paid" | "order.status" | "order.shipment";
const TEMPLATE_ENV: Record<SmsTemplateEvent, string> = {
  otp: "SMS_TEMPLATE_OTP",
  "order.placed": "SMS_TEMPLATE_ORDER_PLACED",
  "order.paid": "SMS_TEMPLATE_ORDER_PAID",
  "order.status": "SMS_TEMPLATE_ORDER_STATUS",
  "order.shipment": "SMS_TEMPLATE_ORDER_SHIPMENT",
};

export function smsTemplateId(
  event: SmsTemplateEvent,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const value =
    env[TEMPLATE_ENV[event]]?.trim() ||
    (event === "otp" ? env.SMS_IR_OTP_TEMPLATE_ID?.trim() : "") ||
    "";
  return /^[A-Za-z0-9_.-]{1,80}$/.test(value) ? value : null;
}

export function resolveSmsProvider(env: NodeJS.ProcessEnv = process.env): SmsProvider | null {
  const key = normalizeKey(env.SMS_PROVIDER);
  const mode = smsMode(env);
  const legacyDevelopmentMock =
    !env.SMS_MODE?.trim() && env.NODE_ENV !== "production" && key === "mock";
  if ((mode === "sandbox" || legacyDevelopmentMock) && key === "mock") {
    if (!mockSmsAllowed(env)) return null;
    return mockSmsProvider();
  }
  if (mode !== "live" || !smsLive(env) || !key || key === "mock") return null;
  const otpTemplate = smsTemplateId("otp", env);
  const sender = env.SMS_SENDER?.trim() ?? "";
  if (key === "smsir") {
    const apiKey = env.SMS_IR_API_KEY?.trim() || env.SMS_API_KEY?.trim() || "";
    const templateId = Number(otpTemplate);
    if (!apiKey || !Number.isSafeInteger(templateId) || templateId < 1) return null;
    return smsIrProvider(apiKey, templateId, sender);
  }
  if (key === "kavenegar") {
    const apiKey = env.SMS_API_KEY?.trim() ?? "";
    return apiKey ? kavenegarProvider(apiKey, sender, otpTemplate) : null;
  }
  if (key === "melipayamak") {
    const username = env.MELIPAYAMAK_USERNAME?.trim() ?? "";
    const password = env.MELIPAYAMAK_PASSWORD?.trim() || env.SMS_API_KEY?.trim() || "";
    return username && password
      ? melipayamakProvider(username, password, sender, otpTemplate)
      : null;
  }
  if (key === "ippanel") {
    const apiKey = env.SMS_API_KEY?.trim() ?? "";
    return apiKey && sender ? ippanelProvider(apiKey, sender, otpTemplate) : null;
  }
  return null;
}

/** Non-secret readiness summary for health/admin screens. */
export function smsReadiness(env: NodeJS.ProcessEnv = process.env) {
  const key = normalizeKey(env.SMS_PROVIDER);
  const provider = resolveSmsProvider(env);
  return {
    mode: smsMode(env),
    provider: key,
    label: key ? SMS_PROVIDER_LABELS[key] : null,
    ready: Boolean(provider),
    otpTemplate: Boolean(smsTemplateId("otp", env)),
    orderNotifications: smsOrderNotificationsEnabled(env),
    templates: Object.fromEntries(
      (Object.keys(TEMPLATE_ENV) as SmsTemplateEvent[]).map((event) => [
        event,
        Boolean(smsTemplateId(event, env)),
      ]),
    ),
  };
}

/** Transactional order SMS are opt-in on top of a live provider. */
export function smsOrderNotificationsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.SMS_ORDER_NOTIFICATIONS !== "1") return false;
  return smsMode(env) === "sandbox" ? mockSmsAllowed(env) : smsLive(env);
}

function assertMobile(mobile: string) {
  if (!MOBILE.test(mobile)) throw new Error("sms_invalid_input");
}

function assertOtp(code: string) {
  if (code.length !== OTP_LENGTH || !/^\d+$/.test(code)) throw new Error("sms_invalid_input");
}

/** Shared transport: network/timeout/5xx are "unknown" (may have been sent). */
async function call(url: string, init: RequestInit, fetcher: typeof fetch): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new Error("sms_delivery_unknown");
  }
  if (response.status >= 500 || response.status === 408) throw new Error("sms_delivery_unknown");
  if (!response.ok) throw new Error("sms_http_failed");
  try {
    return await response.json();
  } catch {
    throw new Error("sms_delivery_unknown");
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function mockSmsProvider(): SmsProvider {
  return {
    key: "mock",
    async send() {},
    async sendOtp() {},
    async sendTemplate() {
      return { messageId: `mock-${crypto.randomUUID()}` };
    },
  };
}

// ---------------------------------------------------------------- SMS.ir
type SmsIrResponse = {
  status?: unknown;
  data?: { messageId?: unknown; packId?: unknown; cost?: unknown };
};

export function smsIrProvider(
  apiKey: string,
  templateId: number,
  sender = "",
  fetcher: typeof fetch = lazyFetch,
): SmsProvider {
  const headers = {
    "content-type": "application/json",
    accept: "application/json",
    "x-api-key": apiKey,
  };
  const verify = async (
    mobile: string,
    template: number,
    parameters: Array<{ name: string; value: string }>,
  ) => {
    assertMobile(mobile);
    if (!apiKey || !Number.isSafeInteger(template) || template < 1)
      throw new Error("sms_unconfigured");
    const payload = record(
      await call(
        "https://api.sms.ir/v1/send/verify",
        {
          method: "POST",
          headers,
          body: JSON.stringify({ mobile: mobile.slice(1), templateId: template, parameters }),
        },
        fetcher,
      ),
    ) as SmsIrResponse | null;
    if (
      !payload ||
      payload.status !== 1 ||
      !payload.data ||
      !Number.isSafeInteger(payload.data.messageId) ||
      Number(payload.data.messageId) <= 0
    ) {
      throw new Error("sms_rejected");
    }
    return { messageId: String(payload.data.messageId) };
  };
  return {
    key: "smsir",
    async sendOtp(mobile, code) {
      assertMobile(mobile);
      assertOtp(code);
      await verify(mobile, templateId, [{ name: "Code", value: code }]);
    },
    async sendTemplate(mobile, template, params) {
      return verify(
        mobile,
        Number(template),
        params.map(([name, value]) => ({ name, value })),
      );
    },
    async send(mobile, message) {
      assertMobile(mobile);
      if (!sender) throw new Error("smsir_otp_template_required");
      const payload = record(
        await call(
          "https://api.sms.ir/v1/send/bulk",
          {
            method: "POST",
            headers,
            body: JSON.stringify({
              lineNumber: Number(sender),
              messageText: message,
              mobiles: [mobile],
            }),
          },
          fetcher,
        ),
      ) as SmsIrResponse | null;
      if (!payload || payload.status !== 1) throw new Error("sms_rejected");
    },
  };
}

// ---------------------------------------------------------------- Kavenegar
/** Kavenegar lookup tokens cannot contain spaces; a ZWNJ keeps Persian words readable. */
function kavenegarToken(value: string): string {
  return value.trim().replace(/\s+/g, "‌").slice(0, 100);
}

export function kavenegarProvider(
  apiKey: string,
  sender: string,
  otpTemplate: string | null = null,
  fetcher: typeof fetch = lazyFetch,
): SmsProvider {
  const base = `https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}`;
  const accepted = (payload: unknown) => {
    const result = record(record(payload)?.return);
    if (result?.status !== 200) throw new Error("sms_rejected");
    const entries = record(payload)?.entries;
    const first = Array.isArray(entries) ? record(entries[0]) : null;
    return { messageId: first?.messageid !== undefined ? String(first.messageid) : null };
  };
  const lookup = async (mobile: string, template: string, params: SmsParams) => {
    assertMobile(mobile);
    if (!apiKey) throw new Error("sms_unconfigured");
    const body = new URLSearchParams({ receptor: mobile, template });
    const names = ["token", "token2", "token3"];
    params.slice(0, 3).forEach(([, value], index) => body.set(names[index], kavenegarToken(value)));
    return accepted(
      await call(
        `${base}/verify/lookup.json`,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body,
        },
        fetcher,
      ),
    );
  };
  const send = async (mobile: string, message: string) => {
    assertMobile(mobile);
    if (!apiKey) throw new Error("sms_unconfigured");
    const payload = new URLSearchParams({ receptor: mobile, message });
    if (sender) payload.set("sender", sender);
    accepted(
      await call(
        `${base}/sms/send.json`,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: payload,
        },
        fetcher,
      ),
    );
  };
  return {
    key: "kavenegar",
    send,
    async sendOtp(mobile, code) {
      assertOtp(code);
      if (otpTemplate) await lookup(mobile, otpTemplate, [["Code", code]]);
      else await send(mobile, `کد ورود شاهو: ${code}`);
    },
    sendTemplate: lookup,
  };
}

// ---------------------------------------------------------------- Melipayamak (REST console)
export function melipayamakProvider(
  username: string,
  password: string,
  sender: string,
  otpTemplate: string | null = null,
  fetcher: typeof fetch = lazyFetch,
): SmsProvider {
  const base = "https://rest.payamak-panel.com/api/SendSMS";
  const accepted = (payload: unknown) => {
    const p = record(payload);
    // RetStatus 1 = accepted; Value is the recId (a long numeric string on success).
    if (!p || Number(p.RetStatus) !== 1 || typeof p.Value !== "string" || p.Value.length < 5)
      throw new Error("sms_rejected");
    return { messageId: p.Value };
  };
  const shared = async (mobile: string, bodyId: string, params: SmsParams) => {
    assertMobile(mobile);
    if (!/^\d{1,12}$/.test(bodyId)) throw new Error("sms_unconfigured");
    // Pattern variables are positional and ";"-separated.
    const text = params.map(([, value]) => value.replaceAll(";", "،")).join(";");
    return accepted(
      await call(
        `${base}/BaseServiceNumber`,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ username, password, text, to: mobile, bodyId }),
        },
        fetcher,
      ),
    );
  };
  const send = async (mobile: string, message: string) => {
    assertMobile(mobile);
    if (!sender) throw new Error("sms_template_required");
    accepted(
      await call(
        `${base}/SendSMS`,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            username,
            password,
            to: mobile,
            from: sender,
            text: message,
            isflash: "false",
          }),
        },
        fetcher,
      ),
    );
  };
  return {
    key: "melipayamak",
    send,
    async sendOtp(mobile, code) {
      assertOtp(code);
      if (otpTemplate) await shared(mobile, otpTemplate, [["Code", code]]);
      else await send(mobile, `کد ورود شاهو: ${code}`);
    },
    sendTemplate: shared,
  };
}

// ---------------------------------------------------------------- IPPanel / FarazSMS (REST v1)
export function ippanelProvider(
  apiKey: string,
  sender: string,
  otpTemplate: string | null = null,
  fetcher: typeof fetch = lazyFetch,
): SmsProvider {
  const base = "https://api2.ippanel.com/api/v1/sms";
  const headers = {
    "content-type": "application/json",
    accept: "application/json",
    apikey: apiKey,
  };
  const accepted = (payload: unknown) => {
    const p = record(payload);
    if (!p || String(p.status).toUpperCase() !== "OK") throw new Error("sms_rejected");
    const data = record(p.data);
    return { messageId: data?.message_id !== undefined ? String(data.message_id) : null };
  };
  const pattern = async (mobile: string, code: string, params: SmsParams) => {
    assertMobile(mobile);
    if (!apiKey || !sender) throw new Error("sms_unconfigured");
    return accepted(
      await call(
        `${base}/pattern/normal/send`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            code,
            sender,
            recipient: `+98${mobile.slice(1)}`,
            variable: Object.fromEntries(params),
          }),
        },
        fetcher,
      ),
    );
  };
  const send = async (mobile: string, message: string) => {
    assertMobile(mobile);
    if (!apiKey || !sender) throw new Error("sms_unconfigured");
    accepted(
      await call(
        `${base}/send/webservice/single`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ recipient: [`+98${mobile.slice(1)}`], sender, message }),
        },
        fetcher,
      ),
    );
  };
  return {
    key: "ippanel",
    send,
    async sendOtp(mobile, code) {
      assertOtp(code);
      if (otpTemplate) await pattern(mobile, otpTemplate, [["Code", code]]);
      else await send(mobile, `کد ورود شاهو: ${code}`);
    },
    sendTemplate: pattern,
  };
}
