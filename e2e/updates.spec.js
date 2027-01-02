import { test, expect } from "@playwright/test";

test("kurulumda kapatılan otomatik kontrol elle güncellemeyi engellemez", async ({ page }) => {
  await page.addInitScript(() => {
    window.sesliClient = { platform: "windows-x64", version: "0.5.7", autoCheckUpdates: false };
  });
  let checks = 0;
  await page.route("**/api/updates", route => {
    checks++;
    return route.fulfill({ json: { version: "0.5.7", assets: {} } });
  });
  await page.goto("/");
  await page.locator("#welcome").waitFor({ state: "visible" });
  await page.evaluate(() => window.dispatchEvent(new Event("sesli-client-ready")));
  await page.locator("#name-input").fill("Manual" + Date.now());
  await page.locator("[name=password]").fill("123456");
  await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
  await page.getByRole("button", { name: "Hesap aç" }).click();
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
  expect(checks).toBe(0);
  await page.locator("#check-updates").click();
  await expect(page.locator("#updates-status")).toContainText("Uygulaman güncel");
  expect(checks).toBe(1);
});

test("uygulama açılışında yeni sürüm gösterilir ve kurulum native istemciye aktarılır", async ({ page }) => {
  await page.addInitScript(() => {
    window.sesliClient = { platform: "windows-x64", version: "0.4.0" };
    window.chrome ??= {};
    window.chrome.webview = { addEventListener() {}, postMessage(value) { window.updateRequest = value; } };
  });
  await page.route("**/api/updates", async route => {
    await page.locator("#welcome").waitFor({ state: "visible" });
    await route.fulfill({ json: { version: "0.5.0", assets: { "windows-x64": { url: "https://github.com/Brkcvnt/sesli/releases/download/v0.5.0/Sesli-Kurulum.exe", sha256: "a".repeat(64), size: 123 } } } });
  });
  await page.goto("/");
  await expect(page.locator("#updates-status")).toContainText("Yeni sürüm hazır: 0.5.0");
  await page.locator("#install-update").click();
  expect(await page.evaluate(() => window.updateRequest)).toEqual({ type: "installUpdate" });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("sesli-update-status", { detail: { message: "Paket doğrulanamadı. Kurulum başlatılmadı.", error: true } })));
  await expect(page.locator("#updates-status")).toContainText("Kurulum başlatılmadı");
  await expect(page.locator("#install-update")).toBeEnabled();
  const versions = await page.evaluate(async () => {
    const { newerVersion } = await import("/updates.js");
    return [newerVersion("0.10.0", "0.9.0"), newerVersion("0.4.0", "0.4.0"), newerVersion("0.3.0", "0.4.0"), newerVersion("bad", "0.4.0")];
  });
  expect(versions).toEqual([true, false, false, false]);
});

test("web kullanıcısında manuel kontrol açıklaması gösterilir", async ({ page }) => {
  await page.goto("/");
  await page.locator("#name-input").fill("UpdateTest" + Date.now());
  await page.locator("[name=password]").fill("123456");
  await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
  await page.getByRole("button", { name: "Hesap aç" }).click();
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
  await page.getByRole("button", { name: "Güncellemeleri kontrol et", exact: true }).click();
  await expect(page.locator("#updates-status")).toContainText("Web sürümü sunucudan güncellenir");
  await expect(page.locator("#install-update")).toBeHidden();
});
