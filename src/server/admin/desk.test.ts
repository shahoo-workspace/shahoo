import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { before } from "node:test";
import { fileURLToPath } from "node:url";
import { requestHandler } from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";
import { updateCustomerProfile } from "../auth/customer.ts";
import { hashSecret, hashSessionToken } from "../auth/crypto.ts";
import { ADMIN_COOKIE, CUSTOMER_COOKIE } from "../auth/cookies.ts";
import { adjustInventory } from "../catalog/admin.ts";
import { loadOrder } from "../commerce/orders.ts";
import { getPglite } from "../../lib/db.ts";
import { getDb } from "../db/client.ts";
import { seedFoundation } from "../db/seed.ts";
import {
  adminRolePermissions,
  adminRoles,
  adminSessions,
  adminUserRoles,
  adminUsers,
  auditLogs,
  customerAddresses,
  customerSessions,
  customers,
  inventory,
  inventoryLogs,
  mediaAssets,
  opsDiagnostics,
  paymentAttempts,
  payments,
  orderItems,
  orders,
  productCategories,
  productVariants,
  products,
} from "../db/schema.ts";
import {
  loadAdminOrders,
  loadCustomer,
  loadCustomers,
  loadInventoryDesk,
  loadReports,
  revokeAdminSessions,
  setCustomerStatus,
} from "./desk.ts";

import {
  paymentReconciliationQueue,
  recordPaymentReconciliationAlerts,
  RECONCILIATION_AGE_MS,
} from "../payments/reconciliation.ts";
import {
  handlePayPingCallback,
  retryPayPingSettlementForAdmin,
} from "../payments/payping-lifecycle.ts";

import { LocalDiskStorage } from "../media/disk.ts";
import { Route as MediaRoute } from "../../routes/media.file.$assetId.ts";

import { hashAdminPassword } from "../auth/admin-password.mjs";
import { loginAdmin } from "../auth/admin.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const tokens = {
  superAdmin: "revision01-super-admin-session-token",
  support: "revision01-support-session-token",
  ordersOnly: "revision01-orders-only-session-token",
  contentOnly: "revision01-content-only-session-token",
  productManager: "revision01-product-manager-session-token",
  customer: "revision01-customer-session-token",
};
const targetCustomerId = "customer-target";
const targetOrderCode = "SH-20261119-O001";
const variantId = "variant-inventory-audit";

let db: Awaited<ReturnType<typeof getDb>>;

async function inRequest<T>(
  operation: () => Promise<T>,
  token?: string,
  cookie = ADMIN_COOKIE,
): Promise<T> {
  let result!: T;
  const handler = requestHandler(async () => {
    result = await operation();
    return new Response("ok");
  });
  const headers = token ? { cookie: `${cookie}=${token}` } : undefined;
  await handler(new Request("https://shahoo.test/admin", { headers }), {});
  return result;
}

