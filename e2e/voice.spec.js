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
    await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
    await page.getByRole("button", { name: "Hesap aç" }).click();
    await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
    await page.getByRole("button", { name: "Sohbet", exact: true }).click();
  }
  await a.locator("#message").fill("Merhaba dost!");
  await a.locator("#message-form").evaluate((form) => form.requestSubmit());
  await expect(b.locator("#messages")).toContainText("Merhaba dost!");
  for (const page of [a, b]) {
    await page
      .locator("#rooms .room")
      .filter({ hasText: "Sohbet Salonu" })
      .click();
    await expect(page.locator("#leave-voice")).toBeVisible();
    await expect(page.locator("#noise-status")).toHaveText(
      "Gelişmiş gürültü engelleme açık (RNNoise).",
    );
  }
  await expect(a.locator("#voice-count")).toHaveText("2 kişi seste");
  await expect(
    a.getByRole("group", { name: "Sohbet Salonu katılımcıları" }),
  ).toContainText("Dost");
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
  await a.locator("#start-share").click();
  await b.getByRole("button", { name: "Yayını izle", exact: true }).click();
  await expect(b.locator("#rooms .live-badge")).toHaveText("YAYINDA");
  await expect
    .poll(() =>
      b.evaluate(() => document.querySelector("video")?.videoWidth || 0),
    )
    .toBeGreaterThan(0);
  await a.locator("#share").click();
  await expect(b.locator("video")).toBeHidden();
  await b.evaluate(() => {
    window.unchangedLists = 0;
    const observer = new MutationObserver(() => window.unchangedLists++);
    observer.observe(document.getElementById("servers"), {
      childList: true,
      subtree: true,
    });
    observer.observe(document.getElementById("friend-list"), {
      childList: true,
      subtree: true,
    });
  });
  await a.keyboard.press("Control+m");
  await expect(b.locator("#voice-people")).toContainText("sessiz");
  await expect(b.locator("#rooms .channel-member.is-muted")).toContainText(
    "Burak",
  );
  expect(await b.evaluate(() => window.unchangedLists)).toBe(0);
  await expect(b.locator("#network-status")).toContainText(/Ping \d+ ms/);
  await a.locator("#rooms .room").filter({ hasText: /^#?\s*oyun/ }).click();
  await expect(a.locator("#leave-voice")).toBeVisible();
  await a.locator("#rooms .room").filter({ hasText: "Oyun Odası" }).click();
  await expect(a.locator("#voice-count")).toHaveText("1 kişi seste");
  await expect(b.locator("#voice-count")).toHaveText("1 kişi seste");
  await a.locator("#leave-voice").click();
  await expect(b.locator("#voice-count")).toHaveText("1 kişi seste");
  await a.setViewportSize({ width: 390, height: 844 });
  await a.getByRole("button", { name: "Sohbet", exact: true }).click();
  await expect(a.locator("#message")).toBeVisible();
  expect(
    await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  expect(errors).toEqual([]);
  await aContext.close();
  await bContext.close();
});
