const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require(process.env.SITE_PLAYWRIGHT || "@playwright/test");

(async () => {
  const root = path.resolve(__dirname);
  const types = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".ttf": "font/ttf",
    ".woff2": "font/woff2",
    ".png": "image/png",
  };
  const server = http.createServer(async (request, response) => {
    const file = path.resolve(
      root,
      "." +
        decodeURIComponent(new URL(request.url, "http://localhost").pathname),
    );
    if (file !== root && !file.startsWith(root + path.sep)) {
      response.writeHead(403).end();
      return;
    }
    try {
      const target = file === root ? path.join(root, "index.html") : file;
      const content = await fs.readFile(target);
      response
        .writeHead(200, {
          "Content-Type":
            types[path.extname(target)] || "application/octet-stream",
        })
        .end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("https://api.github.com/**", (route) => route.abort());
    await page.goto(url);
    const scene = async (id) => {
      await page.waitForFunction(
        (id) =>
          document.querySelector(".panel.is-active")?.id === id &&
          !document.querySelector(".is-animating"),
        id,
      );
      assert.equal(await page.evaluate(() => scrollY), 0);
      assert.equal(await page.locator(".panel:not([inert])").count(), 1);
    };
    await scene("giris");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(
      () => document.querySelectorAll(".release-note").length > 1,
    );
    const metricsClient = await page.context().newCDPSession(page);
    await metricsClient.send("Performance.enable");
    const layouts = async () =>
      (await metricsClient.send("Performance.getMetrics")).metrics.find(
        (metric) => metric.name === "LayoutCount",
      ).value;
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const idleLayouts = await layouts();
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          let frames = 0;
          function tick() {
            if (++frames === 30) resolve();
            else requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        }),
    );
    assert.ok(
      (await layouts()) - idleLayouts <= 4,
      "Decorative animation must not trigger layout every frame",
    );
    assert.equal(
      await page
        .locator(".hero-wave svg")
        .evaluate((element) => getComputedStyle(element).animationName),
      "wave-breathe",
    );
    assert.equal(
      await page
        .locator(".hero-wave .wave-bar")
        .first()
        .evaluate((element) => getComputedStyle(element).animationName),
      "none",
    );
    await page.mouse.move(400, 300);
    await page.mouse.wheel(0, 180);
    await page.waitForFunction(() =>
      document.querySelector(".viewport").classList.contains("is-animating"),
    );
    assert.equal(
      await page
        .locator("#features-title")
        .evaluate((element) => getComputedStyle(element).opacity),
      "1",
      "Incoming scene text must already be visible while sliding",
    );
    await scene("ozellikler");
    await page.keyboard.press("ArrowRight");
    await scene("surum");
    assert.equal(new URL(page.url()).hash, "#surum");
    await page.locator("#next-panel").click();
    await scene("indir");
    assert.equal(
      await page.locator(".progress-track").getAttribute("aria-valuenow"),
      "100",
    );
    await page.locator("#previous-panel").click();
    await scene("surum");
    await page.goto(url + "/#surum");
    await scene("surum");
    await page.waitForFunction(
      () => document.querySelectorAll(".version-stop[data-tag]").length > 1,
    );
    const previousTag = await page
      .locator(".version-stop[data-tag]")
      .nth(1)
      .getAttribute("data-tag");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await scene("surum");
    await page.locator(".version-stop[data-tag]").nth(1).click();
    assert.match(
      await page.locator("#release-link").getAttribute("href"),
      new RegExp(previousTag),
    );
    assert.equal(
      await page.locator("#release-badge").innerText(),
      "ÖNCEKİ KARARLI SÜRÜM",
    );
    await page.locator(".version-stop[data-tag]").first().click();
    const source = JSON.parse(
      await fs.readFile(path.join(root, "updates.json"), "utf8"),
    );
    assert.ok(
      (await page.locator("#release-status").innerText()).includes(
        source.tag_name,
      ),
    );
    const { noteSections } = await import("./notes.js");
    assert.equal(
      (await page.locator(".release-note p").allTextContents()).join(" "),
      noteSections(source.body)
        .map((note) => note.text)
        .join(" "),
    );
    const notes = page.locator(".notes-viewport");
    if (
      await notes.evaluate(
        (element) => element.scrollWidth > element.clientWidth,
      )
    ) {
      await page.locator('[data-notes="1"]').click();
      await page.waitForFunction(
        () => document.querySelector(".notes-viewport").scrollLeft > 0,
      );
    }
    await page.locator('.topbar nav a[href="#giris"]').click();
    await scene("giris");
    await page.mouse.move(450, 570);
    await page.mouse.down();
    await page.mouse.move(100, 570, { steps: 12 });
    await page.mouse.up();
    await scene("ozellikler");
    await page.goBack();
    await scene("surum");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator('.topbar nav a[href="#indir"]').click();
    await scene("indir");
    await page.locator('[data-open="faq"]').click();
    assert.equal(
      await page.locator("#faq").evaluate((element) => element.open),
      true,
    );
    await page.keyboard.press("Escape");
    assert.equal(
      await page.locator("#faq").evaluate((element) => element.open),
      false,
    );
    for (const size of [
      { width: 1440, height: 900 },
      { width: 1366, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 320, height: 568 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(size);
      for (const id of ["giris", "ozellikler", "surum", "indir"]) {
        await page
          .locator(`.topbar nav a[href="#${id}"]`)
          .evaluate((element) => element.click());
        await scene(id);
        const overflow = await page
          .locator(".panel.is-active")
          .evaluate((panel) => {
            const bounds = panel.getBoundingClientRect();
            return [
              ...panel.querySelectorAll(
                "h1,h2,h3,.button,.feature-bottom,.download-credits,.ecosystem,.release-timeline,.release-card",
              ),
            ]
              .filter((element) => {
                if (!element.getClientRects().length) return false;
                const rect = element.getBoundingClientRect();
                return (
                  rect.top < bounds.top - 2 || rect.bottom > bounds.bottom + 2
                );
              })
              .map((element) => element.className || element.tagName);
          });
        assert.deepEqual(
          overflow,
          [],
          `${size.width}x${size.height} ${id}: clipped content`,
        );
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollHeight <= innerHeight,
          ),
          true,
        );
        if (id === "surum") {
          await page.waitForFunction(() =>
            [...document.querySelectorAll(".release-note p")].every(
              (copy) => copy.scrollHeight <= copy.clientHeight + 1,
            ),
          );
          assert.equal(
            await page
              .locator("#release-notes img, #release-notes script")
              .count(),
            0,
          );
        }
        if (process.env.SITE_SCREENSHOTS)
          await page.screenshot({
            path: path.join(
              process.env.SITE_SCREENSHOTS,
              `sesli-${size.width}-${id}.png`,
            ),
          });
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.locator('.topbar nav a[href="#giris"]').click();
    await scene("giris");
    await page.mouse.move(500, 250);
    await page.mouse.wheel(200, 0);
    await scene("ozellikler");
    const touch = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const mobile = await touch.newPage();
    await mobile.route("https://api.github.com/**", (route) => route.abort());
    await mobile.goto(url);
    await mobile.waitForFunction(
      () => !document.querySelector(".is-animating"),
    );
    const cdp = await touch.newCDPSession(mobile);
    async function swipe(y) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: 340, y }],
      });
      for (let i = 1; i <= 10; i++) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: 340 - i * 29, y }],
        });
        await mobile.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    }
    await swipe(650);
    await mobile.waitForFunction(
      () => document.querySelector(".panel.is-active")?.id === "ozellikler",
    );
    const cardY = await mobile
      .locator(".feature-grid")
      .evaluate((element) => element.getBoundingClientRect().top + 100);
    await swipe(cardY);
    await mobile.waitForFunction(
      () => document.querySelector(".feature-grid").scrollLeft > 100,
    );
    assert.equal(
      await mobile.locator(".panel.is-active").getAttribute("id"),
      "ozellikler",
    );
    await touch.close();
    const updating = await browser.newPage({ reducedMotion: "reduce" });
    await updating.clock.install();
    let current = source;
    await updating.route("https://api.github.com/**", (route) =>
      route.fulfill({
        json: route.request().url().endsWith("/latest")
          ? current
          : [current, source],
      }),
    );
    await updating.goto(url + "/#surum");
    await updating.waitForFunction(
      (tag) =>
        document.querySelector("#release-title")?.textContent.includes(tag),
      source.tag_name,
    );
    current = {
      ...source,
      tag_name: "v99.0.0",
      name: "Sesli v99.0.0",
      body: "Yeni sürüm otomatik görüntülenir.",
      assets: source.assets.map((asset) => ({
        ...asset,
        browser_download_url: asset.browser_download_url.replace(
          source.tag_name,
          "v99.0.0",
        ),
      })),
    };
    await updating.clock.fastForward(5 * 60 * 1000);
    await updating.waitForFunction(
      () =>
        document.querySelector("#release-title")?.textContent ===
        "Sesli v99.0.0",
    );
    assert.ok(
      (
        await updating
          .locator('[data-download="Sesli-Android.apk"] a')
          .getAttribute("href")
      ).includes("/v99.0.0/"),
    );
    await updating.close();
    assert.equal(
      await page
        .locator('[data-download] a[href*="/releases/download/"]')
        .count(),
      5,
    );
    assert.match(
      await page.locator(".download-credits").innerText(),
      /Xantheos/,
    );
    for (const path of ["gizlilik.html", "code-signing.html"]) {
      for (const section of ["#giris", "#indir"]) {
        assert.equal(await page.locator(`${section} a[href="${path}"]`).count(), 1);
      }
    }
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 680 });
      await page.goto(url + "/code-signing.html");
      await page.getByRole("link", { name: /Privacy policy/ }).click();
      assert.ok(await page.getByText("Burak Çavunt", { exact: true }).isVisible());
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
      await page.getByRole("link", { name: "Code signing policy" }).click();
      assert.ok(await page.getByRole("heading", { name: "Code signing policy" }).isVisible());
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS: vertical/horizontal wheel, keyboard, arrows, drag, native touch/swipe, nested mobile cards, hash/history, release history, offline API fallback, notes, dialogs, reduced motion and 24 responsive scene layouts.",
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