async function addAdmin(id: string, name: string, roleId: string, token: string): Promise<void> {
  await db
    .insert(adminUsers)
    .values({ id, fullName: name, email: `${id}@example.test`, status: "active" });
  await db.insert(adminUserRoles).values({ adminUserId: id, roleId });
  await db.insert(adminSessions).values({
    id: `session-${id}`,
    adminUserId: id,
    tokenHash: hashSessionToken(token),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
}

before(async () => {
  const pg = await getPglite();
  const migrationFiles = readdirSync(join(root, "migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const name of migrationFiles)
    await pg.exec(readFileSync(join(root, "migrations", name), "utf8"));
  db = await getDb();
  await seedFoundation(db);

  await db
    .insert(adminRoles)
    .values({ id: "role-orders-only", key: "orders_only_test", name: "سفارش فقط" });
  await db
    .insert(adminRolePermissions)
    .values({ roleId: "role-orders-only", permissionId: "perm-orders.read" });
  await addAdmin("admin-super-test", "مدیر ارشد آزمون", "role-super_admin", tokens.superAdmin);
  await addAdmin("admin-support-test", "پشتیبانی آزمون", "role-customer_support", tokens.support);
  await addAdmin("admin-orders-test", "مدیر سفارش آزمون", "role-orders-only", tokens.ordersOnly);
  await addAdmin(
    "admin-content-test",
    "مدیر محتوا آزمون",
    "role-content_manager",
    tokens.contentOnly,
  );
  await addAdmin(
    "admin-inventory-test",
    "مدیر محصول آزمون",
    "role-product_manager",
    tokens.productManager,
  );

  const customerRows = [
    {
      id: targetCustomerId,
      mobile: "09123456789",
      fullName: "آزاده رضایی",
      firstName: "آزاده",
      lastName: "رضایی",
      status: "active",
    },
    ...Array.from({ length: 22 }, (_, index) => ({
      id: `customer-test-${String(index + 1).padStart(2, "0")}`,
      mobile: `0912000${String(index + 1).padStart(4, "0")}`,
      fullName: `مشتری آزمایشی ${String(index + 1).padStart(2, "0")}`,
      firstName: "مشتری",
      lastName: `آزمایشی ${String(index + 1).padStart(2, "0")}`,
      status: "active",
    })),
  ];
  await db.insert(customers).values(customerRows);
  await db.insert(customerSessions).values({
    id: "session-customer-target",
    customerId: targetCustomerId,
    tokenHash: hashSessionToken(tokens.customer),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  await db.insert(customerAddresses).values({
    id: "address-customer-target",
    customerId: targetCustomerId,
    label: "خانه",
    recipientName: "آزاده رضایی",
    recipientMobile: "09123456789",
    province: "تهران",
    city: "تهران",
    addressLine: "نشانی آزمایشی برای نمایه مشتری",
    postalCode: "1234567890",
    isDefault: true,
  });

  const createdBase = new Date("2026-11-01T00:00:00.000Z");
  await db.insert(orders).values(
    Array.from({ length: 25 }, (_, index) => ({
      id: `order-test-${String(index + 1).padStart(3, "0")}`,
      publicCode: `SH-20261119-O${String(index + 1).padStart(3, "0")}`,
      customerId: targetCustomerId,
      status: "awaiting_payment",
      paymentStatus: "unpaid",
      stockState: "held",
      fullName: "آزاده رضایی",
      mobile: "09123456789",
      province: "تهران",
      city: "تهران",
      addressLine: "نشانی سفارش آزمایشی",
      subtotalIrr: 100_000,
      totalIrr: 100_000,
      createdAt: new Date(createdBase.getTime() + index * 60_000),
      updatedAt: new Date(createdBase.getTime() + index * 60_000),
    })),
  );
  await db.insert(orderItems).values({
    id: "order-item-test-001",
    orderId: "order-test-001",
    variantId: null,
    productName: "محصول آزمایشی",
    variantLabel: "بسته",
    sku: "TEST-ORDER-ITEM",
    quantity: 2,
    unitPriceIrr: 50_000,
    lineTotalIrr: 100_000,
  });

  await db.insert(productCategories).values({
    id: "category-inventory-test",
    slug: "inventory-test",
    name: "موجودی آزمون",
    shortName: "آزمون",
  });
  await db.insert(products).values({
    id: "product-inventory-test",
    categoryId: "category-inventory-test",
    slug: "inventory-audit-test",
    sku: "INVENTORY-AUDIT-TEST",
    name: "محصول موجودی آزمون",
    status: "published",
  });
  await db.insert(productVariants).values({
    id: variantId,
    productId: "product-inventory-test",
    sku: "INVENTORY-AUDIT-TEST-01",
    label: "بسته آزمایشی",
    unitKind: "custom",
    priceIrr: 100_000,
    status: "active",
  });
  await db.insert(inventory).values({ variantId, onHand: 10, reserved: 3, lowStockThreshold: 2 });
});

const emptyOrderFilters = { q: "", status: "", paymentStatus: "", from: "", to: "", page: 1 };

test("admin order/customer desks enforce permissions, privacy, search, and bounded pagination", async () => {
  const unauthorizedOrders = await inRequest(() => loadAdminOrders(emptyOrderFilters));
  assert.equal(unauthorizedOrders.denied, true);
  const deniedByRole = await inRequest(
    () => loadAdminOrders(emptyOrderFilters),
    tokens.contentOnly,
  );
  assert.equal(deniedByRole.denied, true);

  const listedOrders = await inRequest(
    () =>
      loadAdminOrders({
        ...emptyOrderFilters,
        status: "awaiting_payment",
        paymentStatus: "unpaid",
        page: 2,
      }),
    tokens.support,
  );
  assert.equal(listedOrders.denied, false);
  if (listedOrders.denied) return;
  assert.equal(listedOrders.total, 25);
  assert.equal(listedOrders.page, 2);
  assert.equal(listedOrders.pages, 2);
  assert.equal(listedOrders.rows.length, 5);
  assert.equal(listedOrders.rows[0]?.customerMobile, "09123456789");

  const searchedOrder = await inRequest(
    () => loadAdminOrders({ ...emptyOrderFilters, q: "O001", page: 1 }),
    tokens.support,
  );
  assert.equal(searchedOrder.denied, false);
  if (!searchedOrder.denied)
    assert.deepEqual(
      searchedOrder.rows.map((row) => row.publicCode),
      [targetOrderCode],
    );

  const privacyLimitedOrderDesk = await inRequest(
    () => loadAdminOrders(emptyOrderFilters),
    tokens.ordersOnly,
  );
  assert.equal(privacyLimitedOrderDesk.denied, false);
  if (!privacyLimitedOrderDesk.denied) {
    assert.equal(privacyLimitedOrderDesk.canSearchMobile, false);
    assert.equal(privacyLimitedOrderDesk.rows[0]?.customerName, "");
    assert.equal(privacyLimitedOrderDesk.rows[0]?.customerMobile, "");
  }
  const privacyLimitedOrderDetail = await inRequest(
    () => loadOrder(targetOrderCode),
    tokens.ordersOnly,
  );
  assert.equal(privacyLimitedOrderDetail?.fullName, "مشتری");
  assert.notEqual(privacyLimitedOrderDetail?.mobile, "09123456789");
  assert.match(privacyLimitedOrderDetail?.mobile ?? "", /\*/);
  assert.equal(privacyLimitedOrderDetail?.addressLine, "نشانی فقط با دسترسی مشتریان دیده می‌شود.");
  const authorizedOrderDetail = await inRequest(() => loadOrder(targetOrderCode), tokens.support);
  assert.equal(authorizedOrderDetail?.fullName, "آزاده رضایی");
  assert.equal(authorizedOrderDetail?.mobile, "09123456789");
  assert.equal(await inRequest(() => loadOrder(targetOrderCode)), null);

  const noCustomerAccess = await inRequest(
    () => loadCustomers({ q: "", page: 1 }),
    tokens.contentOnly,
  );
  assert.equal(noCustomerAccess.denied, true);
  const customerPage = await inRequest(() => loadCustomers({ q: "", page: 2 }), tokens.support);
  assert.equal(customerPage.denied, false);
  if (!customerPage.denied) {
    assert.equal(customerPage.total, 23);
    assert.equal(customerPage.pages, 2);
    assert.equal(customerPage.page, 2);
    assert.equal(customerPage.rows.length, 3);
    assert.equal("mobile" in (customerPage.rows[0] ?? {}), false);
    assert.match(customerPage.rows[0]?.mobileMasked ?? "", /\*/);
  }
  const searchedCustomer = await inRequest(
    () => loadCustomers({ q: "مشتری آزمایشی 02", page: 1 }),
    tokens.support,
  );
  assert.equal(searchedCustomer.denied, false);
  if (!searchedCustomer.denied) assert.equal(searchedCustomer.rows[0]?.id, "customer-test-02");

  const anonymousCustomerDetail = await inRequest(() => loadCustomer(targetCustomerId));
  assert.ok(!anonymousCustomerDetail || anonymousCustomerDetail.denied);
  const unauthorizedCustomerDetail = await inRequest(
    () => loadCustomer(targetCustomerId),
    tokens.contentOnly,
  );
  assert.ok(!unauthorizedCustomerDetail || unauthorizedCustomerDetail.denied);
  const customerDetail = await inRequest(() => loadCustomer(targetCustomerId), tokens.support);
  assert.equal(customerDetail?.denied, false);
  if (customerDetail && !customerDetail.denied) {
    assert.equal(customerDetail.mobile, "09123456789");
    assert.equal(customerDetail.orderCount, 25);
    assert.equal(customerDetail.orders.length, 20);
    assert.equal(customerDetail.addresses[0]?.addressLine, "نشانی آزمایشی برای نمایه مشتری");
    assert.equal(customerDetail.canWrite, false);
  }
});

test("customer status mutation requires write permission and an audited reason without changing the verified mobile", async () => {
  const noReason = await inRequest(
    () => setCustomerStatus(targetCustomerId, "blocked", "  "),
    tokens.superAdmin,
  );
  assert.equal(noReason.ok, false);
  const noWritePermission = await inRequest(
    () => setCustomerStatus(targetCustomerId, "blocked", "بررسی مدیریتی"),
    tokens.support,
  );
  assert.equal(noWritePermission.ok, false);
  const invalidState = await inRequest(
    () => setCustomerStatus(targetCustomerId, "deleted", "درخواست نامعتبر"),
    tokens.superAdmin,
  );
  assert.equal(invalidState.ok, false);
  const [before] = await db.select().from(customers).where(eq(customers.id, targetCustomerId));
  assert.equal(before?.status, "active");
  assert.equal(
    (await db.select().from(auditLogs).where(eq(auditLogs.action, "customer.status_updated")))
      .length,
    0,
  );

  const ownProfile = await inRequest(
    () =>
      updateCustomerProfile({
        firstName: "آزاده",
        lastName: "رضایی ویرایش‌شده",
        gender: null,
        ageGroup: null,
      }),
    tokens.customer,
    CUSTOMER_COOKIE,
  );
  assert.equal(ownProfile.ok, true);
  const [afterProfile] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, targetCustomerId));
  assert.equal(afterProfile?.mobile, "09123456789");

  const changed = await inRequest(
    () => setCustomerStatus(targetCustomerId, "blocked", "  درخواست کارشناس؛ احراز دوباره  "),
    tokens.superAdmin,
  );
  assert.equal(changed.ok, true);
  const [after] = await db.select().from(customers).where(eq(customers.id, targetCustomerId));
  assert.equal(after?.status, "blocked");
  assert.equal(after?.mobile, "09123456789");
  const [audit] = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.action, "customer.status_updated"));
  assert.equal(audit?.actorId, "admin-super-test");
  assert.equal(audit?.entityId, targetCustomerId);
  assert.deepEqual(audit?.metadata, {
    from: "active",
    to: "blocked",
    reason: "درخواست کارشناس؛ احراز دوباره",
  });
  const blockedFilter = await inRequest(
    () => loadCustomers({ q: "", page: 1, status: "blocked" }),
    tokens.support,
  );
  assert.equal(blockedFilter.denied, false);
  if (!blockedFilter.denied)
    assert.deepEqual(
      blockedFilter.rows.map((row) => row.id),
      [targetCustomerId],
    );
});

test("inventory desk and adjustments enforce permissions, stock bounds, snapshots, reason history, audit, and PGlite race behavior", async () => {
  const deniedList = await inRequest(
    () => loadInventoryDesk({ q: "", categoryId: "", stock: "", page: 1, logPage: 1 }),
    tokens.contentOnly,
  );
  assert.equal(deniedList.denied, true);
  const listed = await inRequest(
    () =>
      loadInventoryDesk({
        q: "INVENTORY-AUDIT-TEST-01",
        categoryId: "",
        stock: "",
        page: 1,
        logPage: 1,
      }),
    tokens.productManager,
  );
  assert.equal(listed.denied, false);
  if (!listed.denied) {
    const row = listed.rows.find((item) => item.variantId === variantId);
    assert.ok(row);
    assert.equal(row?.onHand, 10);
    assert.equal(row?.reserved, 3);
    assert.equal(row?.sellable, 7);
    assert.equal(row?.sellable, row!.onHand - row!.reserved);
  }

  const noWriteRole = await inRequest(
    () => adjustInventory(variantId, 1, "اصلاح شمارش"),
    tokens.support,
  );
  assert.equal(noWriteRole.ok, false);
  const noReason = await inRequest(() => adjustInventory(variantId, 1, " "), tokens.superAdmin);
  assert.equal(noReason.ok, false);
  const zeroDelta = await inRequest(
    () => adjustInventory(variantId, 0, "شمارش بدون تغییر"),
    tokens.superAdmin,
  );
  assert.equal(zeroDelta.ok, false);
  const belowReserved = await inRequest(
    () => adjustInventory(variantId, -8, "اصلاح بیش از حد"),
    tokens.superAdmin,
  );
  assert.equal(belowReserved.ok, false);
  const [unchanged] = await db.select().from(inventory).where(eq(inventory.variantId, variantId));
  assert.equal(unchanged?.onHand, 10);
  assert.equal(unchanged?.reserved, 3);
  assert.equal(
    (await db.select().from(inventoryLogs).where(eq(inventoryLogs.variantId, variantId))).length,
    0,
  );

  const adjusted = await inRequest(
    () => adjustInventory(variantId, 2, "شمارش فیزیکی؛ افزایش دو واحد"),
    tokens.superAdmin,
  );
  assert.equal(adjusted.ok, true);
  const [after] = await db.select().from(inventory).where(eq(inventory.variantId, variantId));
  assert.equal(after?.onHand, 12);
  assert.equal(after?.reserved, 3);
  const [movement] = await db
    .select()
    .from(inventoryLogs)
    .where(eq(inventoryLogs.variantId, variantId));
  assert.equal(movement?.delta, 2);
  assert.equal(movement?.note, "شمارش فیزیکی؛ افزایش دو واحد");
  assert.equal(movement?.onHandBefore, 10);
  assert.equal(movement?.onHandAfter, 12);
  assert.equal(movement?.reservedBefore, 3);
  assert.equal(movement?.reservedAfter, 3);
  assert.equal(movement?.actorAdminId, "admin-super-test");
  const [audit] = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.action, "inventory.adjusted"));
  assert.equal(audit?.actorId, "admin-super-test");
  assert.equal(audit?.entityId, variantId);

  const deskHistory = await inRequest(
    () =>
      loadInventoryDesk({
        q: "INVENTORY-AUDIT-TEST-01",
        categoryId: "",
        stock: "",
        page: 1,
        logPage: 1,
      }),
    tokens.productManager,
  );
  assert.equal(deskHistory.denied, false);
  if (!deskHistory.denied) {
    const log = deskHistory.logs.find((item) => item.id === movement?.id);
    assert.equal(log?.note, "شمارش فیزیکی؛ افزایش دو واحد");
    assert.equal(log?.onHandBefore, 10);
    assert.equal(log?.onHandAfter, 12);
    assert.equal(log?.reservedBefore, 3);
    assert.equal(log?.reservedAfter, 3);
  }

  await db
    .update(inventory)
    .set({ onHand: 10, reserved: 3 })
    .where(eq(inventory.variantId, variantId));
  const concurrent = await Promise.all([
    inRequest(() => adjustInventory(variantId, -4, "آزمون هم‌زمان اول"), tokens.superAdmin),
    inRequest(() => adjustInventory(variantId, -4, "آزمون هم‌زمان دوم"), tokens.superAdmin),
  ]);
  assert.equal(concurrent.filter((result) => result.ok).length, 1);
  const [afterRace] = await db.select().from(inventory).where(eq(inventory.variantId, variantId));
  assert.equal(afterRace?.onHand, 6);
  assert.equal(afterRace?.reserved, 3);
});

