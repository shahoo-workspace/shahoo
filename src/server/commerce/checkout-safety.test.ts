import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import {
  commitCheckout,
  consumeCartLines,
  isTransientLockFailure,
  resolveCheckoutAddress,
  withLockRetry,
} from "./checkout.ts";
import { guestCheckoutPolicy, reserveGuestCheckout } from "./guest-checkout-limit.ts";
import { releaseExpiredHolds } from "./holds.ts";
import { isIdempotencyConflict } from "../db/sql-error.ts";
import { cartItems, inventory, orders } from "../db/schema.ts";
import * as schema from "../db/schema.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const migrations = [
  "0002_shahoo_foundation.sql",
  "0003_commerce_cart.sql",
  "0004_batch_0501.sql",
  "0005_batch_0502.sql",
  "0006_completion.sql",
  "0007_media_primary.sql",
  "0008_batch_02.sql",
  "0009_batch_04_home_copy.sql",
  "0010_batch_04_home_sections.sql",
  "0011_batch_05_customer_account.sql",
  "0012_batch_07_inventory_audit.sql",
  "0026_coupon_per_customer_limit.sql",
];

const addressInput = {
  fullName: "آزاده رضایی",
  mobile: "09120000001",
  province: "تهران",
  city: "تهران",
  addressLine: "خیابان آزمایشی بلندتر",
  postalCode: "1234567890",
  plaque: "4",
  unit: "1",
  customerNote: "",
  shippingMethodId: "ship-post",
  couponCode: "",
  idempotencyKey: "key-1",
  addressId: null as string | null,
};

async function open() {
  const pg = new PGlite();
  await pg.waitReady;
  for (const name of migrations)
    await pg.exec(readFileSync(join(root, "migrations", name), "utf8"));
  const db = drizzle(pg, { schema });
  await pg.exec(`
    insert into product_categories (id, slug, name, short_name, is_active) values ('cat-a', 'oils', 'روغن', 'روغن', true);
    insert into products (id, category_id, slug, sku, name, status) values ('prod-a', 'cat-a', 'prod-a', 'SKU-A', 'روغن سیاه‌دانه', 'published');
    insert into product_variants (id, product_id, sku, label, price_irr, status) values ('var-a', 'prod-a', 'SKU-A-1', '۳۰ میلی', 100000, 'active');
    insert into inventory (variant_id, on_hand, reserved, low_stock_threshold) values ('var-a', 5, 0, 1);
    insert into shipping_methods (id, key, title, price_irr, is_active) values ('ship-post', 'post', 'پست', 0, true);
    insert into customers (id, mobile, full_name, status) values ('cust-a', '09120000001', 'آزاده رضایی', 'active');
    insert into customer_addresses (id, customer_id, label, province, city, address_line, postal_code, plaque, unit, is_default)
      values ('addr-1', 'cust-a', 'خانه', 'سیستان و بلوچستان', 'زاهدان', 'خیابان دانشگاه طولانی', '9812345678', '12', '2', true);
    insert into carts (id, customer_id) values ('cart-1', 'cust-a');
    insert into cart_items (id, cart_id, variant_id, quantity) values ('ci-1', 'cart-1', 'var-a', 2);
  `);
  return { pg, db };
}

const cart = { id: "cart-1", customerId: "cust-a", buyerKey: "c:cust-a" };
const customer = { id: "cust-a", fullName: "آزاده رضایی", mobile: "09120000001" };

for (const withExpectation of [false, true]) {
  test(`checkout rejects an already-carted soft-deleted variant (${withExpectation ? "reviewed cart" : "legacy cart"})`, async (t) => {
    const { pg, db } = await open();
    t.after(() => pg.close());
    await db
      .update(schema.productVariants)
      .set({ deletedAt: new Date() })
      .where(eq(schema.productVariants.id, "var-a"));
    const input = withExpectation
      ? {
          ...addressInput,
          cartExpectation: {
            cartId: cart.id,
            ownerMobile: customer.mobile,
            lines: [{ variantId: "var-a", quantity: 2, unitPriceIrr: 100000 }],
          },
        }
      : addressInput;
    const result = await commitCheckout(db, input, cart, customer);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.message, /دیگر قابل فروش نیست/);
    assert.equal((await db.select().from(orders)).length, 0);
    assert.equal((await db.select().from(schema.orderItems)).length, 0);
    assert.equal((await db.select().from(schema.orderEvents)).length, 0);
    assert.equal((await db.select().from(schema.inventoryLogs)).length, 0);
    assert.equal((await db.select().from(schema.auditLogs)).length, 0);
    assert.equal((await db.select().from(schema.notifications)).length, 0);
    const [stock] = await db.select().from(inventory).where(eq(inventory.variantId, "var-a"));
    assert.equal(stock?.onHand, 5);
    assert.equal(stock?.reserved, 0);
    const lines = await db.select().from(cartItems).where(eq(cartItems.cartId, cart.id));
    assert.equal(lines.length, 1);
    assert.equal(lines[0]?.quantity, 2);
  });
}

