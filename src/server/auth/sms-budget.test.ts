import assert from "node:assert/strict";
import test from "node:test";
import { nextSmsReservation, smsSpendPolicy, SMS_RESERVATION_WINDOW_MS } from "./sms-budget.ts";

test("estimated SMS policy is optional, bounded to SQL integers and rejects partial/malformed settings", () => {
  assert.equal(smsSpendPolicy({}), null);
  assert.deepEqual(
    smsSpendPolicy({
      SHAHOO_SMS_ESTIMATED_SEND_IRR: "10",
      SHAHOO_SMS_RESERVATION_BUDGET_IRR: "100",
    }),
    { unitIrr: 10, limitIrr: 100 },
  );
  for (const value of ["", "0", "-1", "1.5", "1e3", "NaN", "2147483648", "9999999999999999"]) {
    assert.equal(
      smsSpendPolicy({
        SHAHOO_SMS_ESTIMATED_SEND_IRR: value,
        SHAHOO_SMS_RESERVATION_BUDGET_IRR: "100",
      }),
      false,
    );
    assert.equal(
      smsSpendPolicy({
        SHAHOO_SMS_ESTIMATED_SEND_IRR: "1",
        SHAHOO_SMS_RESERVATION_BUDGET_IRR: value,
      }),
      false,
    );
  }
  assert.equal(
    smsSpendPolicy({
      SHAHOO_SMS_ESTIMATED_SEND_IRR: "101",
      SHAHOO_SMS_RESERVATION_BUDGET_IRR: "100",
    }),
    false,
  );
});

test("weighted reservations preserve past estimates, cross alerts once, refuse excess and reset at the boundary", () => {
  const now = 1_900_000_000_000;
  const first = nextSmsReservation(now, null, { unitIrr: 60, limitIrr: 100 });
  assert.ok(first.ok);
  if (!first.ok) return;
  const changed = nextSmsReservation(now + 1, first.next, { unitIrr: 20, limitIrr: 100 });
  assert.ok(changed.ok);
  if (!changed.ok) return;
  assert.equal(changed.next.hits, 80);
  assert.equal(changed.warningCrossed, true);
  const cap = nextSmsReservation(now + 2, changed.next, { unitIrr: 20, limitIrr: 100 });
  assert.ok(cap.ok);
  if (!cap.ok) return;
  assert.equal(cap.next.hits, 100);
  assert.equal(cap.warningCrossed, false);
  assert.equal(cap.capCrossed, true);
  assert.equal(nextSmsReservation(now + 3, cap.next, { unitIrr: 1, limitIrr: 100 }).ok, false);
  const reset = nextSmsReservation(now + SMS_RESERVATION_WINDOW_MS, cap.next, {
    unitIrr: 20,
    limitIrr: 100,
  });
  assert.ok(reset.ok);
  if (reset.ok) assert.equal(reset.next.hits, 20);
  assert.equal(nextSmsReservation(now + 1, first.next, { unitIrr: 60, limitIrr: 100 }).ok, false);
  assert.equal(
    nextSmsReservation(now + 1, { ...first.next, hits: -1 }, { unitIrr: 1, limitIrr: 100 }).ok,
    false,
  );
});
