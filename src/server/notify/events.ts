import type { AppDatabase } from "../db/client";
import { notifications } from "../db/schema";
import { enqueueOrderSms, type OrderSmsEvent } from "./sms-outbox.ts";

type Tx = Pick<AppDatabase, "insert">;

const TEXT: Record<string, (detail: string) => string> = {
  "order.placed": (detail) => `سفارش ${detail} ثبت شد و هنوز پرداخت نشده است.`,
  "order.status": (detail) => `وضعیت سفارش تغییر کرد: ${detail}`,
  "order.shipment": (detail) => `اطلاعات ارسال ثبت شد: ${detail}`,
  "order.return": (detail) => `درخواست مرجوعی به‌روز شد: ${detail}`,
  "support.status": (detail) => `درخواست پشتیبانی به‌روز شد: ${detail}`,
};

export async function recordNotice(
  db: Tx,
  input: {
    eventKey: string;
    detail: string;
    recipient: string;
    customerId?: string | null;
    orderId?: string | null;
    /** Optional customer SMS for this event; queued in the same transaction. */
    sms?: { event: OrderSmsEvent; params: Array<[string, string]>; dedupe: string };
  },
): Promise<void> {
  const render = TEXT[input.eventKey] ?? ((detail: string) => detail);
  await db.insert(notifications).values({
    id: `ntf-${crypto.randomUUID()}`,
    channel: "internal",
    templateKey: input.eventKey,
    recipient: input.recipient,
    body: render(input.detail),
    status: "stored",
    customerId: input.customerId ?? null,
    orderId: input.orderId ?? null,
    eventKey: input.eventKey,
  });
  if (input.sms) {
    await enqueueOrderSms(db, {
      event: input.sms.event,
      recipient: input.recipient,
      params: input.sms.params,
      orderId: input.orderId,
      customerId: input.customerId,
      dedupe: input.sms.dedupe,
    });
  }
}