test("saved address fields win over edited form text and are what the order stores", async () => {
  const saved = {
    recipientName: "آزاده رضایی",
    recipientMobile: "09120000001",
    province: "سیستان و بلوچستان",
    city: "زاهدان",
    addressLine: "خیابان دانشگاه طولانی",
    postalCode: "9812345678",
    plaque: "12",
    unit: "2",
  };
  const resolved = resolveCheckoutAddress(
    {
      ...addressInput,
      city: "تهران",
      province: "تهران",
      addressLine: "نشانی ویرایش‌شده که نباید ذخیره شود",
      addressId: "addr-1",
    },
    customer,
    saved,
  );
  assert.equal("error" in resolved, false);
  if ("error" in resolved) return;
  assert.equal(resolved.city, "زاهدان");
  assert.equal(resolved.province, "سیستان و بلوچستان");
  assert.equal(resolved.addressLine, "خیابان دانشگاه طولانی");

  const fresh = resolveCheckoutAddress(
    { ...addressInput, city: "چابهار", addressId: null },
    customer,
    null,
  );
  assert.equal("error" in fresh, false);
  if (!("error" in fresh)) assert.equal(fresh.city, "چابهار");

  const { db } = await open();
  const placed = await commitCheckout(
    db,
    {
      ...addressInput,
      city: "تهران",
      province: "تهران",
      addressLine: "نشانی ویرایش‌شده که نباید ذخیره شود",
      addressId: "addr-1",
    },
    cart,
    customer,
  );
  assert.equal(placed.ok, true);
  if (!placed.ok) return;
  const [order] = await db.select().from(orders).where(eq(orders.publicCode, placed.publicCode));
  assert.equal(order?.city, "زاهدان");
  assert.equal(order?.province, "سیستان و بلوچستان");
  assert.equal(order?.addressLine, "خیابان دانشگاه طولانی");
  assert.equal(order?.addressId, "addr-1");
});

test("one cart cannot create two orders from different idempotency keys", async () => {
  const { db } = await open();
  const [first, second] = await Promise.all([
    commitCheckout(db, { ...addressInput, idempotencyKey: "key-a" }, cart, customer),
    commitCheckout(db, { ...addressInput, idempotencyKey: "key-b" }, cart, customer),
  ]);
  const successes = [first, second].filter((result) => result.ok);
  assert.equal(successes.length, 1);
  const stored = await db.select().from(orders);
  assert.equal(stored.length, 1);
  const [stock] = await db.select().from(inventory).where(eq(inventory.variantId, "var-a"));
  assert.equal(stock?.reserved, 2);
  const lines = await db.select().from(cartItems).where(eq(cartItems.cartId, "cart-1"));
  assert.equal(lines.length, 0);
});

test("a cart line changed after the snapshot is not deleted", async () => {
  const { db } = await open();
  await assert.rejects(
    () =>
      db.transaction(async (tx) => {
        await consumeCartLines(tx, "cart-1", [{ variantId: "var-a", quantity: 1 }]);
      }),
    /سبد هنگام ثبت تغییر کرد/,
  );
  const lines = await db.select().from(cartItems);
  assert.equal(lines.length, 1);
  assert.equal(lines[0]?.quantity, 2);
});

test("idempotency conflicts are recognized by SQLSTATE and constraint name", async () => {
  const { pg, db } = await open();
  const placed = await commitCheckout(db, addressInput, cart, customer);
  assert.equal(placed.ok, true);
  if (!placed.ok) return;
  const [order] = await db.select().from(orders).where(eq(orders.publicCode, placed.publicCode));
  let caught: unknown;
  try {
    await pg.query(
      `insert into orders (id, public_code, full_name, mobile, province, city, address_line, subtotal_irr, total_irr, idempotency_key)
       values ('ord-dup', 'SH-20990101-DUPL', 'آزاده', '09120000001', 'تهران', 'تهران', 'خیابان آزمایشی بلندتر', 1, 1, $1)`,
      [order?.idempotencyKey],
    );
  } catch (error) {
    caught = error;
  }
  assert.equal(isIdempotencyConflict(caught), true);
  const replay = await commitCheckout(db, addressInput, { ...cart, id: "cart-missing" }, customer);
  assert.equal(replay.ok, true);
  if (replay.ok) assert.equal(replay.publicCode, placed.publicCode);
  const stored = await db.select().from(orders);
  assert.equal(stored.length, 1);
});