test("reports honor the selected date range while inventory remains a current-state snapshot", async () => {
  const all = await inRequest(() => loadReports("all"), tokens.superAdmin);
  assert.equal(all.denied, false);
  if (all.denied) return;
  assert.equal(all.range, "all");
  assert.ok(all.orderStatus.some((row) => row.value === "25"));
  const today = await inRequest(() => loadReports("today"), tokens.superAdmin);
  assert.equal(today.denied, false);
  if (!today.denied) {
    assert.equal(today.range, "today");
    assert.equal(
      today.orderStatus.reduce((sum, row) => sum + Number(row.value), 0),
      0,
    );
    assert.ok(today.inventory.some((row) => row.label === "موجودی فیزیکی"));
  }
  const deniedReport = await inRequest(() => loadReports("all"), tokens.support);
  assert.equal(deniedReport.denied, true);
});

test("admin session revocation requires admins.write, revokes every active session and records an audit", async () => {
  const denied = await inRequest(() => revokeAdminSessions("admin-support-test"), tokens.support);
  assert.equal(denied.ok, false);
  const own = await inRequest(() => revokeAdminSessions("admin-super-test"), tokens.superAdmin);
  assert.equal(own.ok, false);
  const revoked = await inRequest(
    () => revokeAdminSessions("admin-support-test"),
    tokens.superAdmin,
  );
  assert.equal(revoked.ok, true);
  if (revoked.ok) assert.equal(revoked.revoked, 1);
  const [session] = await db
    .select()
    .from(adminSessions)
    .where(eq(adminSessions.id, "session-admin-support-test"));
  assert.ok(session?.revokedAt);
  const [audit] = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.action, "admin.sessions_revoked"));
  assert.equal(audit?.actorId, "admin-super-test");
  assert.deepEqual(audit?.metadata, { revokedCount: 1 });
});

