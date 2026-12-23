import { test, expect } from "@playwright/test";

test("giriş ve kayıt sekmeleri etiketleri, klavye akışını ve alan değerlerini korur", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("#welcome").getByLabel("Kullanıcı adı", { exact: true })).toBeVisible();
  await expect(page.locator("#welcome").getByLabel("Parola", { exact: true })).toBeVisible();
  await expect(page.locator("#welcome").getByLabel("İki adımlı doğrulama kodu", { exact: false })).toBeVisible();
  await page.locator("#welcome").getByLabel("Kullanıcı adı", { exact: true }).fill("EtiketTest");
  await page.getByRole("tab", { name: "Giriş yap", exact: true }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Hesap aç", exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: "Hesap aç", exact: true })).toBeVisible();
  await expect(page.locator("#account-code")).toBeDisabled();
  await expect(page.locator("#welcome").getByLabel("Parola", { exact: true })).toHaveAttribute("autocomplete", "new-password");
  await expect(page.locator("#welcome").getByLabel("Kullanıcı adı", { exact: true })).toHaveValue("EtiketTest");
  await page.getByRole("tab", { name: "Hesap aç", exact: true }).press("ArrowLeft");
  await expect(page.getByRole("button", { name: "Giriş yap", exact: true })).toBeVisible();
  await expect(page.locator("#account-code")).toBeEnabled();
  await expect(page.locator("#welcome a[href='/indir.html']")).toBeVisible();
  const sizes = await page.locator("#account-password, #auth-submit").evaluateAll(items => items.map(item => item.getBoundingClientRect().height));
  expect(sizes).toEqual([44, 44]);
  await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
  await page.locator("#name-input").fill("Mobile" + Date.now());
  await page.locator("#account-password").fill("123456");
  await page.getByRole("button", { name: "Hesap aç", exact: true }).click();
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
  await page.getByRole("button", { name: "Sunucular", exact: true }).click();
  await expect(page.locator("#invite")).toBeVisible();
  await expect(page.locator('.sidebar-body a[href="/indir.html"]')).toBeVisible();
});

for (const [device, platform] of [["Windows", "windows"], ["Android", "android"], ["Linux", "linux"], ["MacIntel", null]]) {
  test(`indirme önerisi ve dar ekran taşması: ${device}`, async ({ page }) => {
    await page.addInitScript(device => {
      Object.defineProperty(navigator, "userAgentData", { value: { platform: device } });
      Object.defineProperty(navigator, "userAgent", { value: device });
      Object.defineProperty(navigator, "platform", { value: device });
    }, device);
    await page.goto("/indir.html");
    await expect(page.locator(".download-link")).toHaveCount(5);
    await expect(page.locator(".download-link.primary")).toHaveCount(platform ? 1 : 0);
    if (platform) {
      await expect(page.locator(`[data-platform="${platform}"]`)).toHaveClass(/recommended/);
      await expect(page.locator(".download-option").first()).toHaveAttribute("data-platform", platform);
    }
    for (const width of [320, 390, 760, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const layout = await page.locator("main").evaluate(main => ({
        horizontal: document.documentElement.scrollWidth > innerWidth,
        clipped: main.scrollHeight > main.clientHeight + 1,
        footerInside: main.querySelector("footer").getBoundingClientRect().bottom <= main.getBoundingClientRect().bottom,
      }));
      expect(layout).toEqual({ horizontal: false, clipped: false, footerInside: true });
    }
  });
}
