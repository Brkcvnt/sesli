import { test, expect } from "@playwright/test";
import { createApp } from "../server.js";
test("Burak ve Mert aynı tarayıcıda ayrı sunucu ve ayarlarla açılır", async ({
  page,
}) => {
  const { server, io } = await createApp(":memory:");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    async function signIn(name, signup) {
      await page.getByRole("tab", { name: signup ? "Hesap aç" : "Giriş yap", exact: true }).click();
      await page.locator("#name-input").fill(name);
      await page.locator("[name=password]").fill("123456");
      await page
        .getByRole("button", {
          name: signup ? "Hesap aç" : "Giriş yap",
          exact: true,
        })
        .click();
      await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
    }
    async function create(name) {
      await page
        .getByRole("button", { name: "Sunucu oluştur", exact: true })
        .click();
      await page.getByLabel("Sunucu adı", { exact: true }).fill(name);
      await page.getByRole("button", { name: "Oluştur", exact: true }).click();
      await expect(page.locator("#server-name")).toHaveText(name);
    }
    async function logout() {
      await page.locator("#open-audio-settings").click();
      await page.getByRole("tab", { name: "Güvenlik", exact: true }).click();
      await page
        .getByRole("button", { name: "Çıkış yap", exact: true })
        .click();
      await expect(page.locator("#name-input")).toBeVisible();
    }
    await page.goto(url);
    await signIn("Burak", true);
    await create("Burak'ın sunucusu");
    await page.locator(".audio-settings summary").click();
    await page.locator("#quality").selectOption("1080");
    await page.locator("#noise").uncheck();
    await page.evaluate(() => document.getElementById("share-dialog").showModal());
    await page.locator("#share-audio").check();
    await page.keyboard.press("Escape");
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const socket = io({ reconnection: false, transports: ["websocket"] });
          try {
            await new Promise((resolve, reject) => {
              socket.once("connect", resolve);
              socket.once("connect_error", reject);
            });
            return (await socket.timeout(2000).emitWithAck("register", null))
              .settings;
          } finally {
            socket.disconnect();
          }
        }),
      )
      .toMatchObject({ noise: false, quality: 1080, shareAudio: true });
    await logout();
    await signIn("Mert", true);
    await expect(
      page.getByRole("button", {
        name: "Burak'ın sunucusu sunucusuna geç",
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(page.locator("#quality")).toHaveValue("720");
    await expect(page.locator("#noise")).toBeChecked();
    await expect(page.locator("#share-audio")).not.toBeChecked();
    await create("Mert'in sunucusu");
    await logout();
    await signIn("Burak", false);
    await expect(page.locator("#server-name")).toHaveText("Burak'ın sunucusu");
    await expect(
      page.getByRole("button", {
        name: "Mert'in sunucusu sunucusuna geç",
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(page.locator("#quality")).toHaveValue("1080");
    await expect(page.locator("#noise")).not.toBeChecked();
    await expect(page.locator("#share-audio")).toBeChecked();
  } finally {
    await page.close();
    await new Promise((resolve) => io.close(resolve));
  }
});