test("guest checkout is durably rate-limited by both IP and guest cart", async (t) => {
  const { pg, db } = await open();
  t.after(() => pg.close());
  for (let i = 0; i < 3; i += 1) {
    const result = await reserveGuestCheckout(db, {
      ip: "203.0.113.8",
      cartKey: "guest-cart-throttle",
      now: 1_800_000_000_000 + i,
    });
    assert.equal(result.ok, true);
  }
  const blocked = await reserveGuestCheckout(db, {
    ip: "203.0.113.8",
    cartKey: "guest-cart-throttle",
    now: 1_800_000_000_010,
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.ok(blocked.retryAfterSec > 0);
});

test("guest checkout uses synthetic shipping and replays one unpaid order", async (t) => {
  const { pg, db } = await open();
  t.after(() => pg.close());
  await db.update(schema.carts).set({ customerId: null }).where(eq(schema.carts.id, cart.id));
  await db
    .update(schema.shippingMethods)
    .set({
      key: "synthetic-guest-test",
      title: "ارسال آزمایشی",
      priceIrr: 25000,
      provider: "manual",
    })
    .where(eq(schema.shippingMethods.id, addressInput.shippingMethodId));
  const guestCart = { id: cart.id, customerId: null, buyerKey: "g:" + cart.id };
  const input = {
    ...addressInput,
    idempotencyKey: "synthetic-guest-shipping",
    cartExpectation: {
      cartId: cart.id,
      ownerMobile: null,
      lines: [{ variantId: "var-a", quantity: 2, unitPriceIrr: 100000 }],
    },
  };
  const placed = await commitCheckout(db, input, guestCart, null);
  assert.equal(placed.ok, true);
  if (!placed.ok) return;
  const replay = await commitCheckout(db, input, guestCart, null);
  assert.equal(replay.ok, true);
  if (replay.ok) assert.equal(replay.orderId, placed.orderId);
  const stored = await db.select().from(orders);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].customerId, null);
  assert.equal(stored[0].paymentStatus, "unpaid");
  assert.equal(stored[0].status, "awaiting_payment");
  assert.equal(stored[0].subtotalIrr, 200000);
  assert.equal(stored[0].shippingIrr, 25000);
  assert.equal(stored[0].totalIrr, 225000);
  assert.equal((await db.select().from(cartItems)).length, 0);
  const [stock] = await db.select().from(inventory);
  assert.equal(stock.reserved, 2);
});

test("guest checkout fails closed when synthetic shipping is unavailable", async (t) => {
  const { pg, db } = await open();
  t.after(() => pg.close());
  await db.update(schema.carts).set({ customerId: null }).where(eq(schema.carts.id, cart.id));
  await db
    .update(schema.shippingMethods)
    .set({ isActive: false })
    .where(eq(schema.shippingMethods.id, addressInput.shippingMethodId));
  const result = await commitCheckout(
    db,
    addressInput,
    { id: cart.id, customerId: null, buyerKey: "g:" + cart.id },
    null,
  );
  assert.equal(result.ok, false);
  assert.equal((await db.select().from(orders)).length, 0);
  const [stock] = await db.select().from(inventory);
  assert.equal(stock.reserved, 0);
  assert.equal((await db.select().from(cartItems)).length, 1);
});

test("guest IP quota survives cart rotation and resets at the window boundary", async (t) => {
  const { pg, db } = await open();
  t.after(() => pg.close());
  const now = 1_800_000_000_000;
  for (let i = 0; i < 20; i += 1) {
    assert.equal(
      (
        await reserveGuestCheckout(db, {
          ip: "203.0.113.9",
          cartKey: "synthetic-cart-" + i,
          now,
        })
      ).ok,
      true,
    );
  }
  assert.equal(
    (
      await reserveGuestCheckout(db, {
        ip: "203.0.113.9",
        cartKey: "synthetic-cart-new",
        now: now + 1,
      })
    ).ok,
    false,
  );
  assert.equal(
    (
      await reserveGuestCheckout(db, {
        ip: "203.0.113.9",
        cartKey: "synthetic-cart-new",
        now: now + 15 * 60 * 1000,
      })
    ).ok,
    true,
  );
});

