import assert from "node:assert/strict";
import test from "node:test";
import {
  ippanelProvider,
  kavenegarProvider,
  melipayamakProvider,
  resolveSmsProvider,
  smsIrProvider,
  smsOrderNotificationsEnabled,
  smsReadiness,
  smsTemplateId,
} from "./providers.ts";
import { normalizeSmsRecipient } from "../notify/sms-outbox.ts";

function capture(response: unknown, status = 200) {
  const seen: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    seen.push({ url: String(input), init });
    return new Response(JSON.stringify(response), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
  return { seen, fetcher };
}

const LIVE = { NODE_ENV: "production", SMS_MODE: "live", SMS_LIVE: "1" };

test("resolver supports every adapter and stays closed without credentials", () => {
  const env = (extra: Record<string, string>) => ({ ...LIVE, ...extra }) as NodeJS.ProcessEnv;
  assert.equal(
    resolveSmsProvider(env({ SMS_PROVIDER: "kavenegar", SMS_API_KEY: "k" }))?.key,
    "kavenegar",
  );
  assert.equal(
    resolveSmsProvider(
      env({ SMS_PROVIDER: "melipayamak", MELIPAYAMAK_USERNAME: "u", MELIPAYAMAK_PASSWORD: "p" }),
    )?.key,
    "melipayamak",
  );
  assert.equal(
    resolveSmsProvider(env({ SMS_PROVIDER: "farazsms", SMS_API_KEY: "k", SMS_SENDER: "3000505" }))
      ?.key,
    "ippanel",
  );
  assert.equal(
    resolveSmsProvider(env({ SMS_PROVIDER: "ippanel", SMS_API_KEY: "k" })),
    null,
    "ippanel needs a sender line",
  );
  assert.equal(
    resolveSmsProvider(env({ SMS_PROVIDER: "melipayamak", MELIPAYAMAK_USERNAME: "u" })),
    null,
  );
  assert.equal(
    resolveSmsProvider(env({ SMS_PROVIDER: "smsir", SMS_IR_API_KEY: "k", SMS_TEMPLATE_OTP: "123" }))
      ?.key,
    "smsir",
  );
  assert.equal(
    resolveSmsProvider({
      SMS_PROVIDER: "kavenegar",
      SMS_API_KEY: "k",
      SMS_MODE: "live",
      SMS_LIVE: "1",
    } as NodeJS.ProcessEnv),
    null,
    "never live outside production",
  );
});

test("template ids are validated and OTP keeps the legacy SMS.ir variable", () => {
  assert.equal(smsTemplateId("otp", { SMS_IR_OTP_TEMPLATE_ID: "456" } as NodeJS.ProcessEnv), "456");
  assert.equal(
    smsTemplateId("order.paid", { SMS_TEMPLATE_ORDER_PAID: "shahoo-paid" } as NodeJS.ProcessEnv),
    "shahoo-paid",
  );
  assert.equal(
    smsTemplateId("order.paid", { SMS_TEMPLATE_ORDER_PAID: "bad id;drop" } as NodeJS.ProcessEnv),
    null,
  );
  assert.equal(
    smsOrderNotificationsEnabled({
      ...LIVE,
      SMS_PROVIDER: "kavenegar",
      SMS_ORDER_NOTIFICATIONS: "1",
    } as NodeJS.ProcessEnv),
    true,
  );
  assert.equal(
    smsOrderNotificationsEnabled({ ...LIVE, SMS_PROVIDER: "kavenegar" } as NodeJS.ProcessEnv),
    false,
  );
  const readiness = smsReadiness({
    ...LIVE,
    SMS_PROVIDER: "kavenegar",
    SMS_API_KEY: "secret-value",
    SMS_TEMPLATE_ORDER_PAID: "p",
  } as NodeJS.ProcessEnv);
  assert.equal(readiness.ready, true);
  assert.equal(
    JSON.stringify(readiness).includes("secret-value"),
    false,
    "readiness never echoes credentials",
  );
});

test("Kavenegar lookup sends positional tokens without spaces", async () => {
  const { seen, fetcher } = capture({ return: { status: 200 }, entries: [{ messageid: 8792343 }] });
  const provider = kavenegarProvider("api-key", "", null, fetcher);
  const result = await provider.sendTemplate!("09121234567", "shahoo-status", [
    ["Order", "SH-1"],
    ["Status", "در حال ارسال"],
  ]);
  assert.equal(result.messageId, "8792343");
  assert.match(seen[0].url, /\/v1\/api-key\/verify\/lookup\.json$/);
  const body = new URLSearchParams(String(seen[0].init?.body));
  assert.equal(body.get("template"), "shahoo-status");
  assert.equal(body.get("token"), "SH-1");
  assert.equal(body.get("token2")?.includes(" "), false);
});

test("Kavenegar rejection and 5xx are classified", async () => {
  await assert.rejects(
    kavenegarProvider("k", "", null, capture({ return: { status: 411 } }).fetcher).sendTemplate!(
      "09121234567",
      "t",
      [],
    ),
    /sms_rejected/,
  );
  await assert.rejects(
    kavenegarProvider("k", "", null, capture({}, 502).fetcher).sendTemplate!(
      "09121234567",
      "t",
      [],
    ),
    /sms_delivery_unknown/,
  );
});

test("Melipayamak shared-number pattern sends ';' separated values and bodyId", async () => {
  const { seen, fetcher } = capture({
    Value: "5012345678901234567",
    RetStatus: 1,
    StrRetStatus: "Ok",
  });
  const provider = melipayamakProvider("user", "pass", "", "112233", fetcher);
  await provider.sendOtp!("09121234567", "123456");
  assert.equal(seen[0].url, "https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber");
  const body = new URLSearchParams(String(seen[0].init?.body));
  assert.deepEqual(
    [body.get("bodyId"), body.get("text"), body.get("to")],
    ["112233", "123456", "09121234567"],
  );
  await assert.rejects(
    melipayamakProvider("u", "p", "", null, capture({ Value: "-1", RetStatus: 0 }).fetcher)
      .sendTemplate!("09121234567", "1", [["A", "b"]]),
    /sms_rejected/,
  );
});

test("IPPanel pattern uses named variables and international recipient", async () => {
  const { seen, fetcher } = capture({ status: "OK", data: { message_id: 77 } });
  const provider = ippanelProvider("key", "+983000505", null, fetcher);
  const result = await provider.sendTemplate!("09121234567", "pattern-code", [["Order", "SH-2"]]);
  assert.equal(result.messageId, "77");
  assert.equal(new Headers(seen[0].init?.headers).get("apikey"), "key");
  assert.deepEqual(JSON.parse(String(seen[0].init?.body)), {
    code: "pattern-code",
    sender: "+983000505",
    recipient: "+989121234567",
    variable: { Order: "SH-2" },
  });
});

test("SMS.ir template sends named parameters", async () => {
  const { seen, fetcher } = capture({ status: 1, data: { messageId: 9 } });
  const provider = smsIrProvider("k", 456, "", fetcher);
  assert.equal(
    (await provider.sendTemplate!("09121234567", "789", [["Order", "SH-3"]])).messageId,
    "9",
  );
  assert.deepEqual(JSON.parse(String(seen[0].init?.body)).parameters, [
    { name: "Order", value: "SH-3" },
  ]);
});

test("recipient normalization accepts Persian digits and +98, rejects others", () => {
  assert.equal(normalizeSmsRecipient("۰۹۱۲۱۲۳۴۵۶۷"), "09121234567");
  assert.equal(normalizeSmsRecipient("+98 912 123 4567"), "09121234567");
  assert.equal(normalizeSmsRecipient("02112345678"), null);
  assert.equal(normalizeSmsRecipient(null), null);
});

test("malformed HTTP success is ambiguous for OTP as well as order messages", async () => {
  const provider = kavenegarProvider(
    "synthetic-key",
    "",
    "synthetic-template",
    async () => new Response("not JSON", { status: 200 }),
  );
  await assert.rejects(provider.sendOtp!("09121234567", "123456"), /sms_delivery_unknown/);
});
