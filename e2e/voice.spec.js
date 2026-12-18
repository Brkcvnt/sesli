import { test, expect } from "@playwright/test";
test("iki katılımcı mesajlaşır ve gerçek WebRTC bağlantısı kurar", async ({
  browser,
}) => {
  const aContext = await browser.newContext({ permissions: ["microphone"] });
  const bContext = await browser.newContext({ permissions: ["microphone"] });
  const a = await aContext.newPage(),
    b = await bContext.newPage();
  const errors = [];
  a.on("pageerror", (e) => errors.push(e.message));
  b.on("pageerror", (e) => errors.push(e.message));
  for (const [page, name] of [
    [a, "Burak"],
    [b, "Dost"],
  ]) {
    page.on("dialog", (d) => d.accept());
    await page.goto("/");
    await page.locator("#name-input").fill(name + Date.now());
    await page.locator("[name=password]").fill("Test-Parola-1234");
    await page.getByRole("button", { name: "Hesap aç" }).click();
    await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
  }
  await a.locator("#message").fill("Merhaba dost!");
  await a.locator("#message-form").evaluate((form) => form.requestSubmit());
  await expect(b.locator("#messages")).toContainText("Merhaba dost!");
  for (const page of [a, b]) {
    await page.locator("#join-voice").click();
    await expect(page.locator("#leave-voice")).toBeVisible();
  }
  await expect(a.locator("#voice-count")).toHaveText("2 kişi seste");
  await expect
    .poll(() =>
      b.evaluate(() =>
        [...document.querySelectorAll("audio")].some((a) =>
          a.srcObject?.getAudioTracks().some((t) => t.readyState === "live"),
        ),
      ),
    )
    .toBe(true);
  await a.locator("#share").click();
  await expect
    .poll(() =>
      b.evaluate(() => document.querySelector("video")?.videoWidth || 0),
    )
    .toBeGreaterThan(0);
  await a.locator("#share").click();
  await expect(b.locator("video")).toBeHidden();
  await a.keyboard.press("Control+m");
  await expect(b.locator("#voice-people")).toContainText("sessiz");
  await a.getByRole("button", { name: /oyun/ }).click();
  await expect(a.locator("#leave-voice")).toBeVisible();
  await a.locator("#leave-voice").click();
  await expect(b.locator("#voice-count")).toHaveText("1 kişi seste");
  await a.setViewportSize({ width: 390, height: 844 });
  await expect(a.locator("#message")).toBeVisible();
  expect(
    await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  expect(errors).toEqual([]);
  await aContext.close();
  await bContext.close();
});
