// Actual SHAHOO UI against a synthetic in-memory database, never a hosted URL.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMainModule } from "./with-app-env.mjs";

export function commerceLabEnv(env = {}) {
  if (env.NODE_ENV === "production") throw new Error("Commerce laboratory refuses Production mode");
  const allowed = [
    "PATH",
    "HOME",
    "USERPROFILE",
    "SYSTEMROOT",
    "TEMP",
    "TMP",
    "TMPDIR",
    "LANG",
    "CHROMIUM_EXECUTABLE_PATH",
  ];
  return {
    ...Object.fromEntries(allowed.filter((key) => env[key]).map((key) => [key, env[key]])),
    NODE_ENV: "development",
    ALLOW_DEV_CSP: "1",
    VITE_AUTH_ENABLED: "false",
    SEED_DEMO: "0",
    ECHO_OTP: "0",
    SMS_ENABLED: "0",
    SMS_MODE: "disabled",
    SMS_ORDER_NOTIFICATIONS: "0",
  };
}

export function labRequestAllowed(value, origin, websocket = false) {
  try {
    const url = new URL(value),
      base = new URL(origin);
    return (
      base.protocol === "http:" &&
      base.hostname === "127.0.0.1" &&
      Boolean(base.port) &&
      url.protocol === (websocket ? "ws:" : "http:") &&
      url.host === base.host &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function browserFailureSummary(message, stack = "") {
  const kinds = [
    ["invalid-html", /cannot be.*(?:child|descendant)|cannot contain a nested|validateDOMNesting/i],
    ["hydration", /hydrat/i],
    ["react-preamble", /preamble/i],
    ["aborted", /abort/i],
    ["dynamic-import", /dynamically imported|module script failed|failed to fetch/i],
    ["render-loop", /maximum update|too many re-renders/i],
    ["hook-order", /hooks|should have a queue/i],
    ["undefined-property", /cannot read properties/i],
    ["reference", /not defined|before initialization/i],
    ["csp", /content security|unsafe-eval|nonce/i],
    ["network", /net::ERR_|networkerror|load failed/i],
  ];
  const kind = kinds.find(([, pattern]) => pattern.test(message))?.[0] || "unclassified";
  const frames = [...stack.matchAll(/\/src\/([A-Za-z0-9_.$/-]+\.[cm]?[jt]sx?)(?:\?[^: ]*)?:(\d+)/g)]
    .slice(0, 3)
    .map((m) => ({ file: m[1], line: Number(m[2]) }));
  const components = [
    "OrderView",
    "OrdersView",
    "InventoryView",
    "MediaTab",
    "ContentDesk",
    "CheckoutView",
    "ProductView",
    "CartView",
    "AdminShell",
  ].filter((name) => message.includes(name));
  return { kind, frames, components }; // Never includes the message, UI diff, URL query or private payload.
}

export function browserLabViteOptions(root, lab) {
  return {
    root,
    logLevel: "silent",
    cacheDir: join(lab, "vite-cache"),
    // Fixed-source test: finish explicit client dependency optimization before
    // traffic; cold-cache background rediscovery can invalidate module URLs.
    optimizeDeps: {
      noDiscovery: true,
      // React/TanStack are managed by their existing Vite plugins; do not
      // prebundle excluded framework entrypoints or create a second React.
      include: ["@radix-ui/react-dialog", "lucide-react", "zod", "zustand", "zustand/middleware"],
    },
    server: {
      host: "127.0.0.1",
      port: 0,
      strictPort: true,
      open: false,
      fs: { allow: [root, lab, realpathSync(new URL("../node_modules", import.meta.url))] },
    },
  };
}

export async function hydrated(control, handler) {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    if (
      await control.evaluate(
        (el, name) =>
          Object.keys(el).some(
            (key) => key.startsWith("__reactProps$") && typeof el[key]?.[name] === "function",
          ),
        handler,
      )
    )
      return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail("UI event handler did not hydrate");
}

async function campaign() {
  const root = fileURLToPath(new URL("../", import.meta.url));
  assert.ok(
    !readdirSync(root).some((name) => name.startsWith(".env") && !name.endsWith(".example")),
    "lab refuses local env files",
  );
  const clean = commerceLabEnv(process.env);
  for (const key of Object.keys(process.env)) delete process.env[key];
  Object.assign(process.env, clean);
  const password = randomBytes(24).toString("hex");
  const { hashAdminPassword } = await import("../src/server/auth/admin-password.mjs");
  Object.assign(process.env, {
    PAYMENT_PROVIDER: "sandbox",
    PAYMENT_SANDBOX_SECRET: randomBytes(32).toString("hex"),
    SHAHOO_ADMIN_EMAIL: "browser-agent@example.invalid",
    SHAHOO_ADMIN_PASSWORD_HASH: await hashAdminPassword(password),
    SHAHOO_ADMIN_NAME: "مدیر آزمایشی",
  });
  const lab = mkdtempSync(join(tmpdir(), "shahoo-commerce-browser-"));
  process.env.STORAGE_LOCAL_DIR = join(lab, "media");
  const nativeFetch = globalThis.fetch;
  let origin, server, browser, db, page, admin;
  let phase = "isolated startup";
  const errors = [],
    consoleErrors = [];
  let blocked = 0;
  globalThis.fetch = (input, options) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (!labRequestAllowed(url, origin)) {
      blocked++;
      throw new Error("Lab blocked external fetch");
    }
    return nativeFetch(input, options);
  };
  let cleanupPromise;
  function cleanup() {
    return (cleanupPromise ??= (async () => {
      for (const resource of [browser, server, db]) {
        try {
          await resource?.close();
        } catch {
          process.exitCode = 1;
          console.error("FAIL: lab resource cleanup");
        }
      }
      globalThis.fetch = nativeFetch;
      try {
        rmSync(lab, { recursive: true, force: true });
      } catch {
        process.exitCode = 1;
        console.error("FAIL: lab temporary-file cleanup");
      }
    })());
  }
  const cancelled = () => {
    process.exitCode = 1;
    void cleanup();
  };
  process.once("SIGTERM", cancelled);
  process.once("SIGINT", cancelled);
  try {
    const { createServer } = await import("vite");
    const { chromium } = await import("playwright");
    server = await createServer(browserLabViteOptions(root, lab));
    db = await (await server.ssrLoadModule("/src/lib/db.ts")).getPglite();
    const token = randomBytes(32).toString("base64url");
    await db.exec(`
      INSERT INTO product_categories(id,slug,name,short_name) VALUES ('lab-category','lab-category','دسته آزمایشی','آزمایشی');
      INSERT INTO products(id,category_id,slug,sku,name,status) VALUES ('lab-product','lab-category','lab-product','LAB-P','محصول آزمایشی مرورگر','published');
      INSERT INTO product_variants(id,product_id,sku,label,price_irr,is_default) VALUES ('lab-variant','lab-product','LAB-V','بسته آزمایشی',1250000,true);
      INSERT INTO product_variants(id,product_id,sku,label,price_irr,is_default) VALUES ('lab-large','lab-product','LAB-L','بسته بزرگ آزمایشی',2500000,false);
      INSERT INTO inventory(variant_id,on_hand,reserved) VALUES ('lab-variant',10,0),('lab-large',5,0);
      INSERT INTO shipping_methods(id,key,title,price_irr,provider) VALUES ('lab-shipping','lab-shipping','ارسال دستی آزمایشی',250000,'manual');
      INSERT INTO coupons(id,code,percent_off,usage_limit,per_customer_limit) VALUES ('lab-coupon','LAB10',10,10,1);
      INSERT INTO customers(id,mobile,full_name,first_name,last_name) VALUES ('lab-customer','09120000001','کاربر آزمایشی','کاربر','آزمایشی');
    `);
    await db.query(
      "INSERT INTO customer_sessions(id,customer_id,token_hash,expires_at) VALUES ('lab-session','lab-customer',$1,now()+interval '1 hour')",
      [createHash("sha256").update(token).digest("hex")],
    );
    await server.listen();
    const address = server.httpServer.address();
    assert.equal(address.address, "127.0.0.1");
    origin = `http://127.0.0.1:${address.port}`;
    process.env.APP_URL = origin;
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
      args: process.getuid?.() === 0 ? ["--no-sandbox"] : [],
    });

    async function context(customer = false, mobile = false) {
      const ctx = await browser.newContext({
        serviceWorkers: "block",
        viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 },
      });
      await ctx.route("**/*", (route) => {
        if (labRequestAllowed(route.request().url(), origin)) return route.continue();
        blocked++;
        return route.abort();
      });
      await ctx.routeWebSocket("**", (socket) => {
        if (labRequestAllowed(socket.url(), origin, true)) socket.connectToServer();
        else {
          blocked++;
          socket.close();
        }
      });
      ctx.on("page", (page) => {
        page.on("pageerror", (error) =>
          errors.push({ phase, ...browserFailureSummary(error.message, error.stack) }),
        );
        page.on("console", (message) => {
          if (message.type() === "error")
            consoleErrors.push({ phase, ...browserFailureSummary(message.text()) });
        });
        page.on("response", (response) => {
          if (response.status() >= 500) {
            const path = new URL(response.url()).pathname;
            errors.push({
              phase,
              kind: "http-5xx",
              status: response.status(),
              resource: path.includes("/deps/")
                ? "optimized-dependency"
                : path.startsWith("/src/")
                  ? "source-module"
                  : path.startsWith("/_serverFn/")
                    ? "server-function"
                    : "other",
            });
          }
        });
      });
      if (customer)
        await ctx.addCookies([
          { name: "shahoo_customer", value: token, url: origin, httpOnly: true, sameSite: "Lax" },
        ]);
      return ctx;
    }
    const customer = await context(true, true);
    const staff = await context();
    page = await customer.newPage();
    admin = await staff.newPage();
    page.setDefaultTimeout(15000);
    admin.setDefaultTimeout(15000);
    async function one(sql, args = []) {
      return (await db.query(sql, args)).rows[0];
    }
    async function loginAdmin() {
      await admin.goto(origin + "/admin");
      await admin.locator("form").waitFor();
      await hydrated(admin.locator("form"), "onSubmit");
      await admin.getByLabel("ایمیل یا موبایل").fill("browser-agent@example.invalid");
      await admin.getByLabel("رمز", { exact: true }).fill(password);
      await admin.getByRole("button", { name: "ورود", exact: true }).click();
      await admin
        .getByRole("heading", { name: "ورود مدیر", exact: true })
        .waitFor({ state: "hidden" });
    }
    async function until(check) {
      const end = Date.now() + 15000;
      while (Date.now() < end) {
        if (await check()) return;
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.fail("Persisted fixture state did not reach its expected value");
    }
    async function checkout(coupon = "", exhausted = false, target = page, online = true) {
      phase = "product and add-to-cart";
      await target.goto(origin + "/product/lab-product");
      const add = target.getByRole("button", { name: "افزودن به سبد", exact: true });
      await add.click();
      await target.getByText("به سبد اضافه شد.", { exact: true }).waitFor();
      phase = "customer checkout form";
      await target.goto(origin + "/checkout");
      await target.getByLabel("نام و نام خانوادگی", { exact: true }).waitFor();
      await hydrated(
        target
          .getByRole("button", { name: "ثبت سفارش پرداخت‌نشده", exact: true })
          .locator("xpath=ancestor::form"),
        "onSubmit",
      );
      if (!online) {
        await target.getByLabel("نام و نام خانوادگی", { exact: true }).fill("مهمان آزمایشی");
        await target.locator('[name="tel"]').fill("09120000002");
      }
      await target.locator('[name="address-level1"]').selectOption({ label: "تهران" });
      await target.locator('select[name="address-level2"]').selectOption({ label: "تهران" });
      await target.locator('[name="street-address"]').fill("نشانی مصنوعی آزمایش محلی");
      await target.locator('[name="postal-code"]').fill("1111111111");
      await target.getByLabel("ارسال دستی آزمایشی", { exact: false }).check();
      if (coupon) {
        const couponInput = target.getByLabel("کد تخفیف", { exact: true });
        await couponInput.fill(coupon);
        // Stay inside the document: tabbing beyond its final control reaches
        // browser chrome and correctly triggers the separate identity fence.
        await couponInput.press("Shift+Tab");
        await target.keyboard.press("Tab");
        assert.ok(
          await couponInput.evaluate((el) => el === document.activeElement),
          "Coupon keyboard focus must return normally",
        );
        if (exhausted)
          await target
            .getByRole("status")
            .filter({ hasText: "سهم استفادهٔ شما از این کد تخفیف تمام شده است." })
            .waitFor();
      }
      if (online) await target.getByLabel(/پرداخت آنلاین با/).check();
      else assert.equal(await target.getByLabel(/پرداخت آنلاین با/).count(), 0);
      const submit = target.getByRole("button", {
        name: online ? "ثبت سفارش و پرداخت آنلاین" : "ثبت سفارش پرداخت‌نشده",
        exact: true,
      });
      if (online) await submit.click();
      else {
        await until(async () => submit.isEnabled());
        // Native form events in the same tick exercise the duplicate-submit fence.
        await submit.locator("xpath=ancestor::form").evaluate((form) => {
          form.requestSubmit();
          form.requestSubmit();
        });
      }
      if (exhausted) {
        await target
          .getByRole("alert")
          .filter({ hasText: "سهم استفادهٔ شما از این کد تخفیف تمام شده است." })
          .waitFor();
        assert.equal(Number((await one("SELECT count(*) AS n FROM orders")).n), 1);
        assert.equal(
          (await one("SELECT reserved FROM inventory WHERE variant_id='lab-variant'")).reserved,
          0,
        );
        await target.getByLabel("کد تخفیف", { exact: true }).fill("");
        await target
          .getByRole("button", {
            name: online ? "ثبت سفارش و پرداخت آنلاین" : "ثبت سفارش پرداخت‌نشده",
            exact: true,
          })
          .click();
      }
      await target.waitForURL(online ? /\/payment\/sandbox\/sbx-/ : /\/order\//);
      return target.url(); // private attempt URL stays in memory, never logged.
    }
    phase = "staff login and customer sandbox approval denial";
    await loginAdmin();
    phase = "variant selection and cart add/update/remove";
    await page.goto(origin + "/product/lab-product");
    const large = page.getByRole("button", { name: "بسته بزرگ آزمایشی", exact: true });
    await hydrated(large, "onClick");
    await large.click();
    await page.getByRole("button", { name: "افزودن به سبد", exact: true }).click();
    await page.getByText("به سبد اضافه شد.", { exact: true }).waitFor();
    await page.goto(origin + "/cart");
    const quantity = page.getByRole("spinbutton");
    await hydrated(quantity, "onChange");
    await quantity.fill("3");
    await quantity.press("Enter");
    await until(
      async () =>
        Number(
          (await one("SELECT quantity FROM cart_items WHERE variant_id='lab-large'")).quantity,
        ) === 3,
    );
    await page.getByRole("button", { name: /حذف .* از سبد/ }).click();
    await page.getByText("سبد خالی است.", { exact: true }).waitFor();
    assert.equal(Number((await one("SELECT count(*) AS n FROM cart_items")).n), 0);
    const firstUrl = await checkout("LAB10");
    assert.equal(await page.getByRole("button", { name: "پرداخت موفق (شبیه‌سازی)" }).count(), 0);
    assert.equal(Number((await one("SELECT count(*) AS n FROM payments")).n), 0);
    phase = "discounted checkout and authorized simulated capture";
    let order = await one("SELECT * FROM orders ORDER BY created_at DESC LIMIT 1");
    assert.equal(Number(order.subtotal_irr), 1250000);
    assert.equal(Number(order.discount_irr), 125000);
    assert.equal(Number(order.shipping_irr), 250000);
    assert.equal(Number(order.total_irr), 1375000);
    let callbackUrl;
    admin.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/payment/gateway/sandbox/callback")
        callbackUrl = request.url();
    });
    await admin.goto(firstUrl);
    await hydrated(
      admin.getByRole("button", { name: "پرداخت موفق (شبیه‌سازی)", exact: true }),
      "onClick",
    );
    await admin.getByRole("button", { name: "پرداخت موفق (شبیه‌سازی)", exact: true }).click();
    await admin.waitForURL(/\/order\//);
    assert.equal(
      (await one("SELECT payment_status FROM orders WHERE id=$1", [order.id])).payment_status,
      "verified",
    );
    assert.equal(Number((await one("SELECT count(*) AS n FROM payments")).n), 1);
    assert.ok(callbackUrl);
    await staff.request.get(callbackUrl); // Actual signed callback replay; URL never printed.
    await admin.reload();
    await page.goto(firstUrl);
    await admin.goto(firstUrl);
    assert.equal(Number((await one("SELECT count(*) AS n FROM payments")).n), 1);
    assert.equal(
      Number((await one("SELECT used_count FROM coupons WHERE id='lab-coupon'")).used_count),
      1,
    );
    const stock = await one("SELECT * FROM inventory WHERE variant_id='lab-variant'");
    assert.equal(stock.on_hand, 9);
    assert.equal(stock.reserved, 0);
    phase = "customer invoice downloads";
    await page.goto(origin + "/order/" + order.public_code);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      "Mobile receipt must not overflow horizontally",
    );
    async function invoiceDownload(label, suffix) {
      const button = page.getByRole("button", { name: label, exact: true });
      await hydrated(button, "onClick");
      const pending = page.waitForEvent("download");
      await button.click();
      const download = await pending;
      assert.ok(download.suggestedFilename().endsWith(suffix));
      assert.equal(await download.failure(), null);
      const stream = await download.createReadStream();
      assert.ok(stream);
      const chunks = [];
      let size = 0;
      for await (const chunk of stream) {
        size += chunk.length;
        assert.ok(size <= 2_000_000, "Synthetic invoice download must stay bounded");
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      await download.delete();
      return bytes;
    }
    const png = await invoiceDownload("خروجی PNG", ".png");
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.ok(png.readUInt32BE(16) > 0 && png.readUInt32BE(20) > 0);
    const xlsx = await invoiceDownload("خروجی Excel (XLSX)", ".xlsx");
    let sheet = null;
    for (let offset = 0; offset + 30 <= xlsx.length && xlsx.readUInt32LE(offset) === 0x04034b50;) {
      assert.equal(
        xlsx.readUInt16LE(offset + 8),
        0,
        "Existing invoice exporter uses stored ZIP members",
      );
      const size = xlsx.readUInt32LE(offset + 18);
      const nameSize = xlsx.readUInt16LE(offset + 26),
        extraSize = xlsx.readUInt16LE(offset + 28);
      const name = xlsx.subarray(offset + 30, offset + 30 + nameSize).toString("utf8");
      const start = offset + 30 + nameSize + extraSize;
      assert.ok(start + size <= xlsx.length);
      if (name === "xl/worksheets/sheet1.xml")
        sheet = xlsx.subarray(start, start + size).toString("utf8");
      offset = start + size;
    }
    assert.ok(sheet?.includes(order.public_code) && sheet.includes("LAB-V"));
    assert.ok(
      sheet
        .split("</row>")
        .find((row) => row.includes("مبلغ قابل پرداخت (ریال)"))
        ?.includes(`<v>${Number(order.total_irr)}</v>`),
      "Downloaded worksheet must contain the persisted server total",
    );
    phase = "admin order-list filter";
    await admin.goto(origin + "/admin/orders");
    await admin.getByLabel("جستجوی سفارش").fill(order.public_code);
    await admin.getByLabel("وضعیت پرداخت", { exact: true }).selectOption("verified");
    await admin.getByRole("button", { name: "اعمال فیلتر", exact: true }).click();
    await admin.getByRole("link", { name: order.public_code, exact: true }).waitFor();
    phase = "authorized inventory correction";
    await admin.goto(origin + "/admin/inventory");
    await hydrated(
      admin.getByRole("button", { name: "ثبت اصلاح", exact: true }).locator("xpath=ancestor::form"),
      "onSubmit",
    );
    await admin
      .getByRole("button", { name: "ثبت اصلاح", exact: true })
      .locator("xpath=ancestor::form")
      .locator("select")
      .selectOption("lab-variant");
    await admin.getByLabel("تغییر عدد", { exact: true }).fill("1");
    await admin.getByLabel("دلیل", { exact: true }).fill("اصلاح مصنوعی آزمون مرورگر");
    await admin.getByLabel("تغییر موجودی را تأیید می‌کنم").check();
    admin.once("dialog", async (dialog) => {
      if (
        dialog.type() === "confirm" &&
        dialog.message() === "این اصلاح موجودی ثبت دائمی خواهد شد. ادامه می‌دهید؟"
      )
        await dialog.accept();
      else {
        errors.push("unexpected-dialog");
        await dialog.dismiss();
      }
    });
    await admin.getByRole("button", { name: "ثبت اصلاح", exact: true }).click();
    await until(
      async () =>
        (await one("SELECT on_hand FROM inventory WHERE variant_id='lab-variant'")).on_hand === 10,
    );
    assert.equal(
      Number(
        (
          await one(
            "SELECT count(*) AS n FROM inventory_logs WHERE note='اصلاح مصنوعی آزمون مرورگر'",
          )
        ).n,
      ),
      1,
    );

    phase = "exhausted coupon and declined payment";
    const secondUrl = await checkout("LAB10", true);
    const second = await one("SELECT * FROM orders ORDER BY created_at DESC LIMIT 1");
    assert.notEqual(second.id, order.id);
    assert.equal(Number(second.discount_irr), 0);
    assert.equal(Number(second.total_irr), 1500000);
    await admin.goto(secondUrl);
    const decline = admin.getByRole("button", { name: "پرداخت ناموفق / انصراف", exact: true });
    await hydrated(decline, "onClick");
    await decline.click();
    await admin.waitForURL(/\/order\//);
    assert.equal(
      (
        await one(
          "SELECT state FROM payment_attempts WHERE order_id=$1 ORDER BY created_at DESC LIMIT 1",
          [second.id],
        )
      ).state,
      "failed",
    );
    assert.equal(Number((await one("SELECT count(*) AS n FROM payments")).n), 1);
    phase = "customer retry and successful second capture";
    await page.goto(origin + "/order/" + second.public_code);
    const retry = page.getByRole("button", { name: /پرداخت آنلاین سفارش/ });
    await hydrated(retry, "onClick");
    await retry.click();
    await page.waitForURL(/\/payment\/sandbox\/sbx-/);
    assert.notEqual(page.url(), secondUrl);
    await admin.goto(page.url());
    const approve = admin.getByRole("button", { name: "پرداخت موفق (شبیه‌سازی)", exact: true });
    await hydrated(approve, "onClick");
    await approve.click();
    await admin.waitForURL(/\/order\//);
    assert.equal(Number((await one("SELECT count(*) AS n FROM orders")).n), 2);
    assert.equal(Number((await one("SELECT count(*) AS n FROM payments")).n), 2);
    assert.equal(Number((await one("SELECT count(*) AS n FROM payment_attempts")).n), 3);
    assert.equal(
      Number((await one("SELECT used_count FROM coupons WHERE id='lab-coupon'")).used_count),
      1,
    );
    const finalStock = await one("SELECT * FROM inventory WHERE variant_id='lab-variant'");
    assert.equal(finalStock.on_hand, 9);
    assert.equal(finalStock.reserved, 0);

    phase = "guest manual checkout and receipt refresh/back";
    const guest = await context(false, true);
    const guestPage = await guest.newPage();
    await checkout("", false, guestPage, false);
    const guestOrder = await one("SELECT * FROM orders WHERE customer_id IS NULL");
    assert.equal(guestOrder.payment_status, "unpaid");
    assert.equal(guestOrder.stock_state, "held");
    assert.equal(Number(guestOrder.total_irr), 1500000);
    await guestPage.reload();
    await guestPage.goBack();
    await guestPage.goForward();
    assert.equal(Number((await one("SELECT count(*) AS n FROM orders")).n), 3);
    assert.equal(
      (await one("SELECT reserved FROM inventory WHERE variant_id='lab-variant'")).reserved,
      1,
    );
    await guest.close();

    phase = "local media upload/read/reference protection/retirement";
    const anonymous = await context();
    const forbidden = await anonymous.request.post(origin + "/api/media-upload", {
      multipart: { alt: "synthetic" },
    });
    assert.equal(forbidden.status(), 401);
    await anonymous.close();
    const crossSite = await staff.request.post(origin + "/api/media-upload", {
      headers: { Origin: "https://synthetic.invalid", "Sec-Fetch-Site": "cross-site" },
      multipart: { alt: "synthetic" },
    });
    assert.equal(crossSite.status(), 403);
    await admin.goto(origin + "/admin/content");
    const mediaTab = admin.getByRole("button", { name: "رسانه", exact: true });
    await hydrated(mediaTab, "onClick");
    await mediaTab.click();
    await hydrated(
      admin
        .getByRole("button", { name: "بارگذاری تصویر", exact: true })
        .locator("xpath=ancestor::form"),
      "onSubmit",
    );
    const jpeg = (await import("jpeg-js")).default.encode(
      { data: Buffer.from([120, 100, 80, 255]), width: 1, height: 1 },
      80,
    ).data;
    await admin
      .getByLabel("انتخاب فایل تصویر")
      .setInputFiles({ name: "lab.jpg", mimeType: "image/jpeg", buffer: jpeg });
    await admin.getByLabel("متن جایگزین تصویر", { exact: true }).fill("تصویر مصنوعی مرورگر");
    await admin.getByRole("button", { name: "بارگذاری تصویر", exact: true }).click();
    const assetCard = admin.locator("article").filter({ hasText: "تصویر مصنوعی مرورگر" });
    await assetCard.waitFor();
    const asset = await one("SELECT * FROM media_assets WHERE alt='تصویر مصنوعی مرورگر'");
    const imageResponse = await staff.request.get(origin + asset.public_url);
    assert.equal(imageResponse.status(), 200);
    assert.match(imageResponse.headers()["content-type"], /image\/jpeg/);
    await db.query(
      "INSERT INTO product_images(id,product_id,media_id,url) VALUES ('lab-image','lab-product',$1,$2)",
      [asset.id, asset.public_url],
    );
    await assetCard.getByRole("button", { name: "کنار گذاشتن", exact: true }).click();
    await admin
      .getByText("این رسانه هنوز به بنر، مقاله یا تصویر محصول وصل است.", { exact: true })
      .waitFor();
    assert.equal((await staff.request.get(origin + asset.public_url)).status(), 200);
    await db.query("DELETE FROM product_images WHERE id='lab-image'");
    await assetCard.getByRole("button", { name: "کنار گذاشتن", exact: true }).click();
    await assetCard.waitFor({ state: "hidden" });
    assert.equal((await staff.request.get(origin + asset.public_url)).status(), 404);

    assert.equal(blocked, 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(consoleErrors, []);
    await customer.close();
    await staff.close();
    console.log(
      "PASS: local mobile cart/customer/guest checkout, accessible coupon preview/rejection and keyboard focus, PNG/XLSX invoices, sandbox success/decline/retry, callback replay, admin filters/inventory and media; no browser errors or external requests",
    );
  } catch (error) {
    const line = error?.stack?.match(/commerce\.browser\.mjs:(\d+)/)?.[1] || "unknown";
    const operation = error?.message?.match(/^([a-zA-Z_.]+):/)?.[1] || "assertion";
    console.error(
      JSON.stringify({
        phase,
        operation,
        line,
        failure: browserFailureSummary(error?.message || "", error?.stack || ""),
        timedOut: error?.name === "TimeoutError",
        blocked,
        pageErrors: errors,
        consoleErrors: consoleErrors,
      }),
    );
    console.error(
      `FAIL: commerce browser phase ${phase}; ${operation}; line ${line}; private details suppressed`,
    );
    process.exitCode = 1;
  } finally {
    await cleanup();
    process.removeListener("SIGTERM", cancelled);
    process.removeListener("SIGINT", cancelled);
  }
}

if (isMainModule(import.meta.url)) {
  assert.ok(
    process.argv.slice(2).every((arg) => arg === "--lab-child"),
    "No hosted URL, DB or arbitrary output argument is accepted",
  );
  if (!process.argv.includes("--lab-child")) {
    const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--lab-child"], {
      env: commerceLabEnv(process.env),
      stdio: "inherit",
      timeout: 300000,
    });
    process.exitCode = child.status ?? 1;
  } else {
    await campaign();
  }
}