test("reconciliation queue is permission-protected, searchable, paginated and excludes private provider evidence", async () => {
  const now = Date.now();
  const fixtures = Array.from({ length: 106 }, (_, i) => ({
    id: `recon-order-${i}`,
    publicCode: `SH-20261202-R${String(i).padStart(3, "0")}`,
    customerId: targetCustomerId,
    fullName: "Synthetic reconciliation",
    mobile: "09120000000",
    province: "Test",
    city: "Test",
    addressLine: "Synthetic",
    subtotalIrr: 1000,
    totalIrr: 1000,
  }));
  await db.insert(orders).values(fixtures);
  await db.insert(paymentAttempts).values(
    fixtures.map((order, i) => ({
      id: `recon-attempt-${i}`,
      orderId: order.id,
      provider: "payping",
      amountIrr: 1000,
      providerAmountToman: 100,
      idempotencyKey: crypto.randomUUID(),
      state: "provider_outcome_unknown",
      reconciliationRequired: true,
      settlementError: "SYNTHETIC_PRIVATE_ERROR_DO_NOT_RETURN",
      providerPaymentCode: `private-code-${i}`,
      createdAt: new Date(now - RECONCILIATION_AGE_MS - 60_000),
    })),
  );
  const denied = await inRequest(
    () => loadAdminOrders({ ...emptyOrderFilters, paymentQ: "recon-attempt" }),
    tokens.contentOnly,
  );
  assert.equal(denied.denied, true);
  const limited = await inRequest(() => loadAdminOrders(emptyOrderFilters), tokens.ordersOnly);
  assert.equal(limited.denied, false);
  if (!limited.denied) assert.equal(limited.reconciliation, undefined);
  const first = await inRequest(
    () => loadAdminOrders({ ...emptyOrderFilters, paymentQ: "recon-attempt-", paymentPage: 1 }),
    tokens.superAdmin,
  );
  assert.equal(first.denied, false);
  if (first.denied) return;
  assert.equal(first.reconciliation?.total, 106);
  assert.equal(first.reconciliation?.rows.length, 20);
  assert.equal(first.reconciliation?.pages, 6);
  const last = await paymentReconciliationQueue(db, "recon-attempt-", 999);
  assert.equal(last.page, 6);
  assert.equal(last.rows.length, 6);
  const searched = await paymentReconciliationQueue(db, fixtures[0].publicCode);
  assert.equal(searched.rows.length, 1);
  assert.equal(searched.rows[0].id, "recon-attempt-0");
  const serialized = JSON.stringify(first.reconciliation);
  for (const privateValue of [
    "SYNTHETIC_PRIVATE_ERROR",
    "private-code",
    "idempotencyKey",
    "providerReference",
    "fullName",
    "mobile",
  ])
    assert.equal(serialized.includes(privateValue), false);
});

