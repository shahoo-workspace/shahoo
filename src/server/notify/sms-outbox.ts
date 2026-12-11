/**
 * Transactional customer SMS outbox.
 *
 * enqueueOrderSms() is called inside the business transaction (order placed,
 * payment verified, status change, shipment), so a message exists if and only
 * if the event committed. deliverSmsOutbox() is run by the maintenance worker:
 * it leases rows, sends through the configured provider template and records
 * the outcome. A "delivery unknown" outcome (timeout/5xx) is NOT retried,
 * because the panel may already have sent it; it is parked as `unknown`.
 */
import { and, asc, eq, inArray, lte, or, sql } from "drizzle-orm";
import type { AppDatabase } from "../db/client.ts";
import { toLatinDigits } from "../../lib/digits.ts";
import { smsOutbox } from "../db/schema.ts";
import {
  resolveSmsProvider,
  smsOrderNotificationsEnabled,
  smsTemplateId,
  type SmsProvider,
  type SmsTemplateEvent,
} from "../sms/providers.ts";

export type OrderSmsEvent = Exclude<SmsTemplateEvent, "otp">;
type Insertable = Pick<AppDatabase, "insert">;

const LEASE_MS = 60_000;
const MAX_ATTEMPTS = 5;
const PER_RUN = 25;
const RETRY_BACKOFF_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000, 3 * 60 * 60_000];

export function normalizeSmsRecipient(raw: string | null | undefined): string | null {
  const digits = toLatinDigits(raw ?? "").replace(/[\s-]/g, "");
  const local = digits.startsWith("+98")
    ? `0${digits.slice(3)}`
    : digits.startsWith("98") && digits.length === 12
      ? `0${digits.slice(2)}`
      : digits;
  return /^09\d{9}$/.test(local) ? local : null;
}

/**
 * Queue one order SMS. No-op (and no table access) when order SMS are disabled
 * or no template is configured for the event. `dedupe` makes the call idempotent
 * for the same business fact (e.g. one "paid" SMS per order).
 */
export async function enqueueOrderSms(
  tx: Insertable,
  input: {
    event: OrderSmsEvent;
    recipient: string | null | undefined;
    params: Array<[string, string]>;
    orderId?: string | null;
    customerId?: string | null;
    dedupe: string;
  },
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  if (!smsOrderNotificationsEnabled(env) || !smsTemplateId(input.event, env)) return false;
  const recipient = normalizeSmsRecipient(input.recipient);
  if (!recipient) return false;
  const params = input.params
    .filter(([name]) => /^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(name))
    .map(
      ([name, value]) =>
        [
          name,
          Array.from(String(value), (ch) => (ch.charCodeAt(0) < 32 ? " " : ch))
            .join("")
            .trim()
            .slice(0, 60),
        ] as [string, string],
    );
  const rows = await tx
    .insert(smsOutbox)
    .values({
      id: `sms-${crypto.randomUUID()}`,
      dedupeKey: `${input.event}:${input.dedupe}`.slice(0, 200),
      eventKey: input.event,
      recipient,
      params,
      orderId: input.orderId ?? null,
      customerId: input.customerId ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: smsOutbox.id });
  return rows.length > 0;
}

export type SmsOutboxSummary = {
  enabled: boolean;
  claimed: number;
  sent: number;
  retry: number;
  unknown: number;
  dead: number;
  skipped: number;
};

function classify(error: unknown): "unknown" | "retry" | "dead" {
  const message = error instanceof Error ? error.message : "";
  if (message === "sms_delivery_unknown" || message === "sms_malformed_response") return "unknown";
  if (message === "sms_http_failed") return "retry";
  return "dead"; // rejected, invalid input, missing template/config: retrying will not help
}