test("guest cart quota survives IP rotation and missing-IP fallback", async (t) => {
  const { pg, db } = await open();
  t.after(() => pg.close());
  const now = 1_800_000_000_000;
  for (let i = 0; i < 3; i += 1) {
    assert.equal(
      (
        await reserveGuestCheckout(db, {
          ip: "203.0.113." + (10 + i),
          cartKey: "synthetic-fixed-cart",
          now,
        })
      ).ok,
      true,
    );
  }
  assert.equal(
    (
      await reserveGuestCheckout(db, {
        ip: "203.0.113.20",
        cartKey: "synthetic-fixed-cart",
        now,
      })
    ).ok,
    false,
  );
  assert.equal(
    (
      await reserveGuestCheckout(db, {
        ip: null,
        cartKey: "synthetic-fixed-cart",
        now,
      })
    ).ok,
    false,
  );
});

test("guest policy defaults to a 60-minute guest hold and malformed explicit settings fail closed", () => {
  assert.deepEqual(guestCheckoutPolicy({}), { allowGuest: true, holdMs: 3_600_000 });
  assert.deepEqual(guestCheckoutPolicy({ SHAHOO_GUEST_HOLD_MINUTES: "1440" }), {
    allowGuest: true,
    holdMs: 86_400_000,
  });
  assert.deepEqual(
    guestCheckoutPolicy({
      SHAHOO_GUEST_CHECKOUT_MODE: "login-required",
      SHAHOO_GUEST_HOLD_MINUTES: "15",
    }),
    { allowGuest: false, holdMs: 900_000 },
  );
  for (const value of ["0", "-1", "1.5", "1e2", "1441", "Infinity", "999999999", "not-a-number"]) {
    assert.equal(guestCheckoutPolicy({ SHAHOO_GUEST_HOLD_MINUTES: value }), null);
  }
  assert.equal(guestCheckoutPolicy({ SHAHOO_GUEST_CHECKOUT_MODE: "false" }), null);
});

function setGuestPolicy(t: test.TestContext, mode: string, minutes: string) {
  const names = ["SHAHOO_GUEST_CHECKOUT_MODE", "SHAHOO_GUEST_HOLD_MINUTES"] as const;
  const previous = names.map((name) => process.env[name]);
  process.env[names[0]] = mode;
  process.env[names[1]] = minutes;
  t.after(() =>
    names.forEach((name, i) => {
      if (previous[i] === undefined) delete process.env[name];
      else process.env[name] = previous[i];
    }),
  );
}

for (const mode of ["login-required", "invalid"]) {
  test(`new guest checkout ${mode} policy has no stock, cart, audit or throttle side effects`, async (t) => {
    setGuestPolicy(t, mode, "15");
    const { pg, db } = await open();
    t.after(() => pg.close());
    await db.update(schema.carts).set({ customerId: null }).where(eq(schema.carts.id, cart.id));
    const result = await commitCheckout(
      db,
      addressInput,
      { ...cart, customerId: null, buyerKey: "g:policy" },
      null,
    );
    assert.equal(result.ok, false);
    for (const table of [
      orders,
      schema.orderItems,
      schema.orderEvents,
      schema.inventoryLogs,
      schema.auditLogs,
      schema.otpRequestBuckets,
    ]) {
      assert.equal((await db.select().from(table)).length, 0);
    }
    assert.equal((await db.select().from(inventory))[0].reserved, 0);
    assert.equal((await db.select().from(cartItems))[0].quantity, 2);
  });
}

test("authenticated checkout ignores guest restrictions and retains the 24-hour hold", async (t) => {
  setGuestPolicy(t, "login-required", "invalid");
  const { pg, db } = await open();
  t.after(() => pg.close());
  const before = Date.now();
  const placed = await commitCheckout(db, addressInput, cart, customer);
  const after = Date.now();
  assert.equal(placed.ok, true);
  const [stored] = await db.select().from(orders);
  const until = new Date(stored.stockHoldUntil!).getTime();
  assert.ok(until >= before + 86_400_000 && until <= after + 86_400_000);
});

