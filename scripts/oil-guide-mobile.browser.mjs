import assert from "node:assert/strict";

// Invoked by an isolated loopback app fixture; no provider credentials or mutations.
export async function verifyOilGuideMobile(page, origin) {
  const url = new URL(origin);
  assert.equal(url.protocol, "http:");
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
  let posts = 0;
  const countPost = (request) => {
    if (request.method() === "POST") posts++;
  };
  page.on("request", countPost);
  try {
    await page.goto(`${url.origin}/oil-guide`, { waitUntil: "networkidle" });
    const categories = page.getByTestId("oil-category-choices");
    const choices = categories.getByRole("button");
    assert.equal(await choices.count(), 5);
    // Real touch/click coordinates, not force-clicks: expose the persistent Next anchor bug.
    for (const index of [0, 1]) {
      await choices.nth(index).scrollIntoViewIfNeeded();
      const before = await page.evaluate(() => window.scrollY);
      await choices.nth(index).click();
      assert.equal(await choices.nth(index).getAttribute("aria-pressed"), "true");
      assert.ok(
        Math.abs((await page.evaluate(() => window.scrollY)) - before) <= 2,
        "selection must not jump",
      );
    }
    await page.getByRole("button", { name: "ادامه", exact: true }).click();
    const assertStepVisible = async (name) => {
      const heading = page.getByRole("heading", { name, exact: true });
      await heading.waitFor();
      const box = await heading.boundingBox();
      assert.ok(
        box.y >= 80 && box.y + box.height < 500,
        `${name} must be visible below sticky header, y=${box.y}`,
      );
      assert.equal(
        await page
          .getByRole("group", { name: "انتخاب نیازهای مراقبت", exact: true })
          .evaluate((el) => el === document.activeElement),
        true,
      );
    };
    await assertStepVisible("نیاز و کاربرد");
    const needs = page.getByTestId("oil-need-choices");
    const panel = page.locator("#oil-active-needs");
    assert.equal(await panel.getByRole("button").count(), 13);
    await panel.getByRole("button", { name: "خشکی ساقه مو", exact: true }).click();
    const switcher = page.getByTestId("oil-category-switcher");
    await switcher.getByRole("button", { name: /^ریشه مو و پوست سر/ }).click();
    assert.equal(await panel.getByRole("button").count(), 13);
    await panel.getByRole("button", { name: /^شوره خشک/ }).click();
    await switcher.getByRole("button", { name: /^ساقه مو/ }).click();
    assert.equal(
      await panel
        .getByRole("button", { name: "خشکی ساقه مو", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.getByRole("button", { name: "مرور انتخاب‌ها", exact: true }).click();
    await assertStepVisible("مرور انتخاب‌های شما");
    const summary = page.getByTestId("oil-topic-summary");
    for (const text of ["خشکی ساقه مو", "شوره خشک"])
      assert.equal(await summary.getByText(text, { exact: true }).count(), 1);
    await page.getByRole("button", { name: "ویرایش انتخاب‌ها", exact: true }).click();
    await assertStepVisible("نوع مراقبت");
    await choices.nth(0).click(); // Remove shaft: its choices must not survive in summary.
    await page.getByRole("button", { name: "ادامه", exact: true }).click();
    await page.getByRole("button", { name: "مرور انتخاب‌ها", exact: true }).click();
    assert.equal(await summary.getByText("خشکی ساقه مو", { exact: true }).count(), 0);
    await page.getByRole("button", { name: "شروع دوباره", exact: true }).click();
    await assertStepVisible("نوع مراقبت");
    assert.equal(await categories.locator('[aria-pressed="true"]').count(), 0);
    for (const button of await choices.all()) await button.click();
    await page.getByRole("button", { name: "ادامه", exact: true }).click();
    let totalNeeds = 0,
      totalApplications = 0;
    for (const button of await switcher.getByRole("button").all()) {
      await button.click();
      const count = await panel.getByRole("button").count();
      totalNeeds += count;
      await panel.locator("summary").click();
      totalApplications += (await panel.getByRole("button").count()) - count;
      const size = await panel.getByRole("button").first().boundingBox();
      assert.ok(size.height >= 44, "compact choices retain a 44px touch target");
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true,
      );
    }
    assert.equal(totalNeeds, 59);
    assert.equal(totalApplications, 38);
    assert.equal(posts, 0, "topic selection must not submit recommendations");
    assert.equal(
      await needs.locator("#oil-active-needs").count(),
      1,
      "only one category list is expanded",
    );
    return { totalNeeds, totalApplications, posts, scrollAndFocus: "pass" };
  } finally {
    page.off("request", countPost);
  }
}

// Standalone reproduction: clean child env, actual app, in-memory PGlite, loopback only.
if (
  process.argv[1] &&
  import.meta.url === (await import("node:url")).pathToFileURL(process.argv[1]).href
) {
  const { fileURLToPath } = await import("node:url");
  const script = fileURLToPath(import.meta.url);
  if (!process.argv.includes("--isolated-child")) {
    const { spawnSync } = await import("node:child_process");
    const env = Object.fromEntries(
      [
        "PATH",
        "HOME",
        "USERPROFILE",
        "SYSTEMROOT",
        "TEMP",
        "TMP",
        "TMPDIR",
        "LANG",
        "CHROMIUM_EXECUTABLE_PATH",
      ]
        .filter((key) => process.env[key])
        .map((key) => [key, process.env[key]]),
    );
    Object.assign(env, {
      NODE_ENV: "development",
      VITE_AUTH_ENABLED: "false",
      SEED_DEMO: "0",
      ECHO_OTP: "0",
      SMS_ENABLED: "0",
    });
    const child = spawnSync(process.execPath, [script, "--isolated-child"], {
      env,
      stdio: "inherit",
    });
    process.exitCode = child.status ?? 1;
  } else {
    assert.equal(process.env.NODE_ENV, "development");
    assert.ok(!process.env.DATABASE_URL && !process.env.OIL_ENCYCLOPEDIA_DATABASE_URL);
    const { createServer } = await import("vite");
    const { chromium } = await import("playwright");
    const { realpathSync } = await import("node:fs");
    const root = fileURLToPath(new URL("../", import.meta.url));
    let server, browser, db;
    try {
      server = await createServer({
        root,
        logLevel: "error",
        server: {
          host: "127.0.0.1",
          port: 0,
          strictPort: true,
          open: false,
          fs: { allow: [root, realpathSync(new URL("../node_modules", import.meta.url))] },
        },
      });
      db = await (await server.ssrLoadModule("/src/lib/db.ts")).getPglite();
      await server.listen();
      const address = server.httpServer.address();
      assert.equal(address.address, "127.0.0.1");
      browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
        args: process.getuid?.() === 0 ? ["--no-sandbox"] : [],
      });
      for (const viewport of [
        { width: 390, height: 844 },
        { width: 360, height: 740 },
        { width: 1280, height: 900 },
      ]) {
        const context = await browser.newContext({
          viewport,
          isMobile: viewport.width < 500,
          hasTouch: viewport.width < 500,
        });
        try {
          await context.route("**/*", (route) =>
            new URL(route.request().url()).hostname === "127.0.0.1"
              ? route.continue()
              : route.abort(),
          );
          console.log(
            JSON.stringify({
              viewport,
              ...(await verifyOilGuideMobile(
                await context.newPage(),
                `http://127.0.0.1:${address.port}`,
              )),
            }),
          );
        } finally {
          await context.close();
        }
      }
    } finally {
      await browser?.close();
      await server?.close();
      await db?.close();
    }
  }
}