test("bounded concurrent maintenance deduplicates new/aged diagnostics and does not starve later attempts", async () => {
  const [a, b] = await Promise.all([
    recordPaymentReconciliationAlerts(db),
    recordPaymentReconciliationAlerts(db),
  ]);
  assert.equal(a + b, 200);
  assert.equal(await recordPaymentReconciliationAlerts(db), 12);
  assert.equal(await recordPaymentReconciliationAlerts(db), 0);
  const rows = await db
    .select()
    .from(opsDiagnostics)
    .where(eq(opsDiagnostics.kind, "payment.reconciliation"));
  assert.equal(rows.length, 212);
  assert.equal(JSON.stringify(rows).includes("SYNTHETIC_PRIVATE_ERROR"), false);
  assert.equal(JSON.stringify(rows).includes("private-code"), false);
  await db
    .update(paymentAttempts)
    .set({ state: "settled", reconciliationRequired: false })
    .where(eq(paymentAttempts.id, "recon-attempt-0"));
  assert.equal((await paymentReconciliationQueue(db, "SH-20261202-R000")).rows.length, 0);
});

test("verified charge with stock shortfall remains recoverable; authorized settlement retry is idempotent", async () => {
  const [source] = await db.select().from(productVariants).where(eq(productVariants.id, variantId));
  const retryVariant = "recon-short-stock";
  await db.insert(productVariants).values({
    id: retryVariant,
    productId: source.productId,
    sku: retryVariant,
    label: "Synthetic",
    priceIrr: 1000,
    status: "active",
  });
  await db.insert(inventory).values({ variantId: retryVariant, onHand: 0, reserved: 0 });
  await db.insert(orders).values({
    id: "recon-stock-order",
    publicCode: "SH-20261202-RSTK",
    customerId: targetCustomerId,
    fullName: "Synthetic",
    mobile: "09120000000",
    province: "Test",
    city: "Test",
    addressLine: "Synthetic",
    status: "expired",
    stockState: "released",
    paymentStatus: "unpaid",
    subtotalIrr: 1000,
    totalIrr: 1000,
  });
  await db.insert(orderItems).values({
    id: "recon-stock-line",
    orderId: "recon-stock-order",
    variantId: retryVariant,
    productName: "Synthetic",
    variantLabel: "Synthetic",
    sku: retryVariant,
    quantity: 1,
    unitPriceIrr: 1000,
    lineTotalIrr: 1000,
  });
  const key = crypto.randomUUID();
  await db.insert(paymentAttempts).values({
    id: "recon-stock-attempt",
    orderId: "recon-stock-order",
    provider: "payping",
    amountIrr: 1000,
    providerAmountToman: 100,
    idempotencyKey: key,
    providerPaymentCode: "recon-stock-code",
    state: "redirect_pending",
  });
  const priorFetch = globalThis.fetch;
  const names = ["NODE_ENV", "PAYPING_API_KEY"];
  const prior = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  let calls = 0;
  try {
    process.env.NODE_ENV = "production";
    process.env.PAYPING_API_KEY = "synthetic-only";
    globalThis.fetch = (async () => {
      calls += 1;
      return Response.json({
        amount: 100,
        paymentRefId: 889,
        clientRefId: key,
        code: "recon-stock-code",
      });
    }) as typeof fetch;
    const request = () =>
      new Request("https://shop.example/api/payment/payping/callback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status: 1,
          amount: 100,
          paymentRefId: 889,
          clientRefId: key,
          paymentCode: "recon-stock-code",
        }),
      });
    assert.equal((await handlePayPingCallback(request())).status, 202);
    const [pending] = await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.id, "recon-stock-attempt"));
    assert.equal(pending.state, "local_settlement_pending");
    assert.equal(pending.reconciliationRequired, true);
    assert.equal(pending.providerReferenceId, "889");
    assert.equal(pending.verifiedAmountIrr, 1000);
    assert.equal(
      (await paymentReconciliationQueue(db, "recon-stock-attempt")).rows[0].category,
      "settlement",
    );
    const deniedRetry = await inRequest(async () => {
      try {
        await retryPayPingSettlementForAdmin(pending.id);
        return "unexpected-success";
      } catch {
        return "denied";
      }
    }, tokens.ordersOnly);
    assert.equal(deniedRetry, "denied");
    await db.update(inventory).set({ onHand: 1 }).where(eq(inventory.variantId, retryVariant));
    const retried = await inRequest(
      () => retryPayPingSettlementForAdmin(pending.id),
      tokens.superAdmin,
    );
    assert.equal(retried.ok, true);
    assert.equal((await handlePayPingCallback(request())).status, 200);
    const [stock] = await db.select().from(inventory).where(eq(inventory.variantId, retryVariant));
    assert.equal(stock.onHand, 0);
    assert.equal(stock.reserved, 0);
    assert.equal(
      (await db.select().from(payments).where(eq(payments.orderId, "recon-stock-order"))).filter(
        (p) => p.status === "verified",
      ).length,
      1,
    );
    assert.equal(
      calls,
      1,
      "local settlement retry and duplicate callback do not call provider again",
    );
    assert.equal((await paymentReconciliationQueue(db, "recon-stock-attempt")).rows.length, 0);
  } finally {
    globalThis.fetch = priorFetch;
    for (const name of names) {
      if (prior[name] === undefined) delete process.env[name];
      else process.env[name] = prior[name];
    }
  }
});

