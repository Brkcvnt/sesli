import { test as base, expect } from "@playwright/test";
import { createApp } from "../server.js";
const test = base.extend({
  baseURL: async ({}, use) => {
    const app = await createApp(":memory:");
    await new Promise(resolve => app.server.listen(0, "127.0.0.1", resolve));
    try { await use("http://127.0.0.1:" + app.server.address().port); }
    finally { await new Promise(resolve => app.io.close(resolve)); await app.closed; }
  },
});

test("profil önizlemesi, iptal/kaldırma, dosya hatası ve dar ekran şeridi", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/"); await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
  await page.locator("#name-input").fill("Deniz"); await page.locator("#account-password").fill("123456");
  await page.getByRole("button", { name: "Hesap aç", exact: true }).click();
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
  for (const id of ["new-server", "download-app"]) {
    const button = await page.locator("#" + id).boundingBox(), svg = await page.locator("#" + id + " svg").boundingBox();
    expect(button.width).toBe(44); expect(button.height).toBe(44);
    expect(svg.x).toBeGreaterThan(button.x); expect(svg.x + svg.width).toBeLessThan(button.x + button.width);
  }
  await page.setViewportSize({ width: 840, height: 800 });
  const rail = await page.locator(".rail").boundingBox();
  for (const id of ["new-server", "download-app"]) {
    const bounds = await page.locator("#" + id).boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(rail.x);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(rail.x + rail.width);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("#edit-profile").click();
  await expect(page.getByRole("dialog", { name: "Profilini düzenle" })).toBeVisible();
  await expect(page.locator("#profile-preview-name")).toHaveText("Deniz");
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 300; canvas.height = 100;
    const ctx = canvas.getContext("2d"); ctx.fillStyle = "#b5337c"; ctx.fillRect(0, 0, 300, 100);
    ctx.fillStyle = "#79d2b5"; ctx.fillRect(100, 0, 100, 100); return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator("#profile-avatar").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.locator("#save-profile")).toBeEnabled();
  await page.locator("#profile-status").selectOption("idle");
  await expect(page.locator("#profile-preview-status")).toHaveText("Boşta");
  await expect(page.locator("#profile-preview img")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("profile-desktop.png"), animations: "disabled" });
  await page.locator("#save-profile").click(); await expect(page.locator("#profile-dialog")).not.toBeVisible();
  await page.locator("#edit-profile").click(); await page.locator("#remove-avatar").click();
  await expect(page.locator("#profile-preview img")).toHaveCount(0);
  await page.locator("#profile-form").getByRole("button", { name: "Vazgeç" }).click();
  await page.locator("#edit-profile").click(); await expect(page.locator("#profile-preview img")).toBeVisible();
  await page.locator("#profile-avatar").setInputFiles({ name: "bad.txt", mimeType: "text/plain", buffer: Buffer.from("invalid") });
  await expect(page.locator("#profile-error")).toHaveText("PNG, JPG veya WebP fotoğraf seç.");
  await expect(page.locator("#save-profile")).toBeDisabled();
  await page.locator("#close-profile").click(); await page.locator("#edit-profile").click();
  await expect(page.locator("#profile-dialog")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  const dialog = await page.locator("#profile-dialog").boundingBox();
  expect(dialog.x).toBeGreaterThanOrEqual(0); expect(dialog.x + dialog.width).toBeLessThanOrEqual(360);
  await page.screenshot({ path: testInfo.outputPath("profile-mobile.png"), animations: "disabled" });
  await page.locator("#remove-avatar").click(); await page.locator("#save-profile").click();
  await page.getByRole("button", { name: "Sunucular", exact: true }).click();
  for (const id of ["new-server", "download-app"]) {
    const bounds = await page.locator("#" + id).boundingBox();
    expect(bounds.width).toBe(44); expect(bounds.x + bounds.width).toBeLessThanOrEqual(360);
  }
});