/** Bounded maintenance step. No table access when the feature is disabled. */
export async function deliverSmsOutbox(
  db: AppDatabase,
  options: {
    env?: NodeJS.ProcessEnv;
    provider?: SmsProvider | null;
    now?: () => number;
    deadline?: number;
  } = {},
): Promise<SmsOutboxSummary> {
  const env = options.env ?? process.env;
  const summary: SmsOutboxSummary = {
    enabled: smsOrderNotificationsEnabled(env),
    claimed: 0,
    sent: 0,
    retry: 0,
    unknown: 0,
    dead: 0,
    skipped: 0,
  };
  if (!summary.enabled) return summary;
  const provider = options.provider === undefined ? resolveSmsProvider(env) : options.provider;
  if (!provider?.sendTemplate) {
    summary.enabled = false;
    return summary;
  }
  const clock = options.now ?? Date.now;

  // Recover leases abandoned by a crashed worker. The send may have happened.
  await db
    .update(smsOutbox)
    .set({
      state: "unknown",
      leaseToken: null,
      leaseUntil: null,
      lastError: "lease_expired",
      updatedAt: new Date(clock()),
    })
    .where(and(eq(smsOutbox.state, "sending"), lte(smsOutbox.leaseUntil, new Date(clock()))));

  const deadline = options.deadline ?? clock() + 60_000;
  for (let index = 0; index < PER_RUN; index++) {
    if (clock() + 10_000 > deadline) break;
    const token = crypto.randomUUID();
    const claimed = await db.transaction(async (tx) => {
      const [candidate] = await tx
        .select()
        .from(smsOutbox)
        .where(
          and(
            inArray(smsOutbox.state, ["pending", "retry"]),
            lte(smsOutbox.nextAttemptAt, new Date(clock())),
          ),
        )
        .orderBy(asc(smsOutbox.nextAttemptAt), asc(smsOutbox.id))
        .limit(1)
        .for("update", { skipLocked: true });
      if (!candidate) return null;
      const [row] = await tx
        .update(smsOutbox)
        .set({
          state: "sending",
          leaseToken: token,
          leaseUntil: new Date(clock() + LEASE_MS),
          attemptCount: sql`${smsOutbox.attemptCount} + 1`,
          updatedAt: new Date(clock()),
        })
        .where(
          and(
            eq(smsOutbox.id, candidate.id),
            or(eq(smsOutbox.state, "pending"), eq(smsOutbox.state, "retry")),
          ),
        )
        .returning();
      return row ?? null;
    });
    if (!claimed) break;
    summary.claimed++;
    const finish = (values: Partial<typeof smsOutbox.$inferInsert>) =>
      db
        .update(smsOutbox)
        .set({ ...values, leaseToken: null, leaseUntil: null, updatedAt: new Date(clock()) })
        .where(and(eq(smsOutbox.id, claimed.id), eq(smsOutbox.leaseToken, token)));

    const templateId = smsTemplateId(claimed.eventKey as OrderSmsEvent, env);
    if (!templateId) {
      await finish({ state: "skipped", lastError: "template_unconfigured" });
      summary.skipped++;
      continue;
    }
    try {
      const result = await provider.sendTemplate(
        claimed.recipient,
        templateId,
        claimed.params ?? [],
      );
      await finish({
        state: "sent",
        provider: provider.key,
        providerMessageId: result.messageId,
        sentAt: new Date(clock()),
        lastError: null,
      });
      summary.sent++;
    } catch (error) {
      const kind = classify(error);
      const code = error instanceof Error ? error.message.slice(0, 80) : "sms_failed";
      if (kind === "retry" && claimed.attemptCount < MAX_ATTEMPTS) {
        const delay =
          RETRY_BACKOFF_MS[Math.min(claimed.attemptCount - 1, RETRY_BACKOFF_MS.length - 1)] ??
          60_000;
        await finish({
          state: "retry",
          provider: provider.key,
          lastError: code,
          nextAttemptAt: new Date(clock() + delay),
        });
        summary.retry++;
      } else if (kind === "unknown") {
        await finish({ state: "unknown", provider: provider.key, lastError: code });
        summary.unknown++;
      } else {
        await finish({ state: "dead", provider: provider.key, lastError: code });
        summary.dead++;
      }
    }
  }
  return summary;
}