test("maintenance ages a fresh case once, skips resolved cases and recognizes stalled leases/expired redirects", async () => {
  const now = Date.now();
  const id = "recon-fresh-attempt";
  await db.insert(paymentAttempts).values({
    id,
    orderId: "recon-order-0",
    provider: "payping",
    amountIrr: 1000,
    providerAmountToman: 100,
    idempotencyKey: crypto.randomUUID(),
    state: "provider_outcome_unknown",
    createdAt: new Date(now),
    updatedAt: new Date(now),
  });
  assert.equal(await recordPaymentReconciliationAlerts(db, now), 1);
  assert.equal(await recordPaymentReconciliationAlerts(db, now), 0);
  assert.equal(await recordPaymentReconciliationAlerts(db, now + RECONCILIATION_AGE_MS + 1), 1);
  assert.equal(await recordPaymentReconciliationAlerts(db, now + RECONCILIATION_AGE_MS + 2), 0);
  for (const [state, updatedAt, expiresAt, expected] of [
    ["initiated", now, null, false],
    ["initiated", now - 5 * 60_000 - 1, null, true],
    ["settling", now - 5 * 60_000 - 1, null, true],
    ["redirect_pending", now, now - 1, true],
    ["redirect_pending", now, now + 60_000, false],
    ["provider_verified", now, null, true],
    ["local_settlement_pending", now, null, true],
    ["manual_review", now, null, true],
    ["settled", now, null, false],
  ] as const) {
    await db
      .update(paymentAttempts)
      .set({
        state,
        updatedAt: new Date(updatedAt),
        expiresAt: expiresAt === null ? null : new Date(expiresAt),
        reconciliationRequired: false,
      })
      .where(eq(paymentAttempts.id, id));
    assert.equal(
      (await paymentReconciliationQueue(db, id, 1, now)).rows.length > 0,
      expected,
      state,
    );
  }
  assert.equal(await recordPaymentReconciliationAlerts(db, now + RECONCILIATION_AGE_MS * 2), 0);
});