test("short guest holds expire once and bound replays survive later guest restrictions", async (t) => {
  setGuestPolicy(t, "guest", "1");
  const { pg, db } = await open();
  t.after(() => pg.close());
  await db.update(schema.carts).set({ customerId: null }).where(eq(schema.carts.id, cart.id));
  const guest = { ...cart, customerId: null, buyerKey: "g:policy" };
  const before = Date.now();
  const placed = await commitCheckout(db, addressInput, guest, null);
  const after = Date.now();
  assert.equal(placed.ok, true);
  if (!placed.ok) return;
  const [stored] = await db.select().from(orders);
  const until = new Date(stored.stockHoldUntil!).getTime();
  assert.ok(until >= before + 60_000 && until <= after + 60_000);
  process.env.SHAHOO_GUEST_CHECKOUT_MODE = "login-required";
  process.env.SHAHOO_GUEST_HOLD_MINUTES = "invalid";
  const replay = await commitCheckout(db, addressInput, guest, null);
  assert.equal(replay.ok, true);
  if (replay.ok) assert.equal(replay.orderId, placed.orderId);
  assert.equal(new Date((await db.select().from(orders))[0].stockHoldUntil!).getTime(), until);
  const otherBuyer = await commitCheckout(
    db,
    addressInput,
    { ...guest, buyerKey: "g:other" },
    null,
  );
  assert.equal(otherBuyer.ok, false);
  await db
    .update(orders)
    .set({ stockHoldUntil: new Date(Date.now() - 1) })
    .where(eq(orders.id, placed.orderId));
  await releaseExpiredHolds(db);
  await releaseExpiredHolds(db);
  assert.equal((await db.select().from(inventory))[0].reserved, 0);
  assert.equal((await db.select().from(inventory))[0].onHand, 5);
  assert.equal((await db.select().from(orders))[0].stockState, "released");
  assert.equal(
    (await db.select().from(schema.inventoryLogs)).filter((row) => row.reason === "release_expired")
      .length,
    1,
  );
});

test("checklist #7: a buyer cannot hold stock with more than SHAHOO_MAX_OPEN_ORDERS unpaid orders", async (t) => {
  const { pg, db } = await open();
  t.after(() => pg.close());
  const previous = process.env.SHAHOO_MAX_OPEN_ORDERS;
  process.env.SHAHOO_MAX_OPEN_ORDERS = "1";
  t.after(() => {
    if (previous === undefined) delete process.env.SHAHOO_MAX_OPEN_ORDERS;
    else process.env.SHAHOO_MAX_OPEN_ORDERS = previous;
  });
  const first = await commitCheckout(
    db,
    { ...addressInput, idempotencyKey: "cap-key-1" },
    cart,
    customer,
  );
  assert.equal(first.ok, true);
  await pg.exec(
    `insert into cart_items (id, cart_id, variant_id, quantity) values ('ci-2', 'cart-1', 'var-a', 1);`,
  );
  const second = await commitCheckout(
    db,
    { ...addressInput, idempotencyKey: "cap-key-2" },
    cart,
    customer,
  );
  assert.equal(second.ok, false);
  if (!second.ok) assert.match(second.message, /سفارش پرداخت‌نشدهٔ باز/);
  const [stock] = await db.select().from(inventory).where(eq(inventory.variantId, "var-a"));
  assert.equal(stock?.reserved, 2, "the rejected order reserved nothing");
  const replay = await commitCheckout(
    db,
    { ...addressInput, idempotencyKey: "cap-key-1" },
    cart,
    customer,
  );
  assert.equal(replay.ok, true, "replaying the first order is still allowed");
});

test("checklist #15: deadlocks are retried, other errors are not, and stock is locked in variant order", async () => {
  const deadlock = Object.assign(new Error("deadlock detected"), { code: "40P01" });
  assert.equal(isTransientLockFailure({ cause: deadlock }), true);
  assert.equal(isTransientLockFailure(Object.assign(new Error("x"), { code: "23505" })), false);
  let calls = 0;
  assert.equal(
    await withLockRetry(async () => {
      calls += 1;
      if (calls < 3) throw { cause: deadlock };
      return "ok";
    }),
    "ok",
  );
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(
    withLockRetry(async () => {
      calls += 1;
      throw { cause: deadlock };
    }),
    (error: unknown) => isTransientLockFailure(error),
  );
  assert.equal(calls, 3, "gives up after three attempts");
  calls = 0;
  await assert.rejects(
    withLockRetry(async () => {
      calls += 1;
      throw new Error("boom");
    }),
    /boom/,
  );
  assert.equal(calls, 1, "non-lock errors are never retried");
  const source = readFileSync(join(root, "src/server/commerce/checkout.ts"), "utf8");
  assert.match(source, /\.orderBy\(asc\(cartItems\.variantId\)\)/);
});