test("media GET honors the recorded provider across upload-provider switches and never crosses stores on miss/error", async () => {
  const handlers = MediaRoute.options.server?.handlers;
  assert.ok(handlers && typeof handlers === "object");
  const get = handlers.GET;
  assert.ok(typeof get === "function");
  const dir = mkdtempSync(join(tmpdir(), "shahoo-provider-read-"));
  const name = "med-11111111-switch.png";
  const localId = "med-switch-local-asset";
  const s3Id = "med-switch-s3-asset";
  const names = [
    "NODE_ENV",
    "STORAGE_PROVIDER",
    "ALLOW_LOCAL_STORAGE",
    "STORAGE_LOCAL_DIR",
    "STORAGE_S3_ENDPOINT",
    "STORAGE_S3_BUCKET",
    "STORAGE_S3_REGION",
    "STORAGE_S3_ACCESS_KEY_ID",
    "STORAGE_S3_SECRET_ACCESS_KEY",
    "STORAGE_S3_PREFIX",
  ];
  const prior = Object.fromEntries(names.map((key) => [key, process.env[key]]));
  const oldFetch = globalThis.fetch;
  let responseStatus = 200;
  let calls = 0;
  try {
    Object.assign(process.env, {
      NODE_ENV: "production",
      STORAGE_PROVIDER: "s3",
      ALLOW_LOCAL_STORAGE: "true",
      STORAGE_LOCAL_DIR: dir,
      STORAGE_S3_ENDPOINT: "https://objects.example.test",
      STORAGE_S3_BUCKET: "fixture",
      STORAGE_S3_REGION: "auto",
      STORAGE_S3_ACCESS_KEY_ID: "synthetic-only",
      STORAGE_S3_SECRET_ACCESS_KEY: "synthetic-only",
      STORAGE_S3_PREFIX: "media",
    });
    const local = new LocalDiskStorage(dir);
    await local.put(name, new Uint8Array([1]));
    globalThis.fetch = (async (url, init) => {
      calls += 1;
      assert.equal(String(url), `https://objects.example.test/fixture/media/${name}`);
      assert.equal(init?.method, "GET");
      return responseStatus === 200
        ? new Response(new Uint8Array([2]))
        : new Response(null, { status: responseStatus });
    }) as typeof fetch;
    await db.insert(mediaAssets).values([
      {
        id: localId,
        filename: name,
        mimeType: "image/png",
        byteSize: 1,
        storageKey: `local:${name}`,
        publicUrl: `/media/file/${localId}`,
      },
      {
        id: s3Id,
        filename: name,
        mimeType: "image/png",
        byteSize: 1,
        storageKey: `s3:${name}`,
        publicUrl: `/media/file/${s3Id}`,
      },
    ]);
    const read = async (id: string) =>
      (await get({ params: { assetId: id } } as Parameters<typeof get>[0])) as Response;
    const first = await read(localId);
    assert.equal(first.status, 200);
    assert.deepEqual(
      [...new Uint8Array(await first.arrayBuffer())],
      [1],
      "local record must not return same-named S3 bytes",
    );
    assert.equal(calls, 0, "local record must not contact the selected S3 upload provider");
    process.env.STORAGE_PROVIDER = "local";
    const second = await read(s3Id);
    assert.equal(second.status, 200);
    assert.deepEqual(
      [...new Uint8Array(await second.arrayBuffer())],
      [2],
      "S3 record must not return same-named local bytes",
    );
    responseStatus = 404;
    assert.equal((await read(s3Id)).status, 404, "no local fallback on S3 miss");
    responseStatus = 502;
    assert.equal((await read(s3Id)).status, 503, "no local fallback on S3 error");
    process.env.STORAGE_PROVIDER = "s3";
    await local.remove(name);
    const before = calls;
    assert.equal((await read(localId)).status, 404, "no S3 fallback on local missing object");
    assert.equal(calls, before);
    await db.update(mediaAssets).set({ deletedAt: new Date() }).where(eq(mediaAssets.id, localId));
    assert.equal((await read(localId)).status, 404);
    assert.equal(calls, before, "retired asset remains unavailable without provider access");
  } finally {
    globalThis.fetch = oldFetch;
    for (const key of names) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test("legacy and versioned admin login preserve stored credentials; wrong/disabled users receive no new session", async () => {
  const secret = "synthetic-admin-login-only";
  for (const version of ["legacy", "current"]) {
    const id = `password-${version}`;
    const email = `${id}@example.test`;
    const stored = version === "legacy" ? hashSecret(secret) : await hashAdminPassword(secret);
    await db.insert(adminUsers).values({
      id,
      email,
      fullName: "Synthetic password test",
      passwordHash: stored,
      status: "active",
    });
    const wrong = await inRequest(() => loginAdmin(email, "wrong-synthetic-password"));
    assert.equal(wrong.ok, false);
    assert.equal(
      (await db.select().from(adminSessions).where(eq(adminSessions.adminUserId, id))).length,
      0,
    );
    const right = await inRequest(() => loginAdmin(email, secret));
    assert.equal(right.ok, true);
    assert.equal(
      (await db.select().from(adminSessions).where(eq(adminSessions.adminUserId, id))).length,
      1,
    );
    const [unchanged] = await db.select().from(adminUsers).where(eq(adminUsers.id, id));
    assert.equal(unchanged.passwordHash, stored);
    await db.update(adminUsers).set({ status: "disabled" }).where(eq(adminUsers.id, id));
    const disabled = await inRequest(() => loginAdmin(email, secret));
    assert.equal(disabled.ok, false);
    assert.equal(
      (await db.select().from(adminSessions).where(eq(adminSessions.adminUserId, id))).length,
      1,
    );
  }
});
